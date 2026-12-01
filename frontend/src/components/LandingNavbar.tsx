"use client";

import {
  ArrowRight,
  ChevronDown,
  LogOut,
  Menu,
  Moon,
  Sun,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { UserAvatar } from "@/components/common/UserAvatar";
import { getRoleDashboardUrl } from "@/lib/authUtils";
import { useAuth } from "@/providers/authProvider";
import { useTheme } from "@/providers/themeProvider";

const leftLinks = [
  { label: "Industries", href: "/#roles", dropdown: true },
  { label: "Resources", href: "/#evidence", dropdown: true },
  { label: "Pricing", href: "/pricing", dropdown: false },
  { label: "Methodology", href: "/#evidence", dropdown: false },
  { label: "About", href: "/#about", dropdown: false },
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
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
  const isDashboard = variant === "dashboard";
  const isRecruiter = pathname?.startsWith("/recruiter") ?? false;

  const toggleMobileMenu = () => {
    if (isDashboard) {
      onToggleSidebar?.();
      return;
    }
    setIsMobileMenuOpen((open) => !open);
  };

  const closeMobileMenu = () => setIsMobileMenuOpen(false);

  return (
    <header
      className={`sticky top-0 z-50 w-full border-b border-slate-200 bg-white/95 text-sm text-slate-900 backdrop-blur transition-colors duration-200 dark:border-white/10 dark:bg-[#08090A]/95 dark:text-white ${
        isDashboard && isRecruiter ? "hidden sm:block" : ""
      }`}
    >
      <div className="relative mx-auto flex min-h-14 w-full max-w-[1440px] min-w-0 items-center justify-between gap-2 px-4 py-2 sm:px-6 lg:gap-6 lg:px-8">
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          {!isDashboard || showMobileMenu ? (
            <button
              aria-expanded={isDashboard ? undefined : isMobileMenuOpen}
              aria-label={
                isDashboard
                  ? "Open dashboard navigation"
                  : isMobileMenuOpen
                    ? "Close navigation menu"
                    : "Open navigation menu"
              }
              className="flex size-10 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white/70 text-slate-700 transition-colors hover:text-slate-950 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:text-white lg:hidden"
              onClick={toggleMobileMenu}
              type="button"
            >
              {isMobileMenuOpen && !isDashboard ? (
                <X aria-hidden="true" className="size-5" />
              ) : (
                <Menu aria-hidden="true" className="size-5" />
              )}
            </button>
          ) : null}
          <Link
            aria-label="TalentGraph home"
            className="shrink-0 text-base font-bold tracking-tight text-slate-950 dark:text-white sm:text-lg"
            href="/"
            onClick={closeMobileMenu}
          >
            TalentGraph
          </Link>
        </div>

        <nav
          aria-label="Primary navigation"
          className="hidden min-w-0 flex-1 items-center justify-center gap-x-4 xl:gap-x-5 lg:flex"
        >
          {leftLinks.map(({ label, href, dropdown }) => (
            <Link
              className="inline-flex min-w-0 items-center gap-1 py-2 text-sm font-medium text-slate-700 transition-colors hover:text-slate-950 dark:text-zinc-200 dark:hover:text-white"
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

        <div className="flex min-w-0 shrink-0 items-center justify-end gap-1.5 sm:gap-2">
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
              className="hidden rounded-lg px-2 py-1.5 font-medium text-slate-700 transition-colors hover:text-slate-950 dark:text-zinc-200 dark:hover:text-white lg:inline-flex"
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
                : "Get started"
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
            <span className="hidden sm:inline">
              {isDashboard
                ? isRecruiter
                  ? "New job"
                  : "Workspace"
                : "Get Started"}
            </span>
            <span className="sm:hidden">
              {isDashboard ? (isRecruiter ? "New" : "Go") : "Start"}
            </span>
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
        </div>

        {!isDashboard && isMobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="absolute inset-x-0 top-full z-50 grid gap-1 border-b border-slate-200 bg-white p-3 shadow-xl dark:border-white/10 dark:bg-[#08090A] lg:hidden"
            id="mobile-navigation"
          >
            {leftLinks.map(({ label, href }) => (
              <Link
                className="flex min-h-11 items-center rounded-lg px-3 font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-white"
                href={href}
                key={label}
                onClick={closeMobileMenu}
              >
                {label}
              </Link>
            ))}
            <Link
              className="flex min-h-11 items-center rounded-lg px-3 font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-white"
              href={
                isAuthenticated
                  ? dashboardUrl
                  : pathname === "/login"
                    ? "/register"
                    : "/login"
              }
              onClick={closeMobileMenu}
            >
              {isAuthenticated ? "Dashboard" : "Sign in"}
            </Link>
          </nav>
        )}
      </div>
    </header>
  );
}
