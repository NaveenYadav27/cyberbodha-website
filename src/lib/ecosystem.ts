/**
 * CyberBodha Multi-Application Ecosystem Registry.
 *
 * CyberBodha operates as three independent production Cloudflare applications
 * connected by a shared OIDC + entitlement authority (auth.cyberbodha.com).
 *
 * Preview deployments can override external targets via VITE_* build vars
 * without altering production defaults.
 */

export type EcosystemAcademyId = "cyberbodha" | "socacademy" | "ethicalacademy";

function envOverride(key: string, fallback: string): string {
  try {
    const val = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.[key];
    return val && val.trim().length > 0 ? val.trim().replace(/\/+$/, "") : fallback;
  } catch {
    return fallback;
  }
}

export const ECOSYSTEM_URLS = {
  home: envOverride("VITE_CYBERBODHA_HOME_URL", "https://cyberbodha.com"),
  socAcademy: envOverride("VITE_SOC_ACADEMY_URL", "https://socacademy.cyberbodha.com"),
  ethicalAcademy: envOverride("VITE_ETHICAL_ACADEMY_URL", "https://ethicalacademy.cyberbodha.com"),
  authIssuer: envOverride("VITE_AUTH_ISSUER_URL", "https://auth.cyberbodha.com"),
} as const;

export interface AcademyDirectoryEntry {
  id: Exclude<EcosystemAcademyId, "cyberbodha">;
  name: string;
  shortName: string;
  domain: string;
  url: string;
  tagline: string;
  description: string;
  responsibilities: string[];
  publishedCourseSlugs: string[];
  accent: "cyan" | "red";
}

export const ACADEMY_DIRECTORY: AcademyDirectoryEntry[] = [
  {
    id: "socacademy",
    name: "SOC Academy",
    shortName: "SOC Academy",
    domain: "socacademy.cyberbodha.com",
    url: ECOSYSTEM_URLS.socAcademy,
    tagline: "Defensive Operations, GRC & Blue Team Command",
    description:
      "Dedicated Cloudflare learning platform for Security Operations Center (SOC) training, Governance Risk & Compliance (GRC), live SIEM & detection labs, operational assessments, and course-specific learner progress.",
    responsibilities: [
      "SOC monitoring, alert triage & incident response learning",
      "GRC frameworks, risk governance & compliance training",
      "14+ hands-on SOC tooling & detection engineering labs",
      "Role-based operational assessments & progress tracking",
    ],
    publishedCourseSlugs: ["soc-analyst-professional", "siem-engineering-operations"],
    accent: "cyan",
  },
  {
    id: "ethicalacademy",
    name: "Ethical Academy",
    shortName: "Ethical Academy",
    domain: "ethicalacademy.cyberbodha.com",
    url: ECOSYSTEM_URLS.ethicalAcademy,
    tagline: "CEH v13 AI & Offensive Security Lab Environment",
    description:
      "Dedicated Cloudflare learning workspace for CEH v13 AI integrated ethical hacking, structured offensive security curricula, guided reconnaissance and exploitation labs, competency assessments, and learner portfolios.",
    responsibilities: [
      "CEH v13 AI integrated ethical hacking curriculum",
      "Structured offensive security & VAPT learning paths",
      "Guided practical ethical hacking labs & scope guardrails",
      "Knowledge assessments, practical proof & student progress",
    ],
    publishedCourseSlugs: ["ceh-v13-ai-ethical-hacking", "vapt-professional"],
    accent: "red",
  },
];

export interface CourseAcademyBinding {
  academy: EcosystemAcademyId;
  academyLabel: string;
  launchUrl: string;
  external: boolean;
}

const COURSE_ACADEMY_MAP: Record<string, CourseAcademyBinding> = {
  "soc-analyst-professional": {
    academy: "socacademy",
    academyLabel: "SOC Academy",
    launchUrl: ECOSYSTEM_URLS.socAcademy,
    external: true,
  },
  "soc-grc-governance": {
    academy: "socacademy",
    academyLabel: "SOC Academy",
    launchUrl: ECOSYSTEM_URLS.socAcademy,
    external: true,
  },
  "siem-engineering-operations": {
    academy: "socacademy",
    academyLabel: "SOC Academy",
    launchUrl: ECOSYSTEM_URLS.socAcademy,
    external: true,
  },
  "ceh-v13-ai-ethical-hacking": {
    academy: "ethicalacademy",
    academyLabel: "Ethical Academy",
    launchUrl: ECOSYSTEM_URLS.ethicalAcademy,
    external: true,
  },
  "vapt-professional": {
    academy: "ethicalacademy",
    academyLabel: "Ethical Academy",
    launchUrl: ECOSYSTEM_URLS.ethicalAcademy,
    external: true,
  },
};

export function getCourseAcademyBinding(slug: string): CourseAcademyBinding {
  return (
    COURSE_ACADEMY_MAP[slug] ?? {
      academy: "cyberbodha",
      academyLabel: "CyberBodha Core",
      launchUrl: `/courses/${slug}`,
      external: false,
    }
  );
}

export interface EcosystemNavLink {
  id: "home" | "soc-academy" | "ethical-academy" | "courses" | "login" | "my-learning";
  label: string;
  href: string;
  external: boolean;
}

export const ECOSYSTEM_NAV_LINKS: EcosystemNavLink[] = [
  { id: "home", label: "CyberBodha Home", href: "/", external: false },
  { id: "soc-academy", label: "SOC Academy", href: ECOSYSTEM_URLS.socAcademy, external: true },
  {
    id: "ethical-academy",
    label: "Ethical Academy",
    href: ECOSYSTEM_URLS.ethicalAcademy,
    external: true,
  },
  { id: "courses", label: "Courses", href: "/courses", external: false },
  { id: "my-learning", label: "My Learning", href: "/student", external: false },
  { id: "login", label: "Student Login", href: "/auth/login?returnTo=%2Fstudent", external: false },
];
