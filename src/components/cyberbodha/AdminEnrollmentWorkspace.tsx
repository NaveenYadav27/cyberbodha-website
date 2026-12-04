import { useEffect, useState } from "react";
import {
  Ban,
  CheckCircle2,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  UserPlus,
  Users,
} from "lucide-react";
import { AcademyHeader } from "./AcademyHeader";
import { AcademyFooter } from "./AcademyFooter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  createAdminUser,
  fetchAdminEnrollments,
  fetchAdminUsers,
  grantAdminEnrollment,
  revokeAdminEnrollment,
  useAuthSession,
  type AdminEnrollmentItem,
  type AdminUserItem,
} from "@/lib/auth-client";

const CANONICAL_COURSES = [
  { slug: "soc-analyst-professional", label: "SOC Analyst Professional (SOC Academy)" },
  { slug: "soc-grc-governance", label: "GRC & Security Operations Governance (SOC Academy)" },
  { slug: "siem-engineering-operations", label: "SIEM Engineering & Operations (SOC Academy)" },
  { slug: "ceh-v13-ai-ethical-hacking", label: "CEH v13 AI Ethical Hacking (Ethical Academy)" },
  { slug: "vapt-professional", label: "VAPT Professional (Ethical Academy)" },
  { slug: "linux-networking-cybersecurity", label: "Linux & Networking (CyberBodha Core)" },
  { slug: "cybersecurity-career-accelerator", label: "Career Accelerator (CyberBodha Core)" },
];

