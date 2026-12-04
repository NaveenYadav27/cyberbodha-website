import { Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, CheckCircle2, ShieldCheck, Terminal, Globe } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { COURSES } from "@/data/courses";
import { ACADEMY_DIRECTORY } from "@/lib/ecosystem";

export function AcademyDirectorySection() {
  return (
    <section
      id="academies"
      className="border-b border-border bg-card/40 px-4 py-16 sm:px-6 lg:px-8"
      aria-labelledby="academies-heading"
    >
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-3xl">
            <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
              <Globe className="h-3.5 w-3.5" />
              CYBERBODHA LEARNING ECOSYSTEM
            </p>
            <h2
              id="academies-heading"
              className="text-2xl font-extrabold tracking-tight sm:text-3xl"
            >
              Specialized Academies, One Unified Student Identity
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Explore published programs centrally on CyberBodha, sign in once with your CyberBodha
              student identity, and launch directly into our dedicated SOC and Ethical Hacking
              academy environments.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Button asChild variant="outline" size="sm">
              <Link to="/student">My Learning</Link>
            </Button>
            <Button asChild size="sm">
              <a href="/auth/login?returnTo=%2Fstudent">Student Login</a>
            </Button>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {ACADEMY_DIRECTORY.map((academy) => {
            const Icon = academy.id === "socacademy" ? ShieldCheck : Terminal;
            const publishedCourses = academy.publishedCourseSlugs
              .map((slug) => COURSES.find((c) => c.slug === slug && c.published))
              .filter((c): c is NonNullable<typeof c> => Boolean(c));

            return (
              <article
                key={academy.id}
                className="flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-sm transition-all hover:border-primary/40 hover:shadow-md sm:p-7"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                          academy.accent === "cyan"
                            ? "bg-sky-500/15 text-sky-400"
                            : "bg-primary/15 text-primary"
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div>
                        <h3 className="text-xl font-bold text-foreground">{academy.name}</h3>
                        <p className="font-mono text-xs text-muted-foreground">{academy.domain}</p>
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[11px] font-semibold">
                      Independent Academy
                    </Badge>
                  </div>

                  <p className="mt-4 text-sm font-semibold text-foreground">{academy.tagline}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {academy.description}
                  </p>

                  <ul className="mt-5 space-y-2">
                    {academy.responsibilities.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2 text-xs text-muted-foreground"
                      >
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-6 border-t border-border/70 pt-4">
                    <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Published Courses
                    </p>
                    <div className="space-y-2">
                      {publishedCourses.map((course) => (
                        <Link
                          key={course.slug}
                          to="/courses/$slug"
                          params={{ slug: course.slug }}
                          className="flex items-center justify-between rounded-lg border border-border/70 bg-secondary/40 px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-secondary"
                        >
                          <span className="truncate pr-2">{course.title}</span>
                          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-primary">
                            Syllabus <ArrowRight className="h-3 w-3" />
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4">
                  <Button asChild variant="default" size="sm" className="gap-1.5">
                    <a href={academy.url} target="_blank" rel="noopener noreferrer">
                      <span>Launch {academy.shortName}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                  <Button asChild variant="ghost" size="sm" className="gap-1 text-xs">
                    <Link to="/courses">
                      <span>Explore All Courses</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
