"use client";

import {
  BadgeCheck,
  Building2,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Logo from "@/asset/svg/Logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useGithubSyncStatus } from "@/hooks";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/authProvider";
import { useTheme } from "@/providers/themeProvider";
import type { NavGroup } from "./dashboard.types";

interface DashboardSidebarProps {
  roleTitle: string;
  roleBadge: string;
  roleBadgeClassName?: string;
  companyStatus?: string;
  companyStatusVerified?: boolean;
  alwaysVisible?: boolean;
  candidateRail?: boolean;
  navGroups: NavGroup[];
  isOpen?: boolean;
  isCollapsed?: boolean;
  onClose?: () => void;
  onToggleCollapse?: () => void;
  footerNote?: string;
  footerSecurityText?: string;
}

export function DashboardSidebar({
  roleTitle,
  roleBadge,
  roleBadgeClassName,
  companyStatus,
  companyStatusVerified = false,
  alwaysVisible = false,
  candidateRail = false,
  navGroups,
  isOpen = false,
  isCollapsed = false,
  onClose,
  onToggleCollapse,
  footerNote,
  footerSecurityText,
}: DashboardSidebarProps) {
  const pathname = usePathname() ?? "/";
  const normalizedPathname = pathname.replace(/\/+$/, "") || "/";
  const { user, role, logout, logoutPending } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
  const {
    data: candidateSyncStatusRes,
    isError: isCandidateQuotaError,
  } = useGithubSyncStatus(candidateRail && Boolean(user));
  const collapsed = isCollapsed;

  const isAdminPortal =
    !candidateRail &&
    (roleTitle.toLowerCase().includes("admin") ||
      roleBadge.toLowerCase().includes("admin"));
  const isRecruiterPortal =
    !candidateRail &&
    !isAdminPortal &&
    (alwaysVisible ||
      role?.toLowerCase() === "recruiter" ||
      roleTitle.toLowerCase() === "recruiter");
  const isWorkspaceRail = isRecruiterPortal || isAdminPortal;

  const userInitials =
    user?.name
      ?.split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "";

  const recruiterInitials = userInitials || "RC";
  const adminInitials = userInitials || "SA";
  const recruiterName = user?.name || "Recruiter Account";
  const adminName = user?.name || "System Admin";

  const workspaceName =
    user?.recruiterProfile?.company?.name ||
    (companyStatus && companyStatus !== "Unassigned"
      ? companyStatus
      : "Unassigned Workspace");
  const workspaceVerificationStatus = companyStatusVerified
    ? "Verified"
    : "Awaiting Verification";

  const candidateQuotaUsed =
    candidateSyncStatusRes?.data?.quotaDetails?.used ?? 0;
  const candidateQuotaTotal =
    candidateSyncStatusRes?.data?.quotaDetails?.total ?? 3;
  const candidateQuotaProgress =
    candidateQuotaTotal > 0
      ? Math.min(
          100,
          Math.max(0, (candidateQuotaUsed / candidateQuotaTotal) * 100),
        )
      : 0;

  return (
    <>
      {/* Mobile backdrop — active for Candidate, Recruiter, and Admin */}
      {isOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        id="dashboard-sidebar"
        aria-label={
          candidateRail
            ? "Candidate Workspace sidebar"
            : isAdminPortal
              ? "Admin Workspace sidebar"
              : isRecruiterPortal
                ? "Recruiter Workspace sidebar"
                : `${roleTitle} sidebar`
        }
        className={cn(
          "z-50 flex h-dvh shrink-0 flex-col border-r border-border/80 bg-card transition-[transform,width] duration-300 lg:h-dvh",
          candidateRail
            ? cn(
                isOpen
                  ? "fixed inset-y-0 left-0 h-dvh w-64 overflow-x-hidden shadow-2xl lg:sticky lg:top-0 lg:bottom-auto lg:h-dvh lg:w-64 lg:shadow-none"
                  : "sticky top-0 h-dvh w-12 shrink-0 overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:w-16 lg:h-dvh lg:w-64",
                collapsed && "lg:w-16",
                "border-slate-200 bg-white text-slate-900 dark:border-[#1F2329] dark:bg-[#0D0F12] dark:text-white",
              )
            : isWorkspaceRail
              ? cn(
                  isOpen
                    ? "fixed inset-y-0 left-0 h-dvh w-64 overflow-x-hidden shadow-2xl lg:sticky lg:top-0 lg:bottom-auto lg:h-dvh lg:w-64 lg:shadow-none"
                    : "sticky top-0 h-dvh w-12 shrink-0 overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:w-16 lg:h-dvh lg:w-64",
                  collapsed && "lg:w-16",
                  "border-slate-200 bg-white text-slate-900 dark:border-[#1F2329] dark:bg-[#0D0F12] dark:text-white",
                )
              : alwaysVisible
                ? cn(
                    "fixed inset-y-0 left-0 w-64 overflow-x-hidden",
                    isOpen ? "translate-x-0" : "-translate-x-full",
                    "lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0",
                    collapsed && "lg:w-16",
                  )
                : cn(
                    "fixed top-0 bottom-0 left-0 w-64 lg:static lg:translate-x-0",
                    isOpen ? "translate-x-0" : "-translate-x-full",
                    collapsed ? "lg:w-16" : "lg:w-64",
                  ),
        )}
      >
        {/* Brand & Workspace Header */}
        <div
          className={cn(
            "flex min-h-16 items-center border-b border-border/80",
            candidateRail &&
              "h-16 min-h-16 justify-center border-slate-200 px-1 lg:h-20 lg:min-h-20 lg:justify-between lg:px-4 dark:border-[#1F2329]",
            candidateRail && isOpen && "justify-between px-4",
            candidateRail && collapsed && "lg:justify-between lg:gap-1 lg:px-1",
            isWorkspaceRail &&
              cn(
                "h-16 min-h-16 border-slate-200 dark:border-[#1F2329] lg:h-20 lg:min-h-20",
                isOpen ? "justify-between px-4" : "justify-center px-1",
                collapsed
                  ? "lg:flex-col lg:justify-center lg:gap-1 lg:px-1"
                  : "lg:flex-row lg:justify-between lg:px-4",
              ),
            !candidateRail &&
              !isWorkspaceRail &&
              (collapsed && !alwaysVisible
                ? "justify-center px-2"
                : "justify-between px-5"),
          )}
        >
          <Link
            href="/"
            aria-label="TalentGraph home"
            className={cn(
              "flex min-w-0 items-center gap-2",
              candidateRail && "justify-center",
              isWorkspaceRail && "justify-center",
              collapsed && !alwaysVisible && "hidden",
              collapsed &&
                alwaysVisible &&
                !isWorkspaceRail &&
                !candidateRail &&
                "lg:hidden",
            )}
            title={
              candidateRail || isWorkspaceRail
                ? `TalentGraph — ${roleTitle}`
                : undefined
            }
          >
            {candidateRail ? (
              <>
                <Logo size={collapsed ? 26 : 40} showText={false} />
                <span
                  className={cn(
                    "min-w-0",
                    !isOpen && "hidden lg:block",
                    collapsed && "lg:hidden",
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      TalentGraph
                    </span>
                    <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-[#B94F0B] dark:bg-orange-950 dark:text-orange-200">
                      CANDIDATE
                    </span>
                  </span>
                  <span className="mt-0.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Candidate Workspace
                  </span>
                </span>
              </>
            ) : isWorkspaceRail ? (
              <>
                <Logo size={collapsed ? 26 : 36} showText={false} />
                <span
                  className={cn(
                    "min-w-0",
                    !isOpen && "hidden lg:block",
                    collapsed && "lg:hidden",
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      TalentGraph
                    </span>
                    <span className="shrink-0 whitespace-nowrap rounded bg-orange-100 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-[#B94F0B] dark:bg-orange-950 dark:text-orange-200">
                      {roleBadge}
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-xs font-medium text-slate-600 dark:text-slate-300">
                    {isAdminPortal ? "Admin Workspace" : "Company hiring portal"}
                  </span>
                </span>
              </>
            ) : (
              <Logo size={32} />
            )}
          </Link>

          <button
            type="button"
            onClick={onToggleCollapse}
            className={cn(
              "hidden shrink-0 rounded-lg p-1 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-[#181B20] dark:hover:text-white lg:flex",
              alwaysVisible &&
                "rounded-full border border-slate-200 bg-white p-1.5 shadow-sm dark:border-[#1F2329] dark:bg-[#121417]",
              candidateRail && collapsed && "lg:p-1",
              collapsed && !isWorkspaceRail && !candidateRail && "lg:mx-auto",
            )}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <ChevronRight
                className={cn(
                  "size-4",
                  candidateRail && collapsed && "size-3.5",
                )}
              />
            ) : (
              <ChevronLeft className="size-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className={cn(
              "cursor-pointer rounded-lg p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-[#181B20] dark:hover:text-white lg:hidden",
              (candidateRail || isWorkspaceRail) && !isOpen && "hidden",
            )}
            aria-label="Close navigation menu"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Recruiter Workspace Status Pill */}
        {isRecruiterPortal && (
          <div
            aria-label={`${workspaceName} - ${workspaceVerificationStatus}`}
            title={`${workspaceName} - ${workspaceVerificationStatus}`}
            className={cn(
              "mx-2 my-3 rounded-lg border border-slate-200 bg-[#F8FAFC] p-2 dark:border-[#1F2329] dark:bg-[#121417]",
              !isOpen && "mx-auto w-9 px-1 lg:mx-2 lg:w-auto lg:px-3",
              collapsed && "lg:mx-auto lg:w-9 lg:px-1",
            )}
          >
            <div
              className={cn(
                "flex min-w-0 items-center gap-2 overflow-hidden",
                !isOpen && "justify-center lg:justify-start",
                collapsed && "lg:justify-center",
              )}
            >
              <span className="relative flex size-5 shrink-0 items-center justify-center">
                <Building2 className="size-4 text-slate-600 dark:text-zinc-300" />
                <span
                  className={cn(
                    "absolute -right-0.5 -top-0.5 size-2 rounded-full border border-white dark:border-[#0B0C0E]",
                    companyStatusVerified ? "bg-emerald-500" : "bg-amber-500",
                  )}
                />
              </span>
              <span
                className={cn(
                  "min-w-0 flex-1",
                  !isOpen && "hidden lg:block",
                  collapsed && "lg:hidden",
                )}
              >
                <span className="block truncate text-xs font-semibold text-[#090D16] dark:text-[#F5F5F5]">
                  {workspaceName}
                </span>
                <span
                  className={cn(
                    "block truncate text-[10px] font-semibold tracking-wide",
                    companyStatusVerified
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-amber-700 dark:text-amber-400",
                  )}
                >
                  {workspaceVerificationStatus}
                </span>
              </span>
              {companyStatusVerified && (
                <BadgeCheck
                  className={cn(
                    "size-4 shrink-0 text-emerald-600 dark:text-emerald-400",
                    !isOpen && "hidden lg:block",
                    collapsed && "lg:hidden",
                  )}
                />
              )}
            </div>
          </div>
        )}

        {/* Admin Governance Status Pill — mirrors Candidate & Recruiter rail card 1:1 */}
        {isAdminPortal && (
          <div
            aria-label="Governance audit shell active"
            title="Governance audit shell active"
            className={cn(
              "mx-2 my-3 rounded-lg border border-slate-200 bg-[#F8FAFC] p-2 dark:border-[#1F2329] dark:bg-[#121417]",
              !isOpen && "mx-auto w-9 px-1 lg:mx-2 lg:w-auto lg:px-3",
              collapsed && "lg:mx-auto lg:w-9 lg:px-1",
            )}
          >
            <div
              className={cn(
                "flex min-w-0 items-center gap-2 overflow-hidden",
                !isOpen && "justify-center lg:justify-start",
                collapsed && "lg:justify-center",
              )}
            >
              <span className="relative flex size-5 shrink-0 items-center justify-center">
                <ShieldCheck className="size-4 text-emerald-600 dark:text-emerald-400" />
                <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full border border-white bg-emerald-500 dark:border-[#0B0C0E]" />
              </span>
              <span
                className={cn(
                  "min-w-0 flex-1",
                  !isOpen && "hidden lg:block",
                  collapsed && "lg:hidden",
                )}
              >
                <span className="block truncate text-xs font-semibold text-[#090D16] dark:text-[#F5F5F5]">
                  Governance Shell
                </span>
                <span className="block truncate text-[10px] font-semibold tracking-wide text-emerald-700 dark:text-emerald-400">
                  Audit Logging Active
                </span>
              </span>
            </div>
          </div>
        )}

        {/* Candidate Quota Pill — jumps to Evidence Matrix & AST Prooflines */}
        {candidateRail && (
          <Link
            href="/candidate/skillgraph#evidence-matrix"
            onClick={() => {
              onClose?.();
              if (normalizedPathname === "/candidate/skillgraph") {
                document
                  .getElementById("evidence-matrix")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }
            }}
            aria-label={
              isCandidateQuotaError
                ? "AST sync quota unavailable — Open Evidence Matrix"
                : `AST sync quota: ${candidateQuotaUsed} of ${candidateQuotaTotal} used — Open Evidence Matrix`
            }
            title={
              isCandidateQuotaError
                ? "AST sync quota unavailable — Open Evidence Matrix"
                : `AST sync quota: ${candidateQuotaUsed} of ${candidateQuotaTotal} used — Open Evidence Matrix`
            }
            className={cn(
              "mx-2 my-3 block cursor-pointer rounded-lg border border-slate-200 bg-[#F8FAFC] p-2 transition-colors hover:border-orange-400/60 hover:bg-orange-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40 dark:border-[#1F2329] dark:bg-[#121417] dark:hover:border-orange-500/40 dark:hover:bg-[#181B20]",
              !isOpen && "mx-auto w-9 px-1 lg:mx-2 lg:w-auto lg:px-3",
              collapsed && "lg:mx-auto lg:w-9 lg:px-1",
            )}
          >
            <div
              className={cn(
                "flex min-w-0 items-center justify-between gap-2",
                !isOpen && "justify-center lg:justify-between",
                collapsed && "lg:justify-center",
              )}
            >
              <span
                className={cn(
                  "flex min-w-0 items-center gap-2",
                  !isOpen && "hidden lg:flex",
                  collapsed && "lg:hidden",
                )}
              >
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full bg-emerald-500"
                />
                <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                  AST v2.4 Grounded
                </span>
              </span>
              <span
                className={cn(
                  "shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:bg-[#0D0F12] dark:text-slate-200",
                  !isOpen && "hidden lg:inline-flex",
                  collapsed && "lg:hidden",
                )}
              >
                {isCandidateQuotaError
                  ? "—"
                  : `${candidateQuotaUsed}/${candidateQuotaTotal}`}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 shrink-0 rounded-full bg-emerald-500 lg:hidden",
                  isOpen && "hidden",
                )}
              />
              <span
                aria-hidden="true"
                className={cn(
                  "hidden size-2 shrink-0 rounded-full bg-emerald-500",
                  collapsed && "lg:block",
                )}
              />
            </div>
            <div
              aria-hidden="true"
              className={cn(
                "mt-2 h-1 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1F2329]",
                !isOpen && "hidden lg:block",
                collapsed && "lg:hidden",
              )}
            >
              <div
                className="h-full rounded-full bg-emerald-500 transition-[width]"
                style={{ width: `${candidateQuotaProgress}%` }}
              />
            </div>
          </Link>
        )}

        {/* Generic fallback status (non-rail portals) */}
        {!isWorkspaceRail && !candidateRail && (
          <div
            className={cn(
              "flex items-center border-b border-border/60 bg-secondary/40 py-2.5",
              collapsed ? "justify-center px-2 lg:px-0" : "justify-between px-5",
            )}
          >
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {roleTitle}
            </span>
            <Badge
              variant="outline"
              className={cn(
                "text-xs font-bold uppercase tracking-wider",
                roleBadgeClassName ||
                  "border-primary/30 bg-primary/10 text-primary",
                collapsed && "hidden",
              )}
            >
              {roleBadge}
            </Badge>
          </div>
        )}

        {/* Navigation Groups */}
        <nav
          aria-label="Dashboard navigation"
          className={cn(
            "flex-1 overflow-y-auto",
            candidateRail || isWorkspaceRail
              ? "space-y-1 overflow-x-hidden py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:space-y-1 lg:py-4"
              : "space-y-1 py-2 lg:space-y-6 lg:py-4",
            alwaysVisible
              ? cn(
                  isOpen ? "px-3.5" : "px-1 sm:px-2 lg:px-3.5",
                  collapsed && "lg:px-1",
                )
              : collapsed
                ? "px-2 lg:px-1"
                : "px-3.5",
          )}
        >
          {navGroups.map((group, groupIdx) => (
            <div
              key={groupIdx}
              className={cn(
                "space-y-1.5",
                (candidateRail || isWorkspaceRail) && "space-y-1",
              )}
            >
              {group.title && (
                <div
                  className={cn(
                    "px-2.5 text-xs font-bold uppercase tracking-widest text-muted-foreground/80",
                    (isWorkspaceRail || candidateRail) && "hidden",
                    collapsed && "lg:hidden",
                  )}
                >
                  {group.title}
                </div>
              )}
              <div
                className={cn(
                  "space-y-1",
                  alwaysVisible && "lg:space-y-1.5",
                  (candidateRail || isWorkspaceRail) && "space-y-1",
                )}
              >
                {group.items.map((item, itemIdx) => {
                  const candidateEvidenceRoute =
                    isRecruiterPortal &&
                    normalizedPathname.includes("/candidates/");
                  const recruiterPipelineRoute =
                    isRecruiterPortal &&
                    normalizedPathname.includes("/pipeline");
                  const isActive = recruiterPipelineRoute
                    ? item.label === "Hiring Pipeline"
                    : candidateEvidenceRoute
                      ? item.label === "Applicants & Rankings"
                      : item.isActive
                        ? item.isActive(normalizedPathname)
                        : normalizedPathname === item.href ||
                          normalizedPathname.startsWith(`${item.href}/`);
                  const Icon = item.icon;
                  const badge = item.badge;
                  const isLastNavItem =
                    groupIdx === navGroups.length - 1 &&
                    itemIdx === group.items.length - 1;
                  const hoverInfo = item.description
                    ? `${item.label} — ${item.description}`
                    : badge
                      ? `${item.label} — ${badge}`
                      : item.label;

                  return (
                    <Link
                      key={itemIdx}
                      href={item.href}
                      onClick={() => onClose?.()}
                      className={cn(
                        "group relative flex items-center rounded-xl font-semibold transition-all",
                        (candidateRail || isWorkspaceRail) &&
                          "rounded-lg text-[13px]",
                        !candidateRail && !isWorkspaceRail && "text-xs",
                        alwaysVisible
                          ? cn(
                              candidateRail || isWorkspaceRail
                                ? "mx-auto flex h-9 w-9 min-h-0 items-center justify-center gap-0 rounded-lg px-0 py-0 lg:mx-0 lg:h-11 lg:w-full lg:justify-start lg:gap-2.5 lg:px-3 lg:py-2"
                                : "mx-0 min-h-11 w-full justify-start gap-2.5 px-3 py-2",
                              collapsed &&
                                "lg:mx-auto lg:h-10 lg:w-10 lg:min-h-0 lg:justify-center lg:gap-0 lg:px-0 lg:py-0",
                              (candidateRail || isWorkspaceRail) &&
                                isOpen &&
                                "h-auto w-full min-h-11 justify-start gap-2.5 px-3 py-2",
                            )
                          : collapsed
                            ? "min-h-11 justify-center px-0 lg:justify-center"
                            : "min-h-11 justify-between px-3",
                        isActive
                          ? candidateRail
                            ? "bg-[#F97316] text-zinc-950 dark:text-white shadow-xs font-semibold"
                            : "bg-[#F97316] text-[#18181B] shadow-xs font-semibold"
                          : candidateRail || isWorkspaceRail
                            ? "text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-[#181B20] dark:hover:text-white"
                            : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                      )}
                      title={
                        collapsed || alwaysVisible
                          ? hoverInfo
                          : item.description
                      }
                      aria-label={item.label}
                      aria-current={isActive ? "page" : undefined}
                    >
                      <div
                        className={cn(
                          "flex min-w-0 flex-1 items-center",
                          alwaysVisible
                            ? candidateRail || isWorkspaceRail
                              ? isOpen
                                ? "justify-start gap-2.5"
                                : "justify-center gap-0 lg:justify-start lg:gap-2.5"
                              : "justify-start gap-2.5"
                            : collapsed
                              ? "justify-center"
                              : "gap-2.5",
                          collapsed && "lg:flex-none lg:justify-center",
                        )}
                      >
                        <Icon
                          className={cn(
                            "size-4 shrink-0 transition-colors",
                            isActive
                              ? candidateRail
                                ? "text-zinc-950 dark:text-white"
                                : "text-[#18181B]"
                              : candidateRail || isWorkspaceRail
                                ? "text-slate-600 group-hover:text-slate-950 dark:text-slate-300 dark:group-hover:text-white"
                                : "text-muted-foreground group-hover:text-foreground",
                          )}
                        />
                        {(!collapsed || alwaysVisible) && (
                          <span
                            className={cn(
                              "min-w-0 truncate",
                              alwaysVisible &&
                                (candidateRail || isWorkspaceRail) &&
                                cn(
                                  isOpen ? "inline" : "hidden lg:inline",
                                  collapsed && "lg:hidden",
                                ),
                            )}
                          >
                            {item.label}
                          </span>
                        )}
                      </div>
                      {!collapsed && badge !== undefined && (
                        <span
                          className={cn(
                            "hidden shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 font-mono text-xs font-semibold lg:inline-flex",
                            isOpen && "inline-flex",
                            isActive
                              ? "bg-black/15 text-[#18181B]"
                              : "bg-slate-100 text-slate-700 dark:bg-[#181B20] dark:text-slate-300",
                          )}
                        >
                          {badge}
                        </span>
                      )}
                      {alwaysVisible &&
                        !isOpen &&
                        (item.indicator ||
                          (!candidateRail &&
                            ((typeof badge === "number" && badge > 0) ||
                              (typeof badge === "string" &&
                                badge.length > 0 &&
                                badge !== "0")))) && (
                          <span
                            aria-hidden="true"
                            className={cn(
                              "absolute right-1 top-1 size-1.5 rounded-full bg-[#F97316] lg:hidden",
                              isActive && "bg-[#18181B]",
                            )}
                          />
                        )}
                      {candidateRail &&
                        item.description &&
                        (!collapsed || isOpen) && (
                          <span
                            aria-hidden="true"
                            className={cn(
                              "pointer-events-none absolute left-2 right-2 z-30 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 dark:border-[#2A2F38] dark:bg-[#181B20] dark:text-slate-200",
                              isLastNavItem ? "bottom-full mb-1" : "top-full mt-1",
                            )}
                          >
                            {item.description}
                          </span>
                        )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Sidebar Footer */}
        <div
          className={cn(
            "border-t border-border/80 bg-secondary/20 lg:p-3.5",
            (isWorkspaceRail || candidateRail) &&
              "border-slate-200 bg-white dark:border-[#1F2329] dark:bg-[#0D0F12]",
            alwaysVisible
              ? cn(
                  "flex flex-col items-center gap-2 p-1 sm:p-2 lg:items-stretch lg:p-3.5",
                  isOpen && "items-stretch p-3.5",
                )
              : cn("space-y-3 p-2.5", collapsed && "lg:flex lg:justify-center"),
          )}
        >
          {!isWorkspaceRail &&
            !candidateRail &&
            (!collapsed || alwaysVisible) &&
            (footerNote || footerSecurityText) && (
              <div
                className={cn(
                  "px-1 text-xs leading-relaxed text-muted-foreground",
                  collapsed && "lg:hidden",
                )}
              >
                {footerNote && (
                  <p className="font-semibold text-foreground">{footerNote}</p>
                )}
                {footerSecurityText && (
                  <p className="mt-0.5 opacity-80">{footerSecurityText}</p>
                )}
              </div>
            )}

          {alwaysVisible ? (
            <div
              className={cn(
                "flex flex-col items-center justify-center gap-2",
                isOpen && "flex-row items-center justify-start",
                !collapsed && "lg:w-full lg:flex-row lg:items-center lg:justify-start lg:gap-2",
                collapsed && !isOpen && "lg:flex-col lg:justify-center",
              )}
            >
              <div
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#090D16] dark:border-[#1F2329] dark:bg-[#121417] dark:text-white",
                  collapsed && "lg:mx-auto",
                )}
                role="img"
                aria-label={
                  candidateRail
                    ? user?.name || "Candidate Account"
                    : isAdminPortal
                      ? adminName
                      : recruiterName
                }
                title={
                  candidateRail
                    ? user?.name || "Candidate Account"
                    : isAdminPortal
                      ? adminName
                      : recruiterName
                }
              >
                {candidateRail
                  ? user?.name
                    ? userInitials
                    : "CA"
                  : isAdminPortal
                    ? adminInitials
                    : recruiterInitials}
              </div>
              <div
                className={cn(
                  "min-w-0 flex-1 text-left",
                  !isOpen && "hidden lg:block",
                  isOpen && "block",
                  collapsed && "lg:hidden",
                )}
              >
                <p className="min-w-0 truncate text-[13px] font-semibold text-[#090D16] dark:text-white">
                  {candidateRail
                    ? user?.name || "Candidate Account"
                    : isAdminPortal
                      ? adminName
                      : recruiterName}
                </p>
                <p className="min-w-0 truncate text-xs text-slate-600 dark:text-zinc-400">
                  {candidateRail
                    ? role || "Role Unassigned"
                    : isAdminPortal
                      ? role || "Administrator"
                      : role || "Role Unassigned"}
                </p>
              </div>
              <div
                className={cn(
                  "flex shrink-0 items-center gap-1",
                  !isOpen && "flex-col lg:flex-row",
                  collapsed && !isOpen && "lg:flex-col",
                )}
              >
                <Button
                  aria-label={`Switch to ${nextTheme} mode`}
                  aria-pressed={resolvedTheme === "light"}
                  variant="ghost"
                  size="icon"
                  onClick={toggleTheme}
                  className="size-9 shrink-0 text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-zinc-400 dark:hover:bg-[#181B20] dark:hover:text-white"
                  title={`Switch to ${nextTheme} mode`}
                >
                  {resolvedTheme === "dark" ? (
                    <Sun className="size-4" />
                  ) : (
                    <Moon className="size-4" />
                  )}
                </Button>
                <Button
                  aria-label="Sign out"
                  variant="ghost"
                  size="icon"
                  onClick={() => logout()}
                  disabled={logoutPending}
                  className="size-9 shrink-0 text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-zinc-400 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                  title="Sign out"
                >
                  <LogOut className="size-4" />
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => logout()}
              disabled={logoutPending}
              className={cn(
                "w-full justify-center gap-2 text-xs text-muted-foreground hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive",
                collapsed && "lg:w-9 lg:px-0",
              )}
            >
              <LogOut className="size-3.5" />
              <span className={cn(collapsed && "lg:sr-only")}>Sign Out</span>
            </Button>
          )}
        </div>
      </aside>
    </>
  );
}
