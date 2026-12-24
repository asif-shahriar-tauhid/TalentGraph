"use client";

import {
  Bell,
  Briefcase,
  CreditCard,
  FileSpreadsheet,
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
              description: "Overview of activity and progress",
              isActive: (path) => path === "/candidate/dashboard",
            },
            {
              label: "My Profile",
              href: "/candidate/profile",
              icon: User,
              description: "Manage CV and GitHub repos",
              isActive: (path) => path.startsWith("/candidate/profile"),
            },
            {
              label: "SkillGraph",
              href: "/candidate/skillgraph",
              icon: Network,
              description: "Verified skills and AST proof",
              isActive: (path) => path.startsWith("/candidate/skillgraph"),
            },
            {
              label: "CV Builder",
              href: "/candidate/cv-builder",
              icon: FileSpreadsheet,
              description: "Generate ATS PDF & DOCX CV",
              isActive: (path) => path.startsWith("/candidate/cv-builder"),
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
              description: "Browse open roles and matches",
              isActive: (path) => path.startsWith("/candidate/jobs"),
            },
            {
              label: "My Applications",
              href: "/candidate/applications",
              icon: FileText,
              description: "Track submitted jobs and stages",
              isActive: (path) => path.startsWith("/candidate/applications"),
            },
            {
              label: "Assessment Center",
              href: "/candidate/assessments",
              icon: ShieldCheck,
              description: "Proctored mobile exams and rules",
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
              description: "Live application and sync alerts",
              isActive: (path) => path.startsWith("/candidate/notifications"),
            },
            {
              label: "Settings",
              href: "/candidate/settings",
              icon: Settings,
              description: "Account security and app preferences",
              isActive: (path) => path.startsWith("/candidate/settings"),
            },
            {
              label: "Subscription",
              href: "/candidate/subscription",
              icon: CreditCard,
              description: "Manage plan and sync quota",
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
