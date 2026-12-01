"use client";

import { ArrowRight, LogOut, Menu, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserAvatar } from "@/components/common/UserAvatar";
import { getRoleDashboardUrl } from "@/lib/authUtils";
import { useAuth } from "@/providers/authProvider";
import { useTheme } from "@/providers/themeProvider";

const leftLinks = [
  { label: "Industries", href: "/#roles" },
  { label: "Resources", href: "/#evidence" },
  { label: "Pricing", href: "/pricing" },
  { label: "Methodology", href: "/#evidence" },
  { label: "About", href: "/#about" },
];

interface LandingNavbarProps {
  variant?: "public" | "dashboard";
  onToggleSidebar?: () => void;
  showMobileMenu?: boolean;
}

export function LandingNavbar({
  variant = "public",
  onToggleSidebar,
  showMobileMenu = false,
}: LandingNavbarProps) {
  const { isAuthenticated, role, user, logout, logoutPending } = useAuth();
  const dashboardUrl = getRoleDashboardUrl(role);
  const { resolvedTheme, toggleTheme } = useTheme();
  const pathname = usePathname();
  const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
  const isDashboard = variant === "dashboard";
  const isRecruiter = pathname?.startsWith("/recruiter") ?? false;

  return (
    <header
      className="sticky top-0 z-50 w-full border-b border-slate-200 bg-white/95 text-sm text-slate-900 backdrop-blur transition-colors duration-200 dark:border-white/10 dark:bg-[#08090A]/95 dark:text-white"
    >
      <div className="mx-auto grid w-full max-w-[1440px] min-w-0 grid-cols-[1fr_auto] items-center gap-x-2 px-3 py-2 sm:px-6 lg:min-h-14 lg:grid-cols-[1fr_auto_1fr] lg:gap-6 lg:px-8">
        <div className="col-start-1 row-start-1 flex min-w-0 shrink-0 items-center">
          {isDashboard && !isRecruiter && showMobileMenu ? (
            <button
              aria-label="Open dashboard navigation"
              className="mr-2 flex size-10 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white/70 text-slate-700 transition-colors hover:text-slate-950 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:text-white lg:hidden"
              onClick={onToggleSidebar}
              type="button"
            >
              <Menu aria-hidden="true" className="size-5" />
            </button>
          ) : null}
          <Link
            aria-label="TalentGraph home"
            className="shrink-0 text-base font-bold tracking-tight text-slate-950 dark:text-white sm:text-lg"
            href="/"
          >
            TalentGraph
          </Link>
        </div>

        <nav
          aria-label="Primary navigation"
          className="col-span-2 row-start-2 -mx-3 flex min-w-0 items-center gap-3 overflow-x-auto whitespace-nowrap border-t border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-white/[0.08] sm:gap-5 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:mx-0 lg:justify-center lg:gap-x-4 lg:overflow-visible lg:border-0 lg:px-0 lg:py-0 lg:text-sm xl:gap-x-5"
        >
          {leftLinks.map(({ label, href }) => (
            <Link
              className="inline-flex shrink-0 items-center py-1 text-slate-700 transition-colors hover:text-slate-950 dark:text-zinc-200 dark:hover:text-white lg:py-2"
              href={href}
              key={label}
            >
              {label}
            </Link>
          ))}
        </nav>

        <div className="col-start-2 row-start-1 flex min-w-0 shrink-0 items-center justify-end gap-1.5 sm:gap-2 lg:col-start-3">
          {isDashboard && isAuthenticated ? (
            <>
              <Link
                aria-label={`Open ${user?.name || "user"} workspace`}
                className="hidden items-center gap-2 rounded-full border border-slate-300 bg-white/70 py-1 pl-1.5 pr-3 text-sm font-medium text-slate-700 transition-colors hover:text-slate-950 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:text-white lg:flex"
                href={dashboardUrl}
              >
                <UserAvatar
                  name={user?.name}
                  imageUrl={user?.imageUrl}
                  size="sm"
                />
                <span className="max-w-28 truncate">
                  {user?.name || "Workspace"}
                </span>
              </Link>
              <button
                aria-label="Sign out"
                className="hidden size-9 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white/70 text-slate-700 transition-colors hover:text-slate-950 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:text-white lg:flex"
                disabled={logoutPending}
                onClick={() => logout()}
                title="Sign out"
                type="button"
              >
                <LogOut aria-hidden="true" className="size-4" />
              </button>
            </>
          ) : (
            <Link
              className="inline-flex shrink-0 rounded-lg px-1.5 py-1.5 font-medium text-slate-700 transition-colors hover:text-slate-950 dark:text-zinc-200 dark:hover:text-white sm:px-2"
              href={
                isAuthenticated
                  ? dashboardUrl
                  : pathname === "/login"
                    ? "/register"
                    : "/login"
              }
            >
              {isAuthenticated ? "Dashboard" : "Sign in"}
            </Link>
          )}
          <button
            aria-label={`Switch to ${nextTheme} mode`}
            aria-pressed={resolvedTheme === "light"}
            className="flex size-9 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-slate-800 transition-colors hover:text-slate-950 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:text-white"
            onClick={toggleTheme}
            title={`Switch to ${nextTheme} mode`}
            type="button"
          >
            {resolvedTheme === "dark" ? (
              <Sun aria-hidden="true" className="size-4" />
            ) : (
              <Moon aria-hidden="true" className="size-4" />
            )}
          </button>
          <Link
            aria-label={
              isDashboard
                ? isRecruiter
                  ? "Create a new job"
                  : "Open workspace"
                : "Create a new job"
            }
            className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#F97316] px-3 py-2 font-semibold text-white transition-colors hover:bg-[#FB923C] sm:px-4"
            href={
              isDashboard
                ? isRecruiter
                  ? "/recruiter/jobs/new"
                  : dashboardUrl
                : "/register"
            }
          >
            <span>
              {isDashboard && !isRecruiter ? "Workspace" : "New job"}
            </span>
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
        </div>
      </div>
    </header>
  );
}
