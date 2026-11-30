"use client";

import {
  ArrowRight,
  ChevronDown,
  LogOut,
  Menu,
  Moon,
  Sun,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserAvatar } from "@/components/common/UserAvatar";
import { getRoleDashboardUrl } from "@/lib/authUtils";
import { useAuth } from "@/providers/authProvider";
import { useTheme } from "@/providers/themeProvider";

const leftLinks = [
  { label: "Industries", href: "/#roles", dropdown: true },
  { label: "Resources", href: "/#evidence", dropdown: true },
  { label: "Pricing", href: "/pricing", dropdown: false },
  { label: "Methodology", href: "/#evidence", dropdown: false },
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
    <header className="sticky top-0 z-50 w-full border-b border-slate-200 bg-white/95 text-sm text-slate-900 backdrop-blur transition-colors duration-200 dark:border-white/10 dark:bg-[#08090A]/95 dark:text-white">
      <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-center gap-y-2 px-4 py-2 sm:px-6 lg:grid-cols-[1fr_auto_1fr] lg:gap-6 lg:px-8">
        <nav
          aria-label="Primary navigation"
          className="order-2 flex min-w-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 lg:order-1 lg:justify-start lg:gap-x-5"
        >
          {isDashboard && showMobileMenu && (
            <button
              aria-label="Toggle navigation menu"
              className="flex size-9 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white/70 text-slate-700 transition-colors hover:text-slate-950 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:text-white lg:hidden"
              onClick={onToggleSidebar}
              type="button"
            >
              <Menu aria-hidden="true" className="size-4" />
            </button>
          )}
          {leftLinks.map(({ label, href, dropdown }) => (
            <Link
              className="inline-flex min-w-0 items-center gap-1 break-words py-1 text-sm font-medium text-slate-700 transition-colors hover:text-slate-950 dark:text-zinc-200 dark:hover:text-white"
              href={href}
              key={label}
            >
              {label}
              {dropdown && (
                <ChevronDown aria-hidden="true" className="size-3.5 shrink-0" />
              )}
            </Link>
          ))}
        </nav>

        <Link
          aria-label="TalentGraph home"
          className="order-1 justify-self-center text-lg font-bold tracking-tight text-slate-950 dark:text-white lg:order-2"
          href="/"
        >
          TalentGraph
        </Link>

        <div className="order-3 flex min-w-0 flex-wrap items-center justify-center gap-2 lg:justify-end">
          <Link
            className="rounded-lg px-2 py-1.5 font-medium text-slate-700 transition-colors hover:text-slate-950 dark:text-zinc-200 dark:hover:text-white"
            href="/#about"
          >
            About
          </Link>
          {isDashboard && isAuthenticated ? (
            <>
              <Link
                aria-label={`Open ${user?.name || "user"} workspace`}
                className="flex items-center gap-2 rounded-full border border-slate-300 bg-white/70 py-1 pl-1.5 pr-3 text-sm font-medium text-slate-700 transition-colors hover:text-slate-950 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:text-white"
                href={dashboardUrl}
              >
                <UserAvatar
                  name={user?.name}
                  imageUrl={user?.imageUrl}
                  size="sm"
                />
                <span className="hidden max-w-28 truncate sm:inline">
                  {user?.name || "Workspace"}
                </span>
              </Link>
              <button
                aria-label="Sign out"
                className="flex size-9 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white/70 text-slate-700 transition-colors hover:text-slate-950 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:text-white"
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
              className="rounded-lg px-2 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:text-slate-950 dark:text-zinc-200 dark:hover:text-white"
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
            className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1.5 rounded-full bg-[#F97316] px-4 py-2 font-semibold text-white transition-colors hover:bg-[#FB923C]"
            href={
              isDashboard
                ? isRecruiter
                  ? "/recruiter/jobs/new"
                  : dashboardUrl
                : "/register"
            }
          >
            {isDashboard
              ? isRecruiter
                ? "New job"
                : "Workspace"
              : "Get Started"}
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
        </div>
      </div>
    </header>
  );
}
