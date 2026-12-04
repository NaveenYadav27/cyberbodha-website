import { createFileRoute } from "@tanstack/react-router";
import { StudentLearningWorkspace } from "@/components/cyberbodha/StudentLearningWorkspace";

export const Route = createFileRoute("/student")({
  head: () => ({
    meta: [
      { title: "My Learning | Student Dashboard | CyberBodha" },
      {
        name: "description",
        content:
          "Access your authorized CyberBodha courses across SOC Academy and Ethical Academy from your central student workspace.",
      },
      { property: "og:title", content: "My Learning | CyberBodha" },
      {
        property: "og:description",
        content: "View your authorized courses and launch SOC Academy or Ethical Academy.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StudentDashboard,
});

function StudentDashboard() {
  return <StudentLearningWorkspace />;
}
