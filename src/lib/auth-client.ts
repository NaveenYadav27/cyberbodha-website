import { useEffect, useState, useCallback } from "react";

export interface AuthSessionUser {
  sub: string;
  email: string;
  name: string;
  roles: string[];
  entitlement_version?: number | undefined;
}

export interface AuthSessionState {
  loading: boolean;
  configured: boolean;
  authenticated: boolean;
  user: AuthSessionUser | null;
  issuer?: string | undefined;
}

export interface StudentEntitlement {
  id: string;
  course_slug: string;
  course_title: string;
  academy: "socacademy" | "ethicalacademy" | "cyberbodha";
  launch_url: string;
  description: string;
  status: "active" | "expired" | "revoked" | "not_started" | "not_enrolled" | "user_suspended";
  authorized: boolean;
  starts_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  revoked_reason: string | null;
}

export interface AdminUserItem {
  id: string;
  email: string;
  full_name: string;
  status: "active" | "suspended" | "disabled";
  roles: string[];
  created_at: string;
}

export interface AdminEnrollmentItem {
  id: string;
  user_id: string;
  user_email: string;
  user_full_name: string;
  course_slug: string;
  course_title: string;
  course_academy: "socacademy" | "ethicalacademy" | "cyberbodha";
  status: "active" | "revoked";
  effective_status: string;
  authorized: boolean;
  starts_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  revoked_reason: string | null;
  notes: string | null;
}

export function useAuthSession(): AuthSessionState & { refresh: () => Promise<void> } {
  const [state, setState] = useState<AuthSessionState>({
    loading: true,
    configured: false,
    authenticated: false,
    user: null,
  });

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/session", { credentials: "same-origin" });
      if (!res.ok) {
        setState({ loading: false, configured: false, authenticated: false, user: null });
        return;
      }
      const data = (await res.json()) as {
        configured?: boolean;
        authenticated?: boolean;
        user?: AuthSessionUser | null;
        issuer?: string;
      };
      setState({
        loading: false,
        configured: Boolean(data.configured),
        authenticated: Boolean(data.authenticated),
        user: data.user ?? null,
        issuer: data.issuer,
      });
    } catch {
      setState({ loading: false, configured: false, authenticated: false, user: null });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { ...state, refresh };
}

export async function fetchMyEntitlements(): Promise<{
  user: AuthSessionUser;
  entitlements: StudentEntitlement[];
}> {
  const res = await fetch("/api/student/entitlements", { credentials: "same-origin" });
  if (!res.ok) {
    throw new Error(`Failed to load entitlements (${res.status})`);
  }
  return res.json() as Promise<{ user: AuthSessionUser; entitlements: StudentEntitlement[] }>;
}

export async function fetchAdminUsers(): Promise<AdminUserItem[]> {
  const res = await fetch("/api/admin/users", { credentials: "same-origin" });
  if (!res.ok) throw new Error(`Failed to load users (${res.status})`);
  const data = (await res.json()) as { users: AdminUserItem[] };
  return data.users;
}

export async function createAdminUser(payload: {
  email: string;
  full_name: string;
  password: string;
  roles: string[];
}): Promise<AdminUserItem> {
  const res = await fetch("/api/admin/users", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { user?: AdminUserItem; message?: string };
  if (!res.ok || !data.user)
    throw new Error(data.message ?? `Failed to create user (${res.status})`);
  return data.user;
}

export async function fetchAdminEnrollments(): Promise<AdminEnrollmentItem[]> {
  const res = await fetch("/api/admin/enrollments", { credentials: "same-origin" });
  if (!res.ok) throw new Error(`Failed to load enrollments (${res.status})`);
  const data = (await res.json()) as { enrollments: AdminEnrollmentItem[] };
  return data.enrollments;
}

export async function grantAdminEnrollment(payload: {
  email: string;
  course_slug: string;
  expires_at?: string | null;
  notes?: string | null;
}): Promise<void> {
  const res = await fetch("/api/admin/enrollments", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(data.message ?? `Failed to grant enrollment (${res.status})`);
  }
}

export async function revokeAdminEnrollment(enrollmentId: string, reason: string): Promise<void> {
  const res = await fetch(`/api/admin/enrollments/${encodeURIComponent(enrollmentId)}/revoke`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(data.message ?? `Failed to revoke enrollment (${res.status})`);
  }
}
