"use client";

import { useEffect, useState } from "react";
import { Menu } from "lucide-react";
import { ThemeToggle } from "@/components/common/ThemeToggle";
import { RoleGuard } from "@/components/common/RoleGuard";
import type { UserRole } from "@/types/auth.types";
import { DashboardSidebar } from "./DashboardSidebar";
import type { DashboardShellProps } from "./dashboard.types";

export function DashboardShell({
  userRole,
  roleTitle,
  roleBadge,
  roleBadgeClassName,
  alwaysVisibleSidebar = false,
  allowDevelopmentPreview,
  companyStatus,
  companyStatusVerified,
  footerNote,
  footerSecurityText,
  navGroups,
  children,
}: DashboardShellProps) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  useEffect(() => {
    const toggleSidebar = () => setIsSidebarOpen((open) => !open);
    window.addEventListener(
      "talentgraph:toggle-dashboard-sidebar",
      toggleSidebar,
    );
    return () =>
      window.removeEventListener(
        "talentgraph:toggle-dashboard-sidebar",
        toggleSidebar,
      );
  }, []);

  // Allow related sub-roles (e.g. SUB_RECRUITER for RECRUITER, ADMIN for SYSTEM_ADMIN)
  const allowedRoles: UserRole[] =
    userRole === "RECRUITER"
      ? ["RECRUITER", "SUB_RECRUITER"]
      : userRole === "ADMIN" || userRole === "SYSTEM_ADMIN"
        ? ["SYSTEM_ADMIN", "ADMIN"]
        : [userRole as UserRole];
  const recruiterIconRail =
    alwaysVisibleSidebar && userRole.toLowerCase() === "recruiter";

  const shell = (
    <div className="flex min-h-screen w-full bg-background">
      <DashboardSidebar
        roleTitle={roleTitle}
        roleBadge={roleBadge}
        roleBadgeClassName={roleBadgeClassName}
        companyStatus={companyStatus}
        companyStatusVerified={companyStatusVerified}
        alwaysVisible={alwaysVisibleSidebar}
        navGroups={navGroups}
        isOpen={isSidebarOpen}
        isCollapsed={isSidebarCollapsed}
        onClose={() => setIsSidebarOpen(false)}
        onToggleCollapse={() =>
          setIsSidebarCollapsed((collapsed) => !collapsed)
        }
        footerNote={footerNote}
        footerSecurityText={footerSecurityText}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white/95 px-3 backdrop-blur dark:border-white/[0.08] dark:bg-[#0B0C0E]/95 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            {!recruiterIconRail && (
              <button
                type="button"
                aria-label="Open dashboard navigation"
                aria-controls="dashboard-sidebar"
                className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground lg:hidden"
                onClick={() => setIsSidebarOpen((open) => !open)}
              >
                <Menu aria-hidden="true" className="size-5" />
              </button>
            )}
            <span className="font-bold text-sm tracking-tight lg:hidden">
              TalentGraph
            </span>
          </div>
          <ThemeToggle />
        </div>
        <main className="min-w-0 w-full flex-1 overflow-y-auto p-2.5 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );

  return (
    <RoleGuard
      allowDevelopmentPreview={
        allowDevelopmentPreview ?? userRole === "RECRUITER"
      }
      allowedRoles={allowedRoles}
    >
      {shell}
    </RoleGuard>
  );
}
