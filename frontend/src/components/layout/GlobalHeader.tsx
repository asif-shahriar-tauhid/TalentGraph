"use client";

import { ArrowRight, LogOut, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Logo from "@/asset/svg/Logo";
import { NotificationBellPopover } from "@/components/common/NotificationBellPopover";
import { UserAvatar } from "@/components/common/UserAvatar";
import { getRoleDashboardUrl } from "@/lib/authUtils";
import { useAuth } from "@/providers/authProvider";
import { useTheme } from "@/providers/themeProvider";

const navigationLinks = [
  { label: "Industries", href: "/#roles" },
  { label: "Resources", href: "/#evidence" },
  { label: "Pricing", href: "/pricing" },
  { label: "Methodology", href: "/#evidence" },
  { label: "About", href: "/#about" },
];

export function GlobalHeader() {
  const pathname = usePathname();
  const isDashboardRoute =
    pathname === "/recruiter" ||
    pathname?.startsWith("/recruiter/") ||
    pathname === "/admin" ||
    pathname?.startsWith("/admin/") ||
    pathname === "/candidate" ||
    pathname?.startsWith("/candidate/");

  if (isDashboardRoute) {
    return null;
  }

  return <GlobalHeaderContent pathname={pathname} />;
}

function GlobalHeaderContent({ pathname }: { pathname: string | null }) {
  const { isAuthenticated, role, user, logout, logoutPending } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [openedForPath, setOpenedForPath] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuOpen = openedForPath !== null && openedForPath === pathname;

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpenedForPath(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenedForPath(null);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const dashboardUrl = getRoleDashboardUrl(role);
  const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
  const primaryHref = isAuthenticated ? dashboardUrl : "/register";
  const primaryLabel = isAuthenticated ? "Workspace" : "Get started";
  const profileHref =
    role === "RECRUITER" || role === "SUB_RECRUITER"
      ? "/recruiter/settings"
      : role === "ADMIN" || role === "SYSTEM_ADMIN"
        ? "/admin/settings"
        : "/candidate/profile";

  return (
    <header className="sticky top-0 left-0 right-0 z-50 w-full border-b border-zinc-200 bg-white/95 text-zinc-900 backdrop-blur transition-colors duration-200 dark:border-white/10 dark:bg-[#08090A]/95 dark:text-white">
      <div className="mx-auto flex min-h-14 w-full max-w-[1440px] min-w-0 items-center justify-between gap-3 px-3 sm:px-6 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:gap-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            aria-label="TalentGraph home"
            className="shrink-0"
            href="/"
          >
            <Logo size={26} />
          </Link>
        </div>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center justify-center gap-4 whitespace-nowrap text-sm font-medium lg:flex xl:gap-5"
        >
          {navigationLinks.map(({ label, href }) => (
            <Link
              className="py-2 text-zinc-700 transition-colors hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-white"
              href={href}
              key={label}
            >
              {label}
            </Link>
          ))}
        </nav>

        <div className="flex min-w-0 items-center justify-end gap-1.5 sm:gap-2">
          <button
            aria-label={`Switch to ${nextTheme} mode`}
            aria-pressed={resolvedTheme === "light"}
            className="flex size-9 shrink-0 items-center justify-center rounded-full border border-zinc-300 bg-zinc-100 text-zinc-800 transition-colors hover:bg-zinc-200 hover:text-zinc-950 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-white"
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

          {isAuthenticated ? (
            <>
              <NotificationBellPopover enabled={isAuthenticated} role={role} />
              <div className="relative" ref={menuRef}>
                <button
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-zinc-300 bg-white py-1 pl-1 pr-3 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
                  onClick={() =>
                    setOpenedForPath((prev) =>
                      prev === pathname ? null : (pathname ?? ""),
                    )
                  }
                  type="button"
                >
                  <UserAvatar
                    name={user?.name}
                    imageUrl={user?.imageUrl}
                    size="sm"
                  />
                  <span className="hidden max-w-28 truncate sm:inline">
                    {user?.name || "Profile"}
                  </span>
                </button>
                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-50 mt-2 w-52 rounded-xl border border-zinc-200 bg-white p-1.5 text-sm shadow-xl dark:border-white/10 dark:bg-[#141518]"
                  >
                    <Link
                      className="block rounded-lg px-3 py-2 text-zinc-800 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/10"
                      href={profileHref}
                      onClick={() => setOpenedForPath(null)}
                      role="menuitem"
                    >
                      Profile &amp; settings
                    </Link>
                    <Link
                      className="block rounded-lg px-3 py-2 text-zinc-800 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/10"
                      href={dashboardUrl}
                      onClick={() => setOpenedForPath(null)}
                      role="menuitem"
                    >
                      Open workspace
                    </Link>
                    <button
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-500/10"
                      disabled={logoutPending}
                      onClick={() => {
                        setOpenedForPath(null);
                        logout();
                      }}
                      role="menuitem"
                      type="button"
                    >
                      <LogOut aria-hidden="true" className="size-4" />
                      Sign out
                    </button>
                  </div>
                )}
              </div>
              <Link
                className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#F97316] px-2 py-2 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#FB923C] sm:px-4 sm:text-sm"
                href={primaryHref}
              >
                <span className="hidden sm:inline">{primaryLabel}</span>
                <span className="sm:hidden">Open</span>
                <ArrowRight aria-hidden="true" className="size-3.5 shrink-0 sm:size-4" />
              </Link>
            </>
          ) : (
            <>
              <Link
                className="inline-flex min-h-9 shrink-0 items-center rounded-full px-2 py-2 text-sm font-medium text-zinc-700 transition-colors hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-white"
                href="/login"
              >
                Sign in
              </Link>
              <Link
                className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#F97316] px-3 py-2 text-sm font-semibold text-[#18181B] transition-colors hover:bg-[#FB923C] sm:px-4"
                href={primaryHref}
              >
                <span className="hidden sm:inline">{primaryLabel}</span>
                <span className="sm:hidden">Start</span>
                <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
            </>
          )}
        </div>
      </div>

      <nav
        aria-label="Primary navigation"
        className="flex min-w-0 items-center gap-5 overflow-x-auto border-t border-zinc-200 px-4 py-2 text-xs font-medium dark:border-white/[0.08] lg:hidden sm:px-6"
      >
        {navigationLinks.map(({ label, href }) => (
          <Link
            className="shrink-0 text-zinc-700 transition-colors hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-white"
            href={href}
            key={label}
          >
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
