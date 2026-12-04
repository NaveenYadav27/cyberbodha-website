import { createFileRoute } from "@tanstack/react-router";
import { AdminEnrollmentWorkspace } from "@/components/cyberbodha/AdminEnrollmentWorkspace";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Enrollment Administration | CyberBodha" },
      {
        name: "description",
        content:
          "Manage student identities, course entitlements, enrollment expiries, and access revocations across the CyberBodha ecosystem.",
      },
      { property: "og:title", content: "Enrollment Administration | CyberBodha" },
      {
        property: "og:description",
        content: "Central CyberBodha identity and course entitlement administration.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminDashboard,
});

function AdminDashboard() {
  return <AdminEnrollmentWorkspace />;
}
