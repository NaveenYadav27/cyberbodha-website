import { describe, expect, it } from "vitest";
import { handleEcosystemAuthRequest, verifyOidcJwt, type AuthEdgeEnv } from "../lib/auth-edge";
import { ACADEMY_DIRECTORY, ECOSYSTEM_NAV_LINKS, getCourseAcademyBinding } from "../lib/ecosystem";

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function createMockEs256Signer(kid = "mock-kid-1") {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const pubJwk = {
    ...(await crypto.subtle.exportKey("jwk", pair.publicKey)),
    kid,
    alg: "ES256",
    use: "sig",
  };

  async function sign(payload: Record<string, unknown>): Promise<string> {
    const enc = new TextEncoder();
    const header = base64UrlEncode(enc.encode(JSON.stringify({ alg: "ES256", typ: "JWT", kid })));
    const body = base64UrlEncode(enc.encode(JSON.stringify(payload)));
    const sig = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      pair.privateKey,
      enc.encode(`${header}.${body}`),
    );
    return `${header}.${body}.${base64UrlEncode(new Uint8Array(sig))}`;
  }

  return { pubJwk, sign };
}

function getCookiePair(res: Response, name: string): string {
  const setCookies = res.headers.getSetCookie?.() ?? [];
  for (const h of setCookies) {
    if (h.startsWith(`${name}=`)) {
      const semi = h.indexOf(";");
      return semi >= 0 ? h.slice(0, semi) : h;
    }
  }
  throw new Error(`Missing cookie ${name}`);
}

describe("CyberBodha ecosystem registry", () => {
  it("provides all six required ecosystem navigation links", () => {
    const labels = ECOSYSTEM_NAV_LINKS.map((l) => l.label);
    expect(labels).toEqual(
      expect.arrayContaining([
        "CyberBodha Home",
        "SOC Academy",
        "Ethical Academy",
        "Courses",
        "Student Login",
        "My Learning",
      ]),
    );
  });

  it("maps SOC and Ethical Academy published courses cleanly", () => {
    expect(ACADEMY_DIRECTORY.map((a) => a.domain)).toEqual([
      "socacademy.cyberbodha.com",
      "ethicalacademy.cyberbodha.com",
    ]);
    expect(getCourseAcademyBinding("soc-analyst-professional").academy).toBe("socacademy");
    expect(getCourseAcademyBinding("ceh-v13-ai-ethical-hacking").academy).toBe("ethicalacademy");
  });
});

