/**
 * Server-side OIDC Authorization Code + PKCE (S256) integration and BFF proxy
 * for cyberbodha.com against auth.cyberbodha.com.
 *
 * Security invariants:
 * - Strictly host-only HttpOnly cookies (NO Domain=.cyberbodha.com attribute).
 * - Session payload encrypted with AES-256-GCM using AUTH_SESSION_SECRET.
 * - Mandatory PKCE S256 + state + nonce validation on OIDC callback.
 * - Independent ES256 JWT cryptographic verification against auth.cyberbodha.com JWKS.
 * - Server-side role enforcement on /api/admin/* before proxying to auth service.
 */

export interface AuthEdgeEnv {
  AUTH_ISSUER_URL?: string;
  AUTH_CLIENT_ID?: string;
  AUTH_CLIENT_SECRET?: string;
  AUTH_SESSION_SECRET?: string;
}

export interface SessionUser {
  sub: string;
  email: string;
  name: string;
  roles: string[];
  entitlement_version?: number | undefined;
}

interface SealedSessionPayload {
  access_token: string;
  refresh_token?: string | undefined;
  expires_at: number;
  user: SessionUser;
}

interface OidcTransactionPayload {
  state: string;
  nonce: string;
  code_verifier: string;
  return_to: string;
  created_at: number;
}

interface PublicJwk extends JsonWebKey {
  kid: string;
  kty: string;
  crv?: string;
  x?: string;
  y?: string;
}

const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;
const jwksCache = new Map<string, { fetchedAt: number; keys: PublicJwk[] }>();

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(input: string): Uint8Array<ArrayBuffer> {
  const padded =
    input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function randomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64UrlEncode(new Uint8Array(digest));
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

function isHttps(request: Request): boolean {
  return new URL(request.url).protocol === "https:";
}

function sessionCookieName(request: Request): string {
  return isHttps(request) ? "__Host-cb_web_session" : "cb_web_session";
}

function txCookieName(request: Request): string {
  return isHttps(request) ? "__Host-cb_web_oidc_tx" : "cb_web_oidc_tx";
}

function buildHostOnlyCookie(
  request: Request,
  name: string,
  value: string,
  maxAgeSeconds: number,
): string {
  // Never emit Domain= attribute: cookies are strictly host-only for cyberbodha.com.
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isHttps(request)) parts.push("Secure");
  return parts.join("; ");
}

function parseCookies(request: Request): Record<string, string> {
  const header = request.headers.get("cookie") ?? "";
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function resolveAuthConfig(rawEnv: unknown): {
  configured: boolean;
  issuerUrl: string;
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
} {
  const e = (rawEnv ?? {}) as AuthEdgeEnv;
  const fromProcess = (key: keyof AuthEdgeEnv): string => {
    const v = e[key] ?? (typeof process !== "undefined" ? process.env?.[key] : undefined);
    return typeof v === "string" ? v.trim() : "";
  };

  const issuerUrl = fromProcess("AUTH_ISSUER_URL").replace(/\/+$/, "");
  const clientId = fromProcess("AUTH_CLIENT_ID") || "cyberbodha-website";
  const clientSecret = fromProcess("AUTH_CLIENT_SECRET");
  const sessionSecret = fromProcess("AUTH_SESSION_SECRET");

  return {
    configured: Boolean(issuerUrl && clientSecret && sessionSecret),
    issuerUrl,
    clientId,
    clientSecret,
    sessionSecret,
  };
}

async function deriveAesKey(secret: string): Promise<CryptoKey> {
  const rawHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", rawHash, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function sealJson<T>(data: T, secret: string): Promise<string> {
  const key = await deriveAesKey(secret);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return `${base64UrlEncode(iv)}.${base64UrlEncode(new Uint8Array(ciphertext))}`;
}

async function unsealJson<T>(token: string, secret: string): Promise<T | null> {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  try {
    const iv = base64UrlDecode(parts[0]!);
    const ciphertext = base64UrlDecode(parts[1]!);
    const key = await deriveAesKey(secret);
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    return JSON.parse(new TextDecoder().decode(plaintext)) as T;
  } catch {
    return null;
  }
}

function sanitizeReturnTo(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/student";
  return raw;
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: Headers): Response {
  const headers = extraHeaders ? new Headers(extraHeaders) : new Headers();
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(body), { status, headers });
}

