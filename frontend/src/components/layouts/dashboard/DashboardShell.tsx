"use client";

import { useEffect, useState } from "react";
import { Menu } from "lucide-react";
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
        <div className="flex h-12 shrink-0 items-center px-4 lg:hidden">
          <button
            type="button"
            aria-label="Open dashboard navigation"
            aria-controls="dashboard-sidebar"
            className="flex size-10 items-center justify-center rounded-lg border border-border bg-card text-foreground"
            onClick={() => setIsSidebarOpen((open) => !open)}
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>
        </div>
        <main className="min-w-0 w-full flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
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
