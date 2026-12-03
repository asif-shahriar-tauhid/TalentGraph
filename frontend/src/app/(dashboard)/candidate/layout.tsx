"use client";

import {
  Bell,
  Briefcase,
  CreditCard,
  FileText,
  LayoutDashboard,
  Network,
  Settings,
  ShieldCheck,
  User,
} from "lucide-react";
import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layouts/dashboard";

export default function CandidateLayout({ children }: { children: ReactNode }) {
  return (
    <DashboardShell
      userRole="CANDIDATE"
      roleTitle="Candidate Workspace"
      roleBadge="CANDIDATE"
      roleBadgeClassName="border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      allowDevelopmentPreview={process.env.NODE_ENV === "development"}
      alwaysVisibleSidebar
      candidateRail
      navGroups={[
        {
          title: "My Portfolio",
          items: [
            {
              label: "Dashboard",
              href: "/candidate/dashboard",
              icon: LayoutDashboard,
              isActive: (path) => path === "/candidate/dashboard",
            },
            {
              label: "My Profile",
              href: "/candidate/profile",
              icon: User,
              isActive: (path) => path.startsWith("/candidate/profile"),
            },
            {
              label: "SkillGraph",
              href: "/candidate/skillgraph",
              icon: Network,
              isActive: (path) => path.startsWith("/candidate/skillgraph"),
            },
          ],
        },
        {
          title: "Opportunities",
          items: [
            {
              label: "Explore Jobs",
              href: "/candidate/jobs",
              icon: Briefcase,
              isActive: (path) => path.startsWith("/candidate/jobs"),
            },
            {
              label: "My Applications",
              href: "/candidate/applications",
              icon: FileText,
              isActive: (path) => path.startsWith("/candidate/applications"),
            },
            {
              label: "Assessment Center",
              href: "/candidate/assessments",
              icon: ShieldCheck,
              isActive: (path) => path.startsWith("/candidate/assessments"),
            },
          ],
        },
        {
          title: "Account",
          items: [
            {
              label: "Notifications",
              href: "/candidate/notifications",
              icon: Bell,
              isActive: (path) => path.startsWith("/candidate/notifications"),
            },
            {
              label: "Settings",
              href: "/candidate/settings",
              icon: Settings,
              isActive: (path) => path.startsWith("/candidate/settings"),
            },
            {
              label: "Subscription",
              href: "/candidate/subscription",
              icon: CreditCard,
              isActive: (path) => path.startsWith("/candidate/subscription"),
            },
          ],
        },
      ]}
    >
      {children}
    </DashboardShell>
  );
}