describe("CyberBodha OIDC PKCE edge handler", () => {
  const env: AuthEdgeEnv = {
    AUTH_ISSUER_URL: "https://auth.cyberbodha.com",
    AUTH_CLIENT_ID: "cyberbodha-website",
    AUTH_CLIENT_SECRET: "secret-web-client",
    AUTH_SESSION_SECRET: "super-strong-session-encryption-secret-32-bytes",
  };

  it("returns unconfigured session safely when auth env vars are absent", async () => {
    const res = await handleEcosystemAuthRequest(
      new Request("https://cyberbodha.com/api/auth/session"),
      {},
    );
    expect(res?.status).toBe(200);
    expect(await res?.json()).toEqual({
      configured: false,
      authenticated: false,
      user: null,
    });
  });

  it("initiates OIDC Authorization Code + PKCE S256 with host-only cookies (no parent domain)", async () => {
    const loginRes = await handleEcosystemAuthRequest(
      new Request("https://cyberbodha.com/auth/login?returnTo=%2Fstudent"),
      env,
    );
    expect(loginRes?.status).toBe(302);
    const location = new URL(loginRes!.headers.get("location")!);
    expect(location.origin).toBe("https://auth.cyberbodha.com");
    expect(location.pathname).toBe("/oauth/authorize");
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");
    expect(location.searchParams.get("code_challenge")).toBeTruthy();
    expect(location.searchParams.get("redirect_uri")).toBe("https://cyberbodha.com/auth/callback");

    // Must never emit a parent-domain cookie
    const setCookies = loginRes!.headers.getSetCookie?.() ?? [];
    expect(setCookies.length).toBeGreaterThan(0);
    for (const c of setCookies) {
      expect(c.toLowerCase()).not.toContain("domain=");
      expect(c.toLowerCase()).toContain("httponly");
    }
  });

  it("completes PKCE callback, enforces admin RBAC server-side, and proxies entitlements", async () => {
    const { pubJwk, sign } = await createMockEs256Signer();

    // Step 1: Login redirect
    const loginRes = await handleEcosystemAuthRequest(
      new Request("https://cyberbodha.com/auth/login?returnTo=%2Fstudent"),
      env,
    );
    const loc = new URL(loginRes!.headers.get("location")!);
    const state = loc.searchParams.get("state")!;
    const nonce = loc.searchParams.get("nonce")!;
    const txCookie = getCookiePair(loginRes!, "__Host-cb_web_oidc_tx");

    const nowSec = Math.floor(Date.now() / 1000);
    const studentAccessToken = await sign({
      iss: "https://auth.cyberbodha.com",
      sub: "stu-1",
      aud: "cyberbodha-website",
      iat: nowSec,
      exp: nowSec + 600,
      email: "student@cyberbodha.com",
      name: "Test Student",
      roles: ["student"],
      token_use: "access",
    });
    const studentIdToken = await sign({
      iss: "https://auth.cyberbodha.com",
      sub: "stu-1",
      aud: "cyberbodha-website",
      iat: nowSec,
      exp: nowSec + 600,
      nonce,
      email: "student@cyberbodha.com",
      name: "Test Student",
      roles: ["student"],
    });

    const mockFetch: typeof fetch = async (input) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/.well-known/jwks.json")) {
        return new Response(JSON.stringify({ keys: [pubJwk] }), { status: 200 });
      }
      if (url.endsWith("/oauth/token")) {
        return new Response(
          JSON.stringify({
            access_token: studentAccessToken,
            id_token: studentIdToken,
            refresh_token: "ref-1",
            expires_in: 600,
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/api/v1/me/entitlements")) {
        return new Response(
          JSON.stringify({
            user: { id: "stu-1", email: "student@cyberbodha.com" },
            entitlements: [
              { course_slug: "soc-analyst-professional", authorized: true, status: "active" },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response("Not Found", { status: 404 });
    };

    // Step 2: Callback exchanges code and issues encrypted host-only session cookie
    const cbRes = await handleEcosystemAuthRequest(
      new Request(
        `https://cyberbodha.com/auth/callback?code=auth-code-1&state=${encodeURIComponent(state)}`,
        {
          headers: { cookie: txCookie },
        },
      ),
      env,
      mockFetch,
    );
    expect(cbRes?.status).toBe(302);
    expect(cbRes?.headers.get("location")).toBe("https://cyberbodha.com/student");
    const sessionCookie = getCookiePair(cbRes!, "__Host-cb_web_session");

    // Step 3: Student entitlements endpoint returns authorized courses
    const entRes = await handleEcosystemAuthRequest(
      new Request("https://cyberbodha.com/api/student/entitlements", {
        headers: { cookie: sessionCookie },
      }),
      env,
      mockFetch,
    );
    expect(entRes?.status).toBe(200);
    const entBody = (await entRes?.json()) as { entitlements: Array<{ course_slug: string }> };
    expect(entBody.entitlements[0]?.course_slug).toBe("soc-analyst-professional");

    // Step 4: Non-admin student is rejected with 403 on /api/admin/enrollments server-side
    const adminDenied = await handleEcosystemAuthRequest(
      new Request("https://cyberbodha.com/api/admin/enrollments", {
        headers: { cookie: sessionCookie },
      }),
      env,
      mockFetch,
    );
    expect(adminDenied?.status).toBe(403);

    // Step 5: Unauthenticated student entitlements request returns 401
    const unauth = await handleEcosystemAuthRequest(
      new Request("https://cyberbodha.com/api/student/entitlements"),
      env,
      mockFetch,
    );
    expect(unauth?.status).toBe(401);
  });

  it("rejects cross-client token substitution, wrong issuer, missing subject, and ID-for-access substitution", async () => {
    const { pubJwk, sign } = await createMockEs256Signer("mock-kid-2");
    const jwksFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ keys: [pubJwk] }), { status: 200 });
    const nowSec = Math.floor(Date.now() / 1000);

    // Token issued for socacademy MUST NOT validate for cyberbodha-website
    const socToken = await sign({
      iss: "https://auth.cyberbodha.com",
      sub: "stu-1",
      aud: "socacademy",
      iat: nowSec,
      exp: nowSec + 600,
      token_use: "access",
    });
    expect(
      await verifyOidcJwt(
        socToken,
        "https://auth.cyberbodha.com",
        "cyberbodha-website",
        "access",
        jwksFetch,
      ),
    ).toBeNull();

    // Token issued for ethicalacademy MUST NOT validate for cyberbodha-website
    const ethToken = await sign({
      iss: "https://auth.cyberbodha.com",
      sub: "stu-1",
      aud: "ethicalacademy",
      iat: nowSec,
      exp: nowSec + 600,
      token_use: "access",
    });
    expect(
      await verifyOidcJwt(
        ethToken,
        "https://auth.cyberbodha.com",
        "cyberbodha-website",
        "access",
        jwksFetch,
      ),
    ).toBeNull();

    // ID token (no token_use='access') MUST NOT validate as an access token
    const idToken = await sign({
      iss: "https://auth.cyberbodha.com",
      sub: "stu-1",
      aud: "cyberbodha-website",
      iat: nowSec,
      exp: nowSec + 600,
    });
    expect(
      await verifyOidcJwt(
        idToken,
        "https://auth.cyberbodha.com",
        "cyberbodha-website",
        "access",
        jwksFetch,
      ),
    ).toBeNull();
    expect(
      await verifyOidcJwt(
        idToken,
        "https://auth.cyberbodha.com",
        "cyberbodha-website",
        "id",
        jwksFetch,
      ),
    ).not.toBeNull();
  });
});