async function fetchJwks(
  issuerUrl: string,
  fetcher: typeof fetch,
  forceRefresh = false,
): Promise<PublicJwk[]> {
  const cached = jwksCache.get(issuerUrl);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < JWKS_CACHE_TTL_MS) {
    return cached.keys;
  }
  const res = await fetcher(`${issuerUrl}/.well-known/jwks.json`, {
    headers: { accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Failed to fetch JWKS (${res.status})`);
  const data = (await res.json()) as { keys?: PublicJwk[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  jwksCache.set(issuerUrl, { fetchedAt: Date.now(), keys });
  return keys;
}

export async function verifyOidcJwt(
  jwtToken: string,
  issuerUrl: string,
  expectedAud: string,
  expectedTokenUse: "access" | "id" = "access",
  fetcher: typeof fetch = fetch,
): Promise<Record<string, unknown> | null> {
  if (!issuerUrl || !expectedAud) return null;
  const segments = jwtToken.split(".");
  if (segments.length !== 3) return null;
  const [headerSeg, payloadSeg, sigSeg] = segments as [string, string, string];

  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    const dec = new TextDecoder();
    header = JSON.parse(dec.decode(base64UrlDecode(headerSeg))) as { alg?: string; kid?: string };
    payload = JSON.parse(dec.decode(base64UrlDecode(payloadSeg))) as Record<string, unknown>;
  } catch {
    return null;
  }

  if (header.alg !== "ES256" || !header.kid) return null;

  let keys = await fetchJwks(issuerUrl, fetcher, false);
  let matched = keys.find((k) => k.kid === header.kid);
  if (!matched) {
    keys = await fetchJwks(issuerUrl, fetcher, true);
    matched = keys.find((k) => k.kid === header.kid);
  }
  if (!matched) return null;

  const publicKey = await crypto.subtle.importKey(
    "jwk",
    matched,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  const sigValid = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    publicKey,
    base64UrlDecode(sigSeg),
    new TextEncoder().encode(`${headerSeg}.${payloadSeg}`),
  );
  if (!sigValid) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload["iss"] !== issuerUrl) return null;
  if (payload["aud"] !== expectedAud) return null;
  if (typeof payload["exp"] !== "number" || payload["exp"] <= nowSec) return null;
  if (typeof payload["sub"] !== "string" || !payload["sub"]) return null;
  if (expectedTokenUse === "access" && payload["token_use"] !== "access") return null;
  if (expectedTokenUse === "id" && payload["token_use"] === "access") return null;
  return payload;
}

async function resolveActiveSession(
  request: Request,
  cfg: ReturnType<typeof resolveAuthConfig>,
  fetcher: typeof fetch,
): Promise<{
  session: SealedSessionPayload | null;
  refreshedCookie?: string;
  clearedCookie?: string;
}> {
  const cookies = parseCookies(request);
  const sealed = cookies[sessionCookieName(request)];
  if (!sealed) return { session: null };

  const session = await unsealJson<SealedSessionPayload>(sealed, cfg.sessionSecret);
  if (!session) {
    return {
      session: null,
      clearedCookie: buildHostOnlyCookie(request, sessionCookieName(request), "", 0),
    };
  }

  // Still valid with > 30s buffer
  if (session.expires_at > Date.now() + 30_000) {
    return { session };
  }

  // Try refreshing with refresh_token
  if (!session.refresh_token) {
    return {
      session: null,
      clearedCookie: buildHostOnlyCookie(request, sessionCookieName(request), "", 0),
    };
  }

  const refreshRes = await fetcher(`${cfg.issuerUrl}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: session.refresh_token,
    }),
  });

  if (!refreshRes.ok) {
    return {
      session: null,
      clearedCookie: buildHostOnlyCookie(request, sessionCookieName(request), "", 0),
    };
  }

  const tokenData = (await refreshRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };
  const verified = await verifyOidcJwt(
    tokenData.access_token,
    cfg.issuerUrl,
    cfg.clientId,
    "access",
    fetcher,
  );
  if (!verified || typeof verified["sub"] !== "string") {
    return {
      session: null,
      clearedCookie: buildHostOnlyCookie(request, sessionCookieName(request), "", 0),
    };
  }

  const nextSession: SealedSessionPayload = {
    access_token: tokenData.access_token,
    refresh_token: tokenData.refresh_token ?? session.refresh_token,
    expires_at: Date.now() + (tokenData.expires_in ?? 600) * 1000,
    user: {
      sub: verified["sub"],
      email: String(verified["email"] ?? session.user.email),
      name: String(verified["name"] ?? session.user.name),
      roles: Array.isArray(verified["roles"])
        ? (verified["roles"] as string[])
        : session.user.roles,
      entitlement_version:
        typeof verified["entitlement_version"] === "number"
          ? verified["entitlement_version"]
          : undefined,
    },
  };

  const nextSealed = await sealJson(nextSession, cfg.sessionSecret);
  return {
    session: nextSession,
    refreshedCookie: buildHostOnlyCookie(
      request,
      sessionCookieName(request),
      nextSealed,
      7 * 24 * 3600,
    ),
  };
}

