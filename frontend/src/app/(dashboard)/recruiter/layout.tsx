"use client";

import {
  Briefcase,
  Building2,
  CreditCard,
  GitBranch,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layouts/dashboard";
import { useMyCompany, useRecruiterJobs } from "@/hooks";
import { useAuth } from "@/providers/authProvider";

export default function RecruiterLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { data: companyRes } = useMyCompany(Boolean(user));
  const { data: jobsRes } = useRecruiterJobs({ limit: 100 }, Boolean(user));
  const linkedCompany = companyRes?.data ?? user?.recruiterProfile?.company;
  const companyStatus = linkedCompany?.name || "Unassigned";
  const companyStatusVerified =
    linkedCompany?.verificationStatus === "VERIFIED";
  const activeJobsCount =
    jobsRes?.data?.filter((j) => j.status === "ACTIVE").length ?? 0;
  const totalApplicantsCount =
    jobsRes?.data?.reduce((sum, j) => sum + j._count.applications, 0) ?? 0;
  const roleBadge =
    user?.role === "SUB_RECRUITER" ? "SUB-RECRUITER" : "RECRUITER";

  return (
    <DashboardShell
      userRole="RECRUITER"
      roleTitle="Recruiter"
      roleBadge={roleBadge}
      roleBadgeClassName="border-orange-500/30 bg-orange-500/10 text-[#B94F0B] dark:text-[#FB923C]"
      alwaysVisibleSidebar
      companyStatus={companyStatus}
      companyStatusVerified={companyStatusVerified}
      footerNote="Recruiter workspace"
      footerSecurityText="Hiring decisions remain human-owned."
      navGroups={[
        {
          title: "Hiring desk",
          items: [
            {
              label: "Dashboard",
              href: "/recruiter/dashboard",
              icon: LayoutDashboard,
              isActive: (path) =>
                path === "/recruiter" || path === "/recruiter/dashboard",
            },
            {
              label: "Company Profile",
              href: "/recruiter/company",
              icon: Building2,
              isActive: (path) =>
                path === "/recruiter/company" ||
                path.startsWith("/recruiter/company/"),
            },
            {
              label: "Job Management",
              href: "/recruiter/jobs",
              icon: Briefcase,
              badge: activeJobsCount,
              isActive: (path) =>
                path === "/recruiter/jobs" ||
                (path.startsWith("/recruiter/jobs/") &&
                  !path.endsWith("/applicants") &&
                  !path.includes("/candidates/") &&
                  !path.includes("/pipeline")),
            },
          ],
        },
        {
          title: "Candidate review",
          items: [
            {
              label: "Applicants & Rankings",
              href: "/recruiter/applicants",
              icon: Users,
              badge: totalApplicantsCount,
              isActive: (path) =>
                path === "/recruiter/applicants" ||
                (path.startsWith("/recruiter/jobs/") &&
                  (path.endsWith("/applicants") ||
                    path.includes("/candidates/"))),
            },
            {
              label: "Assessment Review",
              href: "/recruiter/assessments",
              icon: ShieldCheck,
              isActive: (path) => path.startsWith("/recruiter/assessments"),
            },
            {
              label: "Hiring Pipeline",
              href: "/recruiter/pipeline",
              icon: GitBranch,
              isActive: (path) =>
                path === "/recruiter/pipeline" ||
                path.startsWith("/recruiter/pipeline/") ||
                (path.startsWith("/recruiter/jobs/") &&
                  (path.endsWith("/pipeline") ||
                    path.includes("/pipeline/"))),
            },
          ],
        },
        {
          title: "Organization",
          items: [
            {
              label: "Billing & Plans",
              href: "/recruiter/billing",
              icon: CreditCard,
              isActive: (path) => path.startsWith("/recruiter/billing"),
            },
            {
              label: "Recruiter Settings",
              href: "/recruiter/settings",
              icon: Settings,
              isActive: (path) => path.startsWith("/recruiter/settings"),
            },
          ],
        },
      ]}
    >
      {children}
    </DashboardShell>
  );
}