export function AdminEnrollmentWorkspace() {
  const session = useAuthSession();
  const isAdmin = session.authenticated && (session.user?.roles.includes("admin") ?? false);

  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [enrollments, setEnrollments] = useState<AdminEnrollmentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );

  // Grant enrollment form state
  const [enrollEmail, setEnrollEmail] = useState("");
  const [enrollCourseSlug, setEnrollCourseSlug] = useState(CANONICAL_COURSES[0]!.slug);
  const [enrollExpiresDate, setEnrollExpiresDate] = useState("");
  const [enrollNotes, setEnrollNotes] = useState("");

  // Create student user form state
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"student" | "instructor" | "admin">("student");

  const loadAll = async () => {
    setLoading(true);
    try {
      const [u, e] = await Promise.all([fetchAdminUsers(), fetchAdminEnrollments()]);
      setUsers(u);
      setEnrollments(e);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load enrollment data.",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      void loadAll();
    }
  }, [isAdmin]);

  const handleGrantEnrollment = async (event: React.FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    try {
      const expiresIso = enrollExpiresDate
        ? new Date(`${enrollExpiresDate}T23:59:59.000Z`).toISOString()
        : null;
      await grantAdminEnrollment({
        email: enrollEmail.trim(),
        course_slug: enrollCourseSlug,
        expires_at: expiresIso,
        notes: enrollNotes.trim() || null,
      });
      setFeedback({
        type: "success",
        text: `Granted ${enrollCourseSlug} to ${enrollEmail.trim()}.`,
      });
      setEnrollNotes("");
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to grant enrollment.",
      });
    }
  };

  const handleCreateUser = async (event: React.FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    try {
      const created = await createAdminUser({
        email: newEmail.trim(),
        full_name: newName.trim(),
        password: newPassword,
        roles: [newRole],
      });
      setFeedback({
        type: "success",
        text: `Created ${newRole} account for ${created.email}.`,
      });
      setNewEmail("");
      setNewName("");
      setNewPassword("");
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to create account.",
      });
    }
  };

  const handleRevoke = async (enrollment: AdminEnrollmentItem) => {
    setFeedback(null);
    try {
      await revokeAdminEnrollment(
        enrollment.id,
        `Revoked by ${session.user?.email ?? "admin"} via CyberBodha Admin`,
      );
      setFeedback({
        type: "success",
        text: `Revoked ${enrollment.course_slug} for ${enrollment.user_email}. Academy access denied immediately.`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to revoke enrollment.",
      });
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <AcademyHeader />

      <main className="flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl space-y-8">
          {/* Header */}
          <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div>
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                <Shield className="h-4 w-4" />
                COURSE ENROLLMENT ADMINISTRATION
              </p>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
                Identity &amp; Entitlement Control Center
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
                Provision student accounts, grant time-bound course entitlements, and immediately
                revoke access across SOC Academy and Ethical Academy via{" "}
                <code>auth.cyberbodha.com</code>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {isAdmin && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void loadAll()}
                  disabled={loading}
                  className="gap-1.5"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                  <span>Refresh</span>
                </Button>
              )}
              {session.authenticated ? (
                <Button asChild variant="outline" size="sm" className="gap-1.5">
                  <a href="/auth/logout">
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </a>
                </Button>
              ) : (
                <Button asChild size="sm" className="gap-1.5">
                  <a href="/auth/login?returnTo=%2Fadmin">
                    <LogIn className="h-3.5 w-3.5" />
                    <span>Admin Sign In</span>
                  </a>
                </Button>
              )}
            </div>
          </div>

          {!session.loading && !session.authenticated && (
            <div className="rounded-xl border border-border bg-card p-8 text-center">
              <ShieldAlert className="mx-auto h-9 w-9 text-primary" />
              <h2 className="mt-3 text-lg font-bold">Administrator Authentication Required</h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                Course enrollment operations require an active OIDC administrator session verified
                server-side by CyberBodha Identity.
              </p>
              <Button asChild className="mt-5 gap-2">
                <a href="/auth/login?returnTo=%2Fadmin">
                  <LogIn className="h-4 w-4" />
                  <span>Sign in as Administrator</span>
                </a>
              </Button>
            </div>
          )}

          {session.authenticated && !isAdmin && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
                <div>
                  <h2 className="text-sm font-bold text-foreground">Access Denied (403)</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Signed in as <strong>{session.user?.email}</strong>, which does not hold the{" "}
                    <code>admin</code> role. Server-side authorization prevents access to enrollment
                    management APIs.
                  </p>
                </div>
              </div>
            </div>
          )}

          {isAdmin && (
            <>
              {feedback && (
                <div
                  role="status"
                  className={`rounded-xl border p-4 text-xs font-medium ${
                    feedback.type === "success"
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-red-500/30 bg-red-500/10 text-red-300"
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              {/* Forms Grid */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* Grant Enrollment Form */}
                <form
                  onSubmit={(e) => void handleGrantEnrollment(e)}
                  className="space-y-4 rounded-xl border border-border bg-card p-6"
                >
                  <div className="flex items-center gap-2">
                    <Plus className="h-4 w-4 text-primary" />
                    <h2 className="text-base font-bold">Grant Course Entitlement</h2>
                  </div>

                  <div>
                    <label htmlFor="enroll-email" className="block text-xs font-semibold mb-1.5">
                      Student Email
                    </label>
                    <input
                      id="enroll-email"
                      type="email"
                      required
                      value={enrollEmail}
                      onChange={(e) => setEnrollEmail(e.target.value)}
                      placeholder="student@cyberbodha.com"
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                    />
                  </div>

                  <div>
                    <label htmlFor="enroll-course" className="block text-xs font-semibold mb-1.5">
                      Course &amp; Academy
                    </label>
                    <select
                      id="enroll-course"
                      value={enrollCourseSlug}
                      onChange={(e) => setEnrollCourseSlug(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                    >
                      {CANONICAL_COURSES.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="enroll-expiry" className="block text-xs font-semibold mb-1.5">
                        Expiry Date (Optional)
                      </label>
                      <input
                        id="enroll-expiry"
                        type="date"
                        value={enrollExpiresDate}
                        onChange={(e) => setEnrollExpiresDate(e.target.value)}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                      />
                    </div>
                    <div>
                      <label htmlFor="enroll-notes" className="block text-xs font-semibold mb-1.5">
                        Cohort / Notes
                      </label>
                      <input
                        id="enroll-notes"
                        type="text"
                        value={enrollNotes}
                        onChange={(e) => setEnrollNotes(e.target.value)}
                        placeholder="Batch 2026-Q4"
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                      />
                    </div>
                  </div>

                  <Button type="submit" size="sm" className="w-full gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Grant / Activate Enrollment</span>
                  </Button>
                </form>

                {/* Create User Account Form */}
                <form
                  onSubmit={(e) => void handleCreateUser(e)}
                  className="space-y-4 rounded-xl border border-border bg-card p-6"
                >
                  <div className="flex items-center gap-2">
                    <UserPlus className="h-4 w-4 text-primary" />
                    <h2 className="text-base font-bold">Provision Student / Staff Account</h2>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="new-name" className="block text-xs font-semibold mb-1.5">
                        Full Name
                      </label>
                      <input
                        id="new-name"
                        type="text"
                        required
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="Aarav Sharma"
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                      />
                    </div>
                    <div>
                      <label htmlFor="new-role" className="block text-xs font-semibold mb-1.5">
                        Role
                      </label>
                      <select
                        id="new-role"
                        value={newRole}
                        onChange={(e) =>
                          setNewRole(e.target.value as "student" | "instructor" | "admin")
                        }
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                      >
                        <option value="student">Student</option>
                        <option value="instructor">Instructor</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="new-email" className="block text-xs font-semibold mb-1.5">
                      Email Address
                    </label>
                    <input
                      id="new-email"
                      type="email"
                      required
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="learner@example.com"
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                    />
                  </div>

                  <div>
                    <label htmlFor="new-password" className="block text-xs font-semibold mb-1.5">
                      Temporary Password (min 8 characters)
                    </label>
                    <input
                      id="new-password"
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Set initial password"
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                    />
                  </div>

                  <Button type="submit" variant="secondary" size="sm" className="w-full gap-1.5">
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Create Identity Account</span>
                  </Button>
                </form>
              </div>

              {/* Enrollments Table */}
              <section className="rounded-xl border border-border bg-card p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold">Course Enrollments ({enrollments.length})</h2>
                  <span className="text-xs text-muted-foreground">
                    Revocation takes effect immediately on all academies
                  </span>
                </div>

                {enrollments.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No enrollments recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-border text-muted-foreground">
                          <th className="py-2 pr-4 font-semibold">Student</th>
                          <th className="py-2 pr-4 font-semibold">Course</th>
                          <th className="py-2 pr-4 font-semibold">Academy</th>
                          <th className="py-2 pr-4 font-semibold">Status</th>
                          <th className="py-2 pr-4 font-semibold">Expiry</th>
                          <th className="py-2 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {enrollments.map((item) => (
                          <tr key={item.id}>
                            <td className="py-3 pr-4">
                              <div className="font-semibold text-foreground">
                                {item.user_full_name}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {item.user_email}
                              </div>
                            </td>
                            <td className="py-3 pr-4 font-medium">{item.course_title}</td>
                            <td className="py-3 pr-4 font-mono text-[11px]">
                              {item.course_academy}
                            </td>
                            <td className="py-3 pr-4">
                              <Badge
                                variant={item.authorized ? "default" : "outline"}
                                className="capitalize"
                              >
                                {item.effective_status}
                              </Badge>
                            </td>
                            <td className="py-3 pr-4 text-muted-foreground">
                              {item.expires_at
                                ? new Date(item.expires_at).toLocaleDateString()
                                : "No expiry"}
                            </td>
                            <td className="py-3 text-right">
                              {item.authorized ? (
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="sm"
                                  onClick={() => void handleRevoke(item)}
                                  className="h-7 gap-1 px-2.5 text-[11px]"
                                >
                                  <Ban className="h-3 w-3" />
                                  <span>Revoke</span>
                                </Button>
                              ) : (
                                <span className="text-[11px] text-muted-foreground">Inactive</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Users List */}
              <section className="rounded-xl border border-border bg-card p-6 space-y-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-primary" />
                  <h2 className="text-base font-bold">Registered Identities ({users.length})</h2>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {users.map((u) => (
                    <div
                      key={u.id}
                      className="rounded-lg border border-border/70 bg-secondary/30 p-3 text-xs"
                    >
                      <div className="font-semibold text-foreground">{u.full_name}</div>
                      <div className="text-[11px] text-muted-foreground">{u.email}</div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {u.roles.map((r) => (
                          <Badge key={r} variant="outline" className="text-[10px] capitalize">
                            {r}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </main>

      <AcademyFooter />
    </div>
  );
}