/**
 * Intercepts /auth/*, /api/auth/*, /api/student/*, and /api/admin/* in the Cloudflare Worker.
 * Returns null if the request should continue to TanStack Start SSR.
 */
export async function handleEcosystemAuthRequest(
  request: Request,
  rawEnv: unknown,
  fetcher: typeof fetch = fetch,
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  const isAuthPath =
    path === "/auth/login" ||
    path === "/auth/callback" ||
    path === "/auth/logout" ||
    path === "/api/auth/session" ||
    path === "/api/student/entitlements" ||
    path.startsWith("/api/admin/");

  if (!isAuthPath) return null;

  const cfg = resolveAuthConfig(rawEnv);

  // GET /api/auth/session works even when OIDC env vars are not yet configured
  if (path === "/api/auth/session" && method === "GET") {
    if (!cfg.configured) {
      return jsonResponse({ configured: false, authenticated: false, user: null });
    }
    const { session, refreshedCookie, clearedCookie } = await resolveActiveSession(
      request,
      cfg,
      fetcher,
    );
    const headers = new Headers();
    if (refreshedCookie) headers.append("set-cookie", refreshedCookie);
    if (clearedCookie) headers.append("set-cookie", clearedCookie);
    return jsonResponse(
      {
        configured: true,
        authenticated: Boolean(session),
        user: session?.user ?? null,
        issuer: cfg.issuerUrl,
      },
      200,
      headers,
    );
  }

  if (!cfg.configured) {
    if (path === "/auth/login") {
      return Response.redirect(new URL("/student?auth=unconfigured", url.origin).toString(), 302);
    }
    return jsonResponse(
      {
        error: "auth_not_configured",
        message:
          "Central CyberBodha OIDC environment variables are not configured on this deployment.",
      },
      503,
    );
  }

  // GET /auth/login -> initiate OIDC Authorization Code + PKCE (S256)
  if (path === "/auth/login" && method === "GET") {
    const returnTo = sanitizeReturnTo(url.searchParams.get("returnTo"));
    const state = randomBase64Url(24);
    const nonce = randomBase64Url(24);
    const codeVerifier = randomBase64Url(48);
    const codeChallenge = await sha256Base64Url(codeVerifier);
    const redirectUri = `${url.origin}/auth/callback`;

    const txSealed = await sealJson<OidcTransactionPayload>(
      {
        state,
        nonce,
        code_verifier: codeVerifier,
        return_to: returnTo,
        created_at: Date.now(),
      },
      cfg.sessionSecret,
    );

    const authorizeUrl = new URL(`${cfg.issuerUrl}/oauth/authorize`);
    authorizeUrl.searchParams.set("client_id", cfg.clientId);
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("scope", "openid profile email entitlements admin");
    authorizeUrl.searchParams.set("state", state);
    authorizeUrl.searchParams.set("nonce", nonce);
    authorizeUrl.searchParams.set("code_challenge", codeChallenge);
    authorizeUrl.searchParams.set("code_challenge_method", "S256");

    const headers = new Headers({
      location: authorizeUrl.toString(),
      "cache-control": "no-store",
    });
    headers.append(
      "set-cookie",
      buildHostOnlyCookie(request, txCookieName(request), txSealed, 600),
    );
    return new Response(null, { status: 302, headers });
  }

  // GET /auth/callback -> verify state + exchange code with PKCE code_verifier
  if (path === "/auth/callback" && method === "GET") {
    const code = url.searchParams.get("code") ?? "";
    const state = url.searchParams.get("state") ?? "";
    const cookies = parseCookies(request);
    const sealedTx = cookies[txCookieName(request)];

    if (!code || !state || !sealedTx) {
      return Response.redirect(
        new URL("/student?auth_error=missing_state", url.origin).toString(),
        302,
      );
    }

    const tx = await unsealJson<OidcTransactionPayload>(sealedTx, cfg.sessionSecret);
    if (!tx || !timingSafeEqual(tx.state, state) || Date.now() - tx.created_at > 10 * 60 * 1000) {
      return Response.redirect(
        new URL("/student?auth_error=invalid_state", url.origin).toString(),
        302,
      );
    }

    const redirectUri = `${url.origin}/auth/callback`;
    const tokenRes = await fetcher(`${cfg.issuerUrl}/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        code,
        redirect_uri: redirectUri,
        code_verifier: tx.code_verifier,
      }),
    });

    if (!tokenRes.ok) {
      return Response.redirect(
        new URL("/student?auth_error=token_exchange_failed", url.origin).toString(),
        302,
      );
    }

    const tokens = (await tokenRes.json()) as {
      access_token: string;
      id_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };

    const accessClaims = await verifyOidcJwt(
      tokens.access_token,
      cfg.issuerUrl,
      cfg.clientId,
      "access",
      fetcher,
    );
    if (!accessClaims || typeof accessClaims["sub"] !== "string") {
      return Response.redirect(
        new URL("/student?auth_error=invalid_access_token", url.origin).toString(),
        302,
      );
    }

    if (tokens.id_token) {
      const idClaims = await verifyOidcJwt(
        tokens.id_token,
        cfg.issuerUrl,
        cfg.clientId,
        "id",
        fetcher,
      );
      if (
        !idClaims ||
        (idClaims["nonce"] && !timingSafeEqual(String(idClaims["nonce"]), tx.nonce))
      ) {
        return Response.redirect(
          new URL("/student?auth_error=invalid_nonce", url.origin).toString(),
          302,
        );
      }
    }

    const sessionPayload: SealedSessionPayload = {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: Date.now() + (tokens.expires_in ?? 600) * 1000,
      user: {
        sub: accessClaims["sub"],
        email: String(accessClaims["email"] ?? ""),
        name: String(accessClaims["name"] ?? ""),
        roles: Array.isArray(accessClaims["roles"])
          ? (accessClaims["roles"] as string[])
          : ["student"],
        entitlement_version:
          typeof accessClaims["entitlement_version"] === "number"
            ? accessClaims["entitlement_version"]
            : undefined,
      },
    };

    const sealedSession = await sealJson(sessionPayload, cfg.sessionSecret);
    const headers = new Headers({
      location: new URL(tx.return_to, url.origin).toString(),
      "cache-control": "no-store",
    });
    headers.append(
      "set-cookie",
      buildHostOnlyCookie(request, sessionCookieName(request), sealedSession, 7 * 24 * 3600),
    );
    headers.append("set-cookie", buildHostOnlyCookie(request, txCookieName(request), "", 0));
    return new Response(null, { status: 302, headers });
  }

  // GET / POST /auth/logout -> clear host-only session & trigger auth.cyberbodha.com logout
  if (path === "/auth/logout" && (method === "GET" || method === "POST")) {
    const logoutUrl = new URL(`${cfg.issuerUrl}/oauth/logout`);
    logoutUrl.searchParams.set("client_id", cfg.clientId);
    logoutUrl.searchParams.set("post_logout_redirect_uri", `${url.origin}/`);
    const headers = new Headers({
      location: logoutUrl.toString(),
      "cache-control": "no-store",
    });
    headers.append("set-cookie", buildHostOnlyCookie(request, sessionCookieName(request), "", 0));
    headers.append("set-cookie", buildHostOnlyCookie(request, txCookieName(request), "", 0));
    return new Response(null, { status: 302, headers });
  }

  // Authenticated BFF endpoints below
  const { session, refreshedCookie, clearedCookie } = await resolveActiveSession(
    request,
    cfg,
    fetcher,
  );
  const respHeaders = new Headers();
  if (refreshedCookie) respHeaders.append("set-cookie", refreshedCookie);
  if (clearedCookie) respHeaders.append("set-cookie", clearedCookie);

  if (!session) {
    return jsonResponse({ error: "unauthorized", message: "Sign in required." }, 401, respHeaders);
  }

  // GET /api/student/entitlements -> authoritative entitlements for current student
  if (path === "/api/student/entitlements" && method === "GET") {
    const upstream = await fetcher(`${cfg.issuerUrl}/api/v1/me/entitlements`, {
      headers: {
        authorization: `Bearer ${session.access_token}`,
        accept: "application/json",
      },
    });
    const text = await upstream.text();
    respHeaders.set("content-type", "application/json; charset=utf-8");
    respHeaders.set("cache-control", "no-store");
    return new Response(text, { status: upstream.status, headers: respHeaders });
  }

  // /api/admin/* -> server-side admin role enforcement + upstream proxy to auth.cyberbodha.com
  if (path.startsWith("/api/admin/")) {
    if (!session.user.roles.includes("admin")) {
      return jsonResponse(
        { error: "forbidden", message: "Administrator role required." },
        403,
        respHeaders,
      );
    }

    const upstreamPath = path.replace(/^\/api\/admin/, "/api/v1/admin");
    const upstreamUrl = `${cfg.issuerUrl}${upstreamPath}${url.search}`;
    const bodyText = method === "GET" || method === "HEAD" ? undefined : await request.text();

    const upstream = await fetcher(upstreamUrl, {
      method,
      headers: {
        authorization: `Bearer ${session.access_token}`,
        accept: "application/json",
        ...(bodyText ? { "content-type": "application/json" } : {}),
      },
      ...(bodyText ? { body: bodyText } : {}),
    });

    const text = await upstream.text();
    respHeaders.set("content-type", "application/json; charset=utf-8");
    respHeaders.set("cache-control", "no-store");
    return new Response(text, { status: upstream.status, headers: respHeaders });
  }

  return null;
}
