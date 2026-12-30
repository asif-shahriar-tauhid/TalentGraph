"use client";

import {
  Archive,
  Briefcase,
  Building2,
  CreditCard,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layouts/dashboard";
import { useMyCompany, useRecruiterDashboard } from "@/hooks";
import { useAuth } from "@/providers/authProvider";

export default function RecruiterLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { data: companyRes } = useMyCompany(Boolean(user));
  const { data: dashboardRes } = useRecruiterDashboard(Boolean(user));
  const linkedCompany = companyRes?.data ?? user?.recruiterProfile?.company;
  const companyStatus = linkedCompany?.name || "Unassigned";
  const companyStatusVerified =
    linkedCompany?.verificationStatus === "VERIFIED";
  const activeJobsCount = dashboardRes?.data?.summary.activeJobs ?? 0;
  const totalApplicantsCount = dashboardRes?.data?.summary.totalApplicants ?? 0;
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
            {
              label: "Job Archive",
              href: "/recruiter/archive",
              icon: Archive,
              dataTour: "recruiter-nav-archive",
              isActive: (path) =>
                path === "/recruiter/archive" ||
                path.startsWith("/recruiter/archive/"),
            },
          ],
        },
      ]}
    >
      {user?.needPasswordChange && (
        <div
          role="status"
          className="mb-4 flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between"
        >
          <span className="flex items-center gap-2 font-medium">
            <KeyRound aria-hidden="true" className="size-4 shrink-0" />
            Temporary password active — please update your password to secure your account.
          </span>
          <Link
            href="/recruiter/settings"
            className="inline-flex shrink-0 items-center justify-center rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-semibold text-amber-950 transition-colors hover:bg-amber-100 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-100 dark:hover:bg-amber-500/30"
          >
            Update password
          </Link>
        </div>
      )}
      {children}
    </DashboardShell>
  );
}
