"use client";

import { Menu, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { NotificationBellPopover } from "@/components/common/NotificationBellPopover";
import { RoleGuard } from "@/components/common/RoleGuard";
import {
  TourLauncherButton,
  TourProvider,
  type TourRole,
} from "@/components/tour";
import { useAuth } from "@/providers/authProvider";
import { useTheme } from "@/providers/themeProvider";
import type { UserRole } from "@/types/auth.types";
import { DashboardSidebar } from "./DashboardSidebar";
import type { DashboardShellProps } from "./dashboard.types";

export function DashboardShell({
  userRole,
  roleTitle,
  roleBadge,
  roleBadgeClassName,
  alwaysVisibleSidebar = false,
  candidateRail = false,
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
  const { isAuthenticated, role } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const nextTheme = resolvedTheme === "dark" ? "light" : "dark";

  useEffect(() => {
    const toggleSidebar = () => setIsSidebarOpen((open) => !open);
    const setSidebar = (event: Event) => {
      const detail = (event as CustomEvent<{ open?: boolean }>).detail;
      if (typeof detail?.open === "boolean") {
        setIsSidebarOpen(detail.open);
      }
    };
    window.addEventListener(
      "talentgraph:toggle-dashboard-sidebar",
      toggleSidebar,
    );
    window.addEventListener("talentgraph:set-dashboard-sidebar", setSidebar);
    return () => {
      window.removeEventListener(
        "talentgraph:toggle-dashboard-sidebar",
        toggleSidebar,
      );
      window.removeEventListener(
        "talentgraph:set-dashboard-sidebar",
        setSidebar,
      );
    };
  }, []);

  useEffect(() => {
    if (!isSidebarOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsSidebarOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isSidebarOpen]);

  // Allow related sub-roles (e.g. SUB_RECRUITER for RECRUITER, ADMIN for SYSTEM_ADMIN)
  const isAdminRole = userRole === "ADMIN" || userRole === "SYSTEM_ADMIN";
  const allowedRoles: UserRole[] =
    userRole === "RECRUITER"
      ? ["RECRUITER", "SUB_RECRUITER"]
      : isAdminRole
        ? ["SYSTEM_ADMIN", "ADMIN"]
        : [userRole as UserRole];
  const portalName = candidateRail
    ? "candidate"
    : isAdminRole
      ? "admin"
      : "recruiter";
  const tourRole: TourRole | null = candidateRail
    ? "candidate"
    : isAdminRole
      ? null
      : "recruiter";

  const shell = (
    <TourProvider role={tourRole}>
    <div
      data-portal={portalName}
      className={`flex min-h-dvh w-full overflow-x-clip bg-background [--landing-navbar-height:3.5rem] lg:[--landing-navbar-height:3rem] ${
        candidateRail ? "" : "tg-modern-portal"
      } ${isAdminRole ? "admin-dashboard" : ""}`}
    >
      <DashboardSidebar
        roleTitle={roleTitle}
        roleBadge={roleBadge}
        roleBadgeClassName={roleBadgeClassName}
        companyStatus={companyStatus}
        companyStatusVerified={companyStatusVerified}
        alwaysVisible={alwaysVisibleSidebar}
        candidateRail={candidateRail}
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
        {/* Mobile-only compact navigation bar (since GlobalHeader is removed from dashboards) */}
        <div className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur-md dark:border-[#1F2329] dark:bg-[#0D0F12]/95 lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setIsSidebarOpen((open) => !open)}
              aria-controls="dashboard-sidebar"
              aria-expanded={isSidebarOpen}
              aria-label={
                isSidebarOpen
                  ? "Close navigation menu"
                  : "Open navigation menu"
              }
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-800 transition-colors hover:bg-slate-100 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:bg-white/[0.08]"
            >
              <Menu aria-hidden="true" className="size-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-bold text-[#090D16] dark:text-white">
                TalentGraph
              </span>
              <span className="shrink-0 rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#B94F0B] dark:bg-orange-950 dark:text-orange-200">
                {roleBadge}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <TourLauncherButton variant="mobile" />
            <NotificationBellPopover
              enabled={isAuthenticated}
              role={role ?? userRole}
            />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${nextTheme} mode`}
              aria-pressed={resolvedTheme === "light"}
              title={`Switch to ${nextTheme} mode`}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-800 transition-colors hover:bg-slate-100 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:bg-white/[0.08]"
            >
              {resolvedTheme === "dark" ? (
                <Sun aria-hidden="true" className="size-4" />
              ) : (
                <Moon aria-hidden="true" className="size-4" />
              )}
            </button>
          </div>
        </div>

        {/* Desktop slim utility bar (notifications + theme toggle across all dashboard portals) */}
        <div className="sticky top-0 z-30 hidden h-12 shrink-0 items-center justify-end gap-2 border-b border-slate-200 bg-white/90 px-8 backdrop-blur-md dark:border-[#1F2329] dark:bg-[#0D0F12]/90 lg:flex">
          <TourLauncherButton variant="desktop" />
          <NotificationBellPopover
            enabled={isAuthenticated}
            role={role ?? userRole}
          />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${nextTheme} mode`}
            aria-pressed={resolvedTheme === "light"}
            title={`Switch to ${nextTheme} mode`}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-slate-800 transition-colors hover:bg-slate-200 hover:text-slate-950 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-white"
          >
            {resolvedTheme === "dark" ? (
              <Sun aria-hidden="true" className="size-4" />
            ) : (
              <Moon aria-hidden="true" className="size-4" />
            )}
          </button>
        </div>

        <main className="min-w-0 w-full flex-1 overflow-y-auto p-2.5 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
    </TourProvider>
  );

  return (
    <RoleGuard
      allowDevelopmentPreview={Boolean(allowDevelopmentPreview)}
      allowedRoles={allowedRoles}
    >
      {shell}
    </RoleGuard>
  );
}
