"use client";

import {
  BadgeCheck,
  Building2,
  ChevronLeft,
  ChevronRight,
  LogOut,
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
  isOpen,
  isCollapsed = false,
  onClose,
  onToggleCollapse,
  footerNote,
  footerSecurityText,
}: DashboardSidebarProps) {
  const pathname = usePathname() ?? "/";
  const normalizedPathname = pathname.replace(/\/+$/, "") || "/";
  const { user, role, logout, logoutPending } = useAuth();
  const {
    data: candidateSyncStatusRes,
    isError: isCandidateQuotaError,
  } = useGithubSyncStatus(candidateRail && Boolean(user));
  const collapsed = isCollapsed;
  const isRecruiterPortal =
    !candidateRail &&
    (alwaysVisible ||
      role?.toLowerCase() === "recruiter" ||
      roleTitle.toLowerCase() === "recruiter");
  const userInitials =
    user?.name
      ?.split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "SR";
  const recruiterInitials = user?.name ? userInitials : "RC";
  const recruiterName = user?.name || "Recruiter Account";
  const recruiterTitle = user ? role || roleTitle : "Hiring Workspace";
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
      {/* Mobile backdrop */}
      {isOpen && !isRecruiterPortal && (
        <div
          className="fixed inset-x-0 bottom-0 top-[var(--landing-navbar-height)] z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        id="dashboard-sidebar"
        aria-label={candidateRail ? "Candidate Workspace sidebar" : undefined}
        className={cn(
          "z-50 flex h-dvh shrink-0 flex-col border-r border-border/80 bg-card transition-[transform,width] duration-300 lg:h-screen",
          isRecruiterPortal &&
            "border-[#E2E8F0] bg-white text-[#090D16] dark:border-[#1F242D] dark:bg-[#0B0C0E] dark:text-[#F5F5F5]",
          candidateRail
            ? cn(
                isOpen
                  ? "fixed bottom-0 left-0 top-[var(--landing-navbar-height)] h-[calc(100dvh_-_var(--landing-navbar-height))] w-64 overflow-x-hidden shadow-2xl lg:sticky lg:bottom-auto lg:top-[var(--landing-navbar-height)] lg:h-[calc(100dvh_-_var(--landing-navbar-height))] lg:w-64 lg:shadow-none"
                  : "sticky top-[var(--landing-navbar-height)] h-[calc(100dvh_-_var(--landing-navbar-height))] w-12 shrink-0 overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:w-16 lg:h-[calc(100dvh_-_var(--landing-navbar-height))] lg:w-64",
                collapsed && "lg:w-16",
                "border-slate-200 bg-white text-slate-900 dark:border-[#1F2329] dark:bg-[#0D0F12] dark:text-white",
              )
            : alwaysVisible
              ? cn(
                  isRecruiterPortal
                    ? "sticky top-[var(--landing-navbar-height)] h-[calc(100dvh_-_var(--landing-navbar-height))] w-12 shrink-0 overflow-x-hidden sm:w-16 lg:h-[calc(100dvh_-_var(--landing-navbar-height))] lg:w-64"
                    : "fixed inset-y-0 left-0 w-64 overflow-x-hidden",
                  !isRecruiterPortal &&
                    (isOpen ? "translate-x-0" : "-translate-x-full"),
                  !isRecruiterPortal &&
                    "lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
                  collapsed && "lg:w-16",
                )
              : cn(
                  "fixed top-0 bottom-0 left-0 w-64 lg:static lg:translate-x-0",
                  isOpen ? "translate-x-0" : "-translate-x-full",
                  collapsed ? "lg:w-16" : "lg:w-64",
                ),
        )}
      >
        {/* Brand & Workspace Title */}
        <div
          className={cn(
            "flex min-h-16 items-center border-b border-border/80",
            candidateRail &&
              "h-16 min-h-16 justify-center border-slate-200 px-1 lg:h-20 lg:min-h-20 lg:justify-between lg:px-4 dark:border-[#1F2329]",
            isRecruiterPortal &&
              "relative h-20 min-h-20 justify-center border-[#E2E8F0] px-2 dark:border-[#1F242D] lg:h-24 lg:min-h-24 lg:justify-between lg:px-4",
            candidateRail
              ? "justify-center px-1 lg:justify-between lg:px-4"
              : isRecruiterPortal
                ? "justify-center px-2 lg:justify-between lg:px-4"
                : collapsed && !alwaysVisible
                  ? "justify-center px-2"
                  : "justify-between px-5",
          )}
        >
          <Link
            href="/"
            aria-label="TalentGraph home"
            className={cn(
              "flex items-center gap-2",
              candidateRail && "justify-center",
              isRecruiterPortal &&
                (collapsed ? "hidden" : "hidden lg:flex"),
              collapsed && !alwaysVisible && "hidden",
              collapsed &&
                alwaysVisible &&
                !isRecruiterPortal &&
                !candidateRail &&
                "lg:hidden",
            )}
            title={candidateRail ? "TalentGraph" : undefined}
          >
            {candidateRail ? (
              <>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#F97316] text-sm font-black text-zinc-950 dark:text-white">
                  TG
                </span>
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
            ) : isRecruiterPortal ? (
              <span className="flex flex-col items-start gap-1.5">
                <Logo size={28} />
                <span className="flex min-w-0 items-center gap-2">
                  <Badge
                    variant="outline"
                    className="w-fit shrink-0 whitespace-nowrap border-orange-500/30 bg-orange-500/10 px-2 py-0.5 text-sm font-bold tracking-wider text-[#F97316]"
                  >
                    RECRUITER
                  </Badge>
                </span>
                <span className="pl-10 text-xs font-medium text-slate-600 dark:text-zinc-400">
                  Company hiring portal
                </span>
              </span>
            ) : (
              <Logo size={32} />
            )}
          </Link>
          {isRecruiterPortal && (
            <Link
              href="/"
              aria-label="TalentGraph home"
              title="TalentGraph — Recruiter workspace"
              className={cn(
                "flex",
                collapsed ? "lg:flex" : "lg:hidden",
              )}
            >
              <Logo size={28} showText={false} />
            </Link>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            className={cn(
              "hidden rounded-lg p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground lg:flex",
              alwaysVisible &&
                !isRecruiterPortal &&
                "absolute right-0 top-[4.5rem] z-10 translate-x-1/2 rounded-full border border-border bg-card p-1.5 shadow-sm",
              alwaysVisible &&
                !isRecruiterPortal &&
                !collapsed &&
                "right-2 top-4 translate-x-0",
              candidateRail && collapsed && "top-12",
              isRecruiterPortal &&
                collapsed &&
                "absolute right-1 top-1 z-10 rounded-full border border-[#E2E8F0] bg-white dark:border-[#1F242D] dark:bg-[#121417]",
              collapsed && "lg:mx-auto",
            )}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <ChevronRight className="size-4" />
            ) : (
              <ChevronLeft className="size-4" />
            )}
          </button>
          {!isRecruiterPortal && (
            <button
              type="button"
              onClick={onClose}
              className={cn(
                "cursor-pointer rounded-lg p-1 text-muted-foreground hover:bg-secondary lg:hidden",
                candidateRail && !isOpen && "hidden",
              )}
              aria-label="Close navigation menu"
            >
              <X className="size-4" />
            </button>
          )}
        </div>

        {isRecruiterPortal && (
          <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] p-2 dark:border-[#1F242D] dark:bg-[#121417] lg:px-3">
            <div
              aria-label={`${workspaceName} - ${workspaceVerificationStatus}`}
              title={`${workspaceName} - ${workspaceVerificationStatus}`}
              className={cn(
                "flex min-h-11 items-center gap-2 overflow-hidden rounded-lg border border-[#E2E8F0] bg-white py-2 dark:border-[#1F242D] dark:bg-[#0B0C0E]",
                collapsed
                  ? "justify-center px-1.5"
                  : "justify-center px-1.5 lg:justify-start lg:px-2.5",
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
                  collapsed ? "hidden" : "hidden lg:block",
                )}
              >
                <span className="block truncate text-[13px] font-semibold text-[#090D16] dark:text-[#F5F5F5]">
                  {workspaceName}
                </span>
                <span
                  className={cn(
                    "block text-[10px] font-semibold tracking-wider",
                    companyStatusVerified
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-amber-700 dark:text-amber-400",
                  )}
                >
                  {workspaceVerificationStatus}
                </span>
              </span>
              {companyStatusVerified && !collapsed && (
                <BadgeCheck className="hidden size-4 shrink-0 text-emerald-600 dark:text-emerald-400 lg:block" />
              )}
            </div>
          </div>
        )}

        {alwaysVisible && !isRecruiterPortal && !candidateRail && (
          <div className="border-b border-border/60 bg-secondary/20 px-1 py-2">
            <div className="flex justify-center">
              <span
                className={cn(
                  "max-w-full break-words rounded border border-orange-500/20 bg-orange-500/10 px-1 py-0.5 text-center font-bold uppercase leading-tight tracking-wide [overflow-wrap:anywhere] lg:leading-normal lg:tracking-wider",
                  candidateRail
                    ? "text-[#B94F0B] dark:text-[#E47735]"
                    : "text-orange-700 dark:text-orange-400",
                  isRecruiterPortal
                    ? "text-[13px]"
                    : candidateRail
                      ? "mx-auto flex h-7 w-9 items-center justify-center overflow-hidden whitespace-nowrap p-0 text-[10px] font-semibold lg:h-auto lg:w-auto lg:px-1 lg:py-0.5 lg:text-[9px]"
                      : "text-[8px] lg:whitespace-nowrap lg:text-[9px]",
                )}
                aria-label={roleBadge}
                title={roleBadge}
                role={candidateRail ? "img" : undefined}
              >
                {candidateRail ? (
                  <>
                    <span className="lg:hidden">CA</span>
                    <span className="hidden lg:inline">{roleBadge}</span>
                  </>
                ) : (
                  roleBadge
                )}
              </span>
            </div>
          </div>
        )}

        {candidateRail && (
          <div
            aria-label={
              isCandidateQuotaError
                ? "AST sync quota unavailable"
                : `AST sync quota: ${candidateQuotaUsed} of ${candidateQuotaTotal} used`
            }
            title={
              isCandidateQuotaError
                ? "AST sync quota unavailable"
                : `AST sync quota: ${candidateQuotaUsed} of ${candidateQuotaTotal} used`
            }
            className={cn(
              "mx-2 my-3 rounded-lg border border-slate-200 bg-[#F8FAFC] p-2 dark:border-[#1F2329] dark:bg-[#121417]",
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
          </div>
        )}

        {/* Workspace status */}
        {isRecruiterPortal || candidateRail ? null : companyStatus ? (
          <div
            className={cn(
              "border-b border-border/60 bg-secondary/40 p-2 lg:px-2",
              collapsed && "lg:px-0",
            )}
          >
            <div
              className={cn(
                "relative flex min-h-9 min-w-0 items-center gap-2 rounded-lg border border-border/70 bg-card px-2",
                alwaysVisible &&
                  "flex-row flex-wrap justify-start gap-2 px-2 py-2 text-left lg:flex-row lg:flex-wrap lg:justify-start lg:gap-2 lg:px-2 lg:text-left",
                collapsed && !alwaysVisible && "lg:justify-center lg:px-1",
              )}
              title={`${companyStatus} — ${companyStatusVerified ? "Verified" : "Pending verification"}`}
              aria-label={`${companyStatus} — ${companyStatusVerified ? "Verified" : "Pending verification"}`}
            >
              {alwaysVisible && (
                <span className="flex shrink-0 flex-col items-center gap-1 py-1">
                  <span className="relative flex size-5 items-center justify-center">
                    <Building2 className="size-4 text-muted-foreground" />
                    <span
                      className={cn(
                        "absolute -right-0.5 -top-0.5 size-2 rounded-full border border-card",
                        companyStatusVerified ? "bg-emerald-500" : "bg-amber-500",
                      )}
                    />
                  </span>
                  <span
                    className={cn(
                      "shrink-0 text-center font-semibold uppercase tracking-wider text-zinc-800 dark:text-zinc-200",
                      isRecruiterPortal
                        ? "text-[13px]"
                        : "whitespace-nowrap text-[8px]",
                    )}
                  >
                    WORKSPACE
                  </span>
                </span>
              )}
              <span
                aria-hidden="true"
                className={cn(
                  "relative flex size-2 shrink-0",
                  alwaysVisible && "hidden lg:flex",
                  collapsed && "lg:hidden",
                )}
              >
                <span
                  className={cn(
                    "absolute inline-flex size-full rounded-full opacity-40",
                    companyStatusVerified ? "bg-emerald-500" : "bg-amber-500",
                  )}
                />
                <span
                  className={cn(
                    "relative inline-flex size-2 rounded-full",
                    companyStatusVerified ? "bg-emerald-500" : "bg-amber-500",
                  )}
                />
              </span>
              <span
                className={cn(
                  "min-w-0 font-medium text-foreground",
                  isRecruiterPortal ? "text-[13px]" : "text-[11px]",
                  alwaysVisible &&
                    cn(
                      "block min-w-0 text-left lg:text-left",
                      isRecruiterPortal && companyStatus === "Unassigned"
                        ? "lg:whitespace-nowrap"
                        : isRecruiterPortal
                          ? "lg:break-words"
                          : "lg:truncate",
                    ),
                  !alwaysVisible && "truncate",
                  collapsed && !alwaysVisible && "lg:hidden",
                )}
              >
                {companyStatus}
              </span>
              <span
                className={cn(
                  "ml-auto font-medium",
                  isRecruiterPortal ? "text-[13px]" : "text-[10px]",
                  companyStatusVerified
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-amber-700 dark:text-amber-400",
                  alwaysVisible && "ml-auto block lg:text-left",
                  collapsed && !alwaysVisible && "lg:hidden",
                )}
              >
                {companyStatusVerified ? "Verified" : "Pending"}
              </span>
            </div>
          </div>
        ) : (
          <div
            className={cn(
              "flex items-center border-b border-border/60 bg-secondary/40 py-2.5",
              collapsed ? "justify-center px-2 lg:px-0" : "justify-between px-5",
              candidateRail &&
                (isOpen ? "flex" : collapsed ? "hidden" : "hidden lg:flex"),
            )}
          >
            <span
              className={cn(
                "font-bold uppercase tracking-wider text-muted-foreground",
                isRecruiterPortal ? "text-[13px]" : "text-[11px]",
              )}
            >
              {roleTitle}
            </span>
            <Badge
              variant="outline"
              className={cn(
                "font-bold uppercase tracking-wider",
                isRecruiterPortal ? "text-[13px]" : "text-[10px]",
                roleBadgeClassName ||
                  "border-primary/30 bg-primary/10 text-primary",
                alwaysVisible && "hidden lg:inline-flex",
                candidateRail && "hidden",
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
            isRecruiterPortal
              ? "space-y-2 py-2 lg:space-y-2 lg:py-3"
              : "space-y-1 py-2 lg:space-y-6 lg:py-4",
            alwaysVisible
              ? isRecruiterPortal
                ? collapsed
                  ? "px-2 lg:px-2"
                  : "px-2 lg:px-3.5"
                : candidateRail
                  ? "px-1 sm:px-2 lg:px-3.5"
                  : "px-3.5 lg:px-3.5"
              : collapsed
                ? "px-2 lg:px-1"
                : "px-3.5",
            candidateRail && collapsed && "lg:px-1",
            candidateRail &&
              "space-y-1 overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:space-y-1",
          )}
        >
          {navGroups.map((group, groupIdx) => (
            <div
              key={groupIdx}
              className={cn("space-y-1.5", candidateRail && "space-y-1")}
            >
              {group.title && (
                <div
                  className={cn(
                    "px-2.5 font-bold uppercase tracking-widest text-muted-foreground/80",
                    isRecruiterPortal ? "text-[13px]" : "text-[10px]",
                    isRecruiterPortal && "hidden",
                    candidateRail && "hidden",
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
                  candidateRail && "space-y-1",
                )}
              >
                {group.items.map((item, itemIdx) => {
                  const candidateEvidenceRoute =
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
                  const candidateBadgeLabels = [
                    "SkillGraph",
                    "Explore Jobs",
                    "My Applications",
                    "Assessment Center",
                    "Notifications",
                    "Subscription",
                  ];
                  const badge = candidateRail
                    ? (item.badge ??
                      (candidateBadgeLabels.includes(item.label)
                        ? "—"
                        : undefined))
                    : isRecruiterPortal
                      ? item.label === "Applicants & Rankings"
                        ? "24"
                        : item.label === "Hiring Pipeline"
                          ? "1 Offer"
                          : undefined
                      : item.badge;

                  return (
                    <Link
                      key={itemIdx}
                      href={item.href}
                      onClick={() => onClose?.()}
                      className={cn(
                        "group relative flex items-center rounded-xl font-semibold transition-all",
                        candidateRail && "rounded-lg text-[13px]",
                        isRecruiterPortal
                          ? "min-w-0 whitespace-nowrap text-[13px] font-medium"
                          : "text-xs",
                        alwaysVisible
                          ? cn(
                              isRecruiterPortal
                                ? "mx-auto h-8 w-8 min-h-0 justify-center gap-0 whitespace-nowrap px-0 py-0 sm:h-10 sm:w-10 lg:mx-0 lg:h-auto lg:min-h-11 lg:w-full lg:justify-start lg:gap-2.5 lg:px-3 lg:py-2"
                                : candidateRail
                                  ? "mx-auto flex h-9 w-9 min-h-0 items-center justify-center gap-0 rounded-lg px-0 py-0 lg:mx-0 lg:h-11 lg:w-full lg:justify-start lg:gap-2.5 lg:px-3 lg:py-2"
                                  : "mx-0 min-h-11 w-full justify-start gap-2.5 px-3 py-2",
                              collapsed &&
                                "lg:mx-auto lg:h-10 lg:w-10 lg:min-h-0 lg:justify-center lg:gap-0 lg:px-0 lg:py-0",
                              !collapsed &&
                                !isRecruiterPortal &&
                                !candidateRail &&
                                "lg:mx-0 lg:h-11 lg:w-auto lg:justify-start lg:gap-2.5 lg:px-3 lg:py-2",
                              candidateRail &&
                                isOpen &&
                                "h-auto w-full min-h-11 justify-start gap-2.5 px-3 py-2",
                            )
                          : collapsed
                            ? "min-h-11 justify-center px-0 lg:justify-center"
                            : "min-h-11 justify-between px-3",
                        isActive
                          ? candidateRail
                            ? "bg-[#F97316] text-zinc-950 dark:text-white shadow-xs font-semibold"
                            : "bg-[#F97316] text-zinc-950 dark:text-white shadow-xs font-bold"
                          : isRecruiterPortal
                            ? "text-[#090D16] hover:bg-[#F8FAFC] dark:text-zinc-300 dark:hover:bg-[#121417]"
                            : candidateRail
                              ? "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#181B20]"
                              : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                      )}
                      title={
                        collapsed || alwaysVisible
                          ? badge
                            ? `${item.label} — ${badge}`
                            : item.label
                          : undefined
                      }
                      aria-label={item.label}
                      aria-current={isActive ? "page" : undefined}
                    >
                      <div
                        className={cn(
                          "flex min-w-0 items-center",
                          alwaysVisible
                            ? candidateRail
                              ? isOpen
                                ? "justify-start gap-2.5"
                                : "justify-center gap-0 lg:justify-start lg:gap-2.5"
                              : isRecruiterPortal
                              ? "justify-center gap-0 lg:justify-start lg:gap-2.5"
                              : "justify-start gap-2.5"
                            : collapsed
                              ? "justify-center"
                              : "gap-2.5",
                        )}
                      >
                        <Icon
                          className={cn(
                            "shrink-0 transition-colors",
                            isRecruiterPortal ? "size-5" : "size-4",
                            isActive
                              ? "text-zinc-950 dark:text-white"
                              : candidateRail
                                ? "text-slate-600 group-hover:text-slate-900 dark:text-slate-300 dark:group-hover:text-white"
                                : "text-muted-foreground group-hover:text-foreground",
                          )}
                        />
                        {(!collapsed || alwaysVisible) && (
                          <span
                            className={cn(
                              "min-w-0",
                              alwaysVisible
                                ? cn(
                                    candidateRail
                                      ? isOpen
                                        ? "inline"
                                        : "hidden lg:inline"
                                      : isRecruiterPortal
                                        ? "hidden lg:inline"
                                        : "inline",
                                    isRecruiterPortal
                                      ? "whitespace-nowrap"
                                      : "lg:truncate",
                                    collapsed && "lg:hidden",
                                  )
                                : "truncate",
                            )}
                          >
                            {item.label}
                          </span>
                        )}
                      </div>
                      {!collapsed && badge !== undefined && (
                        <span
                          className={cn(
                            "hidden rounded-full px-1.5 py-0.5 font-bold lg:inline-flex",
                            candidateRail &&
                              "rounded-md bg-slate-100 text-xs text-slate-700 dark:bg-[#181B20] dark:text-slate-300",
                            candidateRail && isOpen && "inline-flex",
                            isRecruiterPortal
                              ? isActive
                                ? "shrink-0 whitespace-nowrap bg-white/15 text-[11px] text-zinc-950 dark:text-white"
                                : "shrink-0 whitespace-nowrap bg-primary/10 text-[11px] text-primary"
                              : candidateRail
                                ? "shrink-0 whitespace-nowrap"
                                : "bg-primary/10 text-[10px] text-primary",
                          )}
                        >
                          {badge}
                        </span>
                      )}
                      {alwaysVisible &&
                        (item.indicator ||
                          (!candidateRail &&
                            ((typeof badge === "number" && badge > 0) ||
                              (typeof badge === "string" &&
                                badge.length > 0)))) && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute right-1 top-1 size-1.5 rounded-full bg-[#F97316]",
                            isActive &&
                              "bg-white",
                            "lg:hidden",
                          )}
                        />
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
            isRecruiterPortal &&
              "border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#1F242D] dark:bg-[#121417]",
            candidateRail &&
              "border-slate-200 bg-white dark:border-[#1F2329] dark:bg-[#0D0F12]",
            alwaysVisible
              ? "flex flex-col items-stretch gap-2 p-1 lg:p-3.5"
              : cn("space-y-3 p-2.5", collapsed && "lg:flex lg:justify-center"),
            candidateRail &&
              "items-center p-1 sm:p-2 lg:items-center lg:p-3.5",
          )}
        >
          {!isRecruiterPortal &&
            (!collapsed || alwaysVisible) &&
            (footerNote || footerSecurityText) && (
              <div
                className={cn(
                  "px-1 leading-relaxed text-muted-foreground",
                  "text-[10px]",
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
          {alwaysVisible && isRecruiterPortal && (
            <div
              className={cn(
                "flex w-full flex-col items-center justify-center gap-2 lg:flex-row lg:justify-start",
                collapsed && "lg:flex-col lg:justify-center",
              )}
            >
              <Link
                href="/recruiter/settings"
                aria-label="Open recruiter settings"
                className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-white text-sm font-semibold text-[#090D16] dark:border-[#1F242D] dark:bg-[#0B0C0E] dark:text-white"
                title={recruiterName}
              >
                {recruiterInitials}
              </Link>
              <div
                className={cn(
                  "hidden min-w-0 flex-1 lg:block",
                  collapsed && "lg:hidden",
                )}
              >
                <p className="truncate text-sm font-semibold text-[#090D16] dark:text-[#F5F5F5]">
                  {recruiterName}
                </p>
                <p className="truncate text-xs text-slate-600 dark:text-zinc-400">
                  {recruiterTitle}
                </p>
              </div>
              {!collapsed && (
                <Button
                  aria-label="Sign out"
                  variant="ghost"
                  size="icon"
                  onClick={() => logout()}
                  disabled={logoutPending}
                  className="size-9 shrink-0 text-slate-600 hover:bg-[#E2E8F0] hover:text-[#090D16] dark:text-zinc-400 dark:hover:bg-[#1F242D] dark:hover:text-white"
                  title="Sign out"
                >
                  <LogOut className="size-4" />
                </Button>
              )}
            </div>
          )}
          {alwaysVisible && !isRecruiterPortal && (
            <div
              className={cn(
                "flex flex-col items-center justify-center gap-2",
                !collapsed &&
                  !candidateRail &&
                  "lg:flex-row lg:justify-start",
                candidateRail &&
                  !collapsed &&
                  "lg:flex-row lg:justify-start",
                candidateRail &&
                  isOpen &&
                  "items-stretch lg:flex-row lg:items-center",
                collapsed && !candidateRail && "lg:hidden",
                candidateRail &&
                  collapsed &&
                  !isOpen &&
                  "lg:flex-col lg:justify-center",
              )}
            >
              <div
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-full border font-semibold",
                  candidateRail
                    ? "mx-auto w-9 rounded-lg border-slate-200 bg-[#F8FAFC] text-[#090D16] dark:border-[#1F2329] dark:bg-[#121417] dark:text-white lg:mx-0"
                    : "border-[#3A3A40] bg-zinc-100 dark:bg-[#27272B] text-zinc-950 dark:text-white",
                  isRecruiterPortal ? "text-sm" : "text-xs",
                  candidateRail && collapsed && "lg:mx-auto",
                )}
                role={candidateRail ? "img" : undefined}
                aria-label={
                  candidateRail
                    ? user?.name || "Candidate Account"
                    : user?.name || "Recruiter profile"
                }
                title={
                  candidateRail
                    ? user?.name || "Candidate Account"
                    : user?.name || "Recruiter profile"
                }
              >
                {candidateRail
                  ? user?.name
                    ? userInitials
                    : "CA"
                  : userInitials}
              </div>
              <div
                className={cn(
                  "min-w-0 flex-1",
                  collapsed && !alwaysVisible && "hidden",
                  alwaysVisible &&
                    "max-w-full text-left lg:text-left",
                  candidateRail && !isOpen && "hidden lg:block",
                  candidateRail && isOpen && "block",
                  candidateRail && collapsed && "lg:hidden",
                )}
              >
                <p
                  className={cn(
                    "font-semibold text-foreground",
                    isRecruiterPortal
                      ? "text-[15px]"
                      : candidateRail
                        ? "text-[13px]"
                        : "text-[11px]",
                    alwaysVisible
                      ? cn(
                          "break-words text-left [overflow-wrap:anywhere] lg:text-left",
                          isRecruiterPortal ? "lg:break-words" : "lg:truncate",
                        )
                      : "truncate",
                  )}
                >
                  {candidateRail
                    ? user?.name || "Candidate Account"
                    : user?.name || "Recruiter"}
                </p>
                <p
                  className={cn(
                    "text-muted-foreground",
                    isRecruiterPortal
                      ? "text-[13px]"
                      : candidateRail
                        ? "text-xs"
                        : "text-[10px]",
                    alwaysVisible
                      ? cn(
                          "break-words text-left [overflow-wrap:anywhere] lg:text-left",
                          isRecruiterPortal ? "lg:break-words" : "lg:truncate",
                        )
                      : "truncate",
                  )}
                >
                  {candidateRail ? role || "Role Unassigned" : role || roleTitle}
                </p>
              </div>
              <Button
                aria-label="Sign out"
                variant="ghost"
                size="icon"
                onClick={() => logout()}
                disabled={logoutPending}
                className="size-9 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                title="Sign out"
              >
                <LogOut className="size-4" />
              </Button>
            </div>
          )}
          {!alwaysVisible && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => logout()}
              disabled={logoutPending}
              className={cn(
                "w-full justify-center gap-2 text-muted-foreground hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive",
                isRecruiterPortal ? "text-[15px]" : "text-xs",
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
