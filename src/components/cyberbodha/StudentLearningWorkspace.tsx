import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  GraduationCap,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
import { AcademyHeader } from "./AcademyHeader";
import { AcademyFooter } from "./AcademyFooter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fetchMyEntitlements, useAuthSession, type StudentEntitlement } from "@/lib/auth-client";
import { ACADEMY_DIRECTORY } from "@/lib/ecosystem";

function formatDate(iso: string | null): string {
  if (!iso) return "No expiry";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function statusBadge(status: StudentEntitlement["status"]) {
  switch (status) {
    case "active":
      return (
        <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30 gap-1">
          <CheckCircle2 className="h-3 w-3" /> Authorized
        </Badge>
      );
    case "expired":
      return (
        <Badge variant="outline" className="border-amber-500/40 text-amber-400 gap-1">
          <Clock3 className="h-3 w-3" /> Expired
        </Badge>
      );
    case "revoked":
      return (
        <Badge variant="outline" className="border-red-500/40 text-red-400 gap-1">
          <XCircle className="h-3 w-3" /> Revoked
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="gap-1">
          <Lock className="h-3 w-3" /> {status}
        </Badge>
      );
  }
}

export function StudentLearningWorkspace() {
  const session = useAuthSession();
  const [entitlements, setEntitlements] = useState<StudentEntitlement[]>([]);
  const [loadingEntitlements, setLoadingEntitlements] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadEntitlements = async () => {
    setLoadingEntitlements(true);
    setError(null);
    try {
      const data = await fetchMyEntitlements();
      setEntitlements(data.entitlements);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load your course entitlements.");
    } finally {
      setLoadingEntitlements(false);
    }
  };

  useEffect(() => {
    if (session.authenticated) {
      void loadEntitlements();
    }
  }, [session.authenticated]);

  const authorizedCourses = entitlements.filter((e) => e.authorized);
  const inactiveCourses = entitlements.filter((e) => !e.authorized);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <AcademyHeader />

      <main className="flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl space-y-8">
          {/* Header Banner */}
          <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div>
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                <GraduationCap className="h-4 w-4" />
                MY LEARNING · CENTRAL STUDENT DASHBOARD
              </p>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
                {session.authenticated && session.user
                  ? `Welcome back, ${session.user.name || session.user.email}`
                  : "Access Your Authorized CyberBodha Courses"}
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
                {session.authenticated
                  ? "Your course entitlements are verified live against CyberBodha Central Identity (auth.cyberbodha.com). Launch directly into your enrolled academies."
                  : "Sign in with your central CyberBodha student account (OIDC + PKCE) to view active course enrollments and launch SOC Academy or Ethical Academy."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {session.authenticated ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void loadEntitlements()}
                    disabled={loadingEntitlements}
                    className="gap-1.5"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${loadingEntitlements ? "animate-spin" : ""}`}
                    />
                    <span>Refresh Access</span>
                  </Button>
                  {session.user?.roles.includes("admin") && (
                    <Button asChild variant="secondary" size="sm">
                      <Link to="/admin">Manage Enrollments</Link>
                    </Button>
                  )}
                  <Button asChild variant="outline" size="sm" className="gap-1.5">
                    <a href="/auth/logout">
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </a>
                  </Button>
                </>
              ) : (
                <Button asChild size="default" className="gap-2">
                  <a href="/auth/login?returnTo=%2Fstudent">
                    <LogIn className="h-4 w-4" />
                    <span>Sign in with CyberBodha ID</span>
                  </a>
                </Button>
              )}
            </div>
          </div>

          {/* Unconfigured Preview Notice */}
          {!session.loading && !session.configured && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                <div>
                  <p className="font-semibold text-foreground">
                    Central OIDC Identity Pending Environment Configuration
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    This deployment is ready for <code>auth.cyberbodha.com</code> OIDC PKCE
                    integration. Configure <code>AUTH_ISSUER_URL</code>, <code>AUTH_CLIENT_ID</code>
                    ,<code> AUTH_CLIENT_SECRET</code>, and <code>AUTH_SESSION_SECRET</code> on the
                    Cloudflare Worker preview environment to activate live sign-in and entitlement
                    enforcement.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Authenticated Student Content */}
          {session.authenticated && (
            <>
              {error && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300">
                  {error}
                </div>
              )}

              {/* Summary Metrics */}
              <section
                className="grid grid-cols-1 gap-4 sm:grid-cols-3"
                aria-label="Entitlement summary"
              >
                <div className="rounded-xl border border-border bg-card p-5">
                  <p className="text-xs font-medium text-muted-foreground">Authorized Courses</p>
                  <p className="mt-2 text-3xl font-extrabold text-foreground">
                    {authorizedCourses.length}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Verified live via auth.cyberbodha.com
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-5">
                  <p className="text-xs font-medium text-muted-foreground">Account Roles</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(session.user?.roles ?? ["student"]).map((r) => (
                      <Badge key={r} variant="secondary" className="capitalize">
                        {r}
                      </Badge>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">{session.user?.email}</p>
                </div>
                <div className="rounded-xl border border-border bg-card p-5">
                  <p className="text-xs font-medium text-muted-foreground">Expired / Revoked</p>
                  <p className="mt-2 text-3xl font-extrabold text-foreground">
                    {inactiveCourses.length}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Enforced immediately by academy backends
                  </p>
                </div>
              </section>

              {/* Authorized Courses List */}
              <section aria-labelledby="authorized-courses-heading" className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 id="authorized-courses-heading" className="text-lg font-bold">
                    Your Authorized Courses
                  </h2>
                  <Link
                    to="/courses"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    Browse Catalog <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {loadingEntitlements ? (
                  <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
                    Verifying active course entitlements…
                  </div>
                ) : authorizedCourses.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-card/50 p-8 text-center">
                    <Lock className="mx-auto h-8 w-8 text-muted-foreground" />
                    <h3 className="mt-3 text-base font-semibold">
                      No active course enrollments yet
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Once an administrator enrolls your account in a SOC Academy or Ethical Academy
                      program, your authorized courses will appear here automatically.
                    </p>
                    <Button asChild size="sm" className="mt-4">
                      <Link to="/courses">Explore Published Courses</Link>
                    </Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {authorizedCourses.map((item) => {
                      const isSoc = item.academy === "socacademy";
                      const Icon = isSoc ? ShieldCheck : Terminal;
                      return (
                        <article
                          key={item.id}
                          className="flex flex-col justify-between rounded-xl border border-border bg-card p-6 shadow-sm"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <Badge variant="outline" className="gap-1 text-[11px]">
                                <Icon className="h-3 w-3 text-primary" />
                                {item.academy === "socacademy"
                                  ? "SOC Academy"
                                  : item.academy === "ethicalacademy"
                                    ? "Ethical Academy"
                                    : "CyberBodha Core"}
                              </Badge>
                              {statusBadge(item.status)}
                            </div>

                            <h3 className="mt-3 text-base font-bold text-foreground">
                              {item.course_title}
                            </h3>
                            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                              {item.description}
                            </p>
                            <p className="mt-3 text-[11px] text-muted-foreground">
                              Access valid until:{" "}
                              <strong className="text-foreground">
                                {formatDate(item.expires_at)}
                              </strong>
                            </p>
                          </div>

                          <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-border/60 pt-4">
                            <Button asChild size="sm" className="gap-1.5">
                              <a href={item.launch_url} target="_blank" rel="noopener noreferrer">
                                <span>Launch Course</span>
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              </a>
                            </Button>
                            <Button asChild variant="ghost" size="sm">
                              <Link to="/courses/$slug" params={{ slug: item.course_slug }}>
                                Course Overview
                              </Link>
                            </Button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Expired / Revoked History */}
              {inactiveCourses.length > 0 && (
                <section aria-labelledby="inactive-courses-heading" className="space-y-3">
                  <h2
                    id="inactive-courses-heading"
                    className="text-base font-bold text-muted-foreground"
                  >
                    Expired or Revoked Enrollments
                  </h2>
                  <div className="space-y-2.5">
                    {inactiveCourses.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-border/70 bg-card/50 p-4 sm:flex-row sm:items-center"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-foreground">
                              {item.course_title}
                            </span>
                            {statusBadge(item.status)}
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {item.revoked_reason
                              ? `Reason: ${item.revoked_reason}`
                              : `Expired on ${formatDate(item.expires_at)}`}
                          </p>
                        </div>
                        <Button asChild variant="outline" size="sm">
                          <Link to="/contact">Contact Admissions</Link>
                        </Button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {/* Always show CyberBodha Academy Entry Points */}
          <section aria-labelledby="academy-launch-heading" className="space-y-4">
            <h2 id="academy-launch-heading" className="text-lg font-bold">
              CyberBodha Academies
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {ACADEMY_DIRECTORY.map((academy) => {
                const Icon = academy.id === "socacademy" ? ShieldCheck : Terminal;
                return (
                  <div
                    key={academy.id}
                    className="flex flex-col justify-between rounded-xl border border-border bg-card p-5"
                  >
                    <div>
                      <div className="flex items-center gap-2.5">
                        <Icon className="h-5 w-5 text-primary" />
                        <h3 className="font-bold text-foreground">{academy.name}</h3>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {academy.domain}
                        </span>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                        {academy.description}
                      </p>
                    </div>
                    <div className="mt-4">
                      <Button asChild variant="outline" size="sm" className="gap-1.5">
                        <a href={academy.url} target="_blank" rel="noopener noreferrer">
                          <span>Open {academy.shortName}</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </main>

      <AcademyFooter />
    </div>
  );
}
