"use client";

import { ArrowRight, LogOut, Menu, Moon, Sun, X } from "lucide-react";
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
  const [mobileNavOpenedForPath, setMobileNavOpenedForPath] = useState<
    string | null
  >(null);
  const headerRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuOpen = openedForPath !== null && openedForPath === pathname;
  const mobileNavOpen =
    mobileNavOpenedForPath !== null && mobileNavOpenedForPath === pathname;

  useEffect(() => {
    if (!menuOpen && !mobileNavOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuOpen && menuRef.current && !menuRef.current.contains(target)) {
        setOpenedForPath(null);
      }
      if (
        mobileNavOpen &&
        headerRef.current &&
        !headerRef.current.contains(target)
      ) {
        setMobileNavOpenedForPath(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenedForPath(null);
        setMobileNavOpenedForPath(null);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen, mobileNavOpen]);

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
    <header
      ref={headerRef}
      className="sticky top-0 left-0 right-0 z-50 w-full overflow-visible border-b border-zinc-200 bg-white/95 text-zinc-900 backdrop-blur transition-colors duration-200 dark:border-white/10 dark:bg-[#08090A]/95 dark:text-white"
    >
      <div className="mx-auto flex min-h-14 w-full max-w-[1440px] min-w-0 items-center justify-between gap-2 px-2.5 sm:gap-3 sm:px-6 lg:gap-4 lg:px-8 xl:grid xl:grid-cols-[1fr_auto_1fr] xl:gap-6">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            aria-label="TalentGraph home"
            className="shrink-0"
            href="/"
          >
            <Logo
              className="gap-1.5 [&_span]:text-[15px] sm:gap-2.5 sm:[&_span]:text-lg"
              size={24}
            />
          </Link>
        </div>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center justify-center gap-3 whitespace-nowrap text-[13px] font-medium lg:flex xl:gap-5 xl:text-sm"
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

        <div className="flex min-w-0 shrink-0 items-center justify-end gap-1.5 sm:gap-2">
          <button
            aria-label={`Switch to ${nextTheme} mode`}
            aria-pressed={resolvedTheme === "light"}
            className="flex size-8 shrink-0 items-center justify-center rounded-full border border-zinc-300 bg-zinc-100 text-zinc-800 transition-colors hover:bg-zinc-200 hover:text-zinc-950 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-white sm:size-9"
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
                  aria-label={
                    user?.name ? `${user.name} account menu` : "Account menu"
                  }
                  title={user?.name || "Account"}
                  className="flex size-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-zinc-300 bg-white p-0.5 transition-colors hover:border-zinc-400 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4621A] dark:border-white/15 dark:bg-white/5 dark:hover:border-white/30 dark:hover:bg-white/10 sm:size-9"
                  onClick={() => {
                    setMobileNavOpenedForPath(null);
                    setOpenedForPath((prev) =>
                      prev === pathname ? null : (pathname ?? ""),
                    );
                  }}
                  type="button"
                >
                  <UserAvatar
                    className="size-full border-0 text-[11px]"
                    imageUrl={user?.imageUrl}
                    name={user?.name}
                    size="fill"
                    sizes="36px"
                  />
                </button>
                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-[60] mt-2 w-60 rounded-xl border border-zinc-200 bg-white p-1.5 text-sm shadow-2xl ring-1 ring-black/5 dark:border-white/10 dark:bg-[#141518] dark:ring-white/5 sm:w-64"
                  >
                    <div className="mb-1 border-b border-zinc-100 px-3 py-2.5 dark:border-white/[0.08]">
                      <p className="break-words text-sm font-semibold leading-snug text-zinc-900 dark:text-white">
                        {user?.name || "Account"}
                      </p>
                      {user?.email && (
                        <p className="mt-0.5 break-all text-xs text-zinc-600 dark:text-zinc-400">
                          {user.email}
                        </p>
                      )}
                      {role && (
                        <span className="mt-1.5 inline-flex rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-700 dark:border-white/10 dark:bg-white/[0.05] dark:text-zinc-300">
                          {role.replaceAll("_", " ")}
                        </span>
                      )}
                    </div>
                    <Link
                      className="block rounded-lg px-3 py-2 font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/10"
                      href={profileHref}
                      onClick={() => setOpenedForPath(null)}
                      role="menuitem"
                    >
                      Profile &amp; settings
                    </Link>
                    <Link
                      className="block rounded-lg px-3 py-2 font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/10"
                      href={dashboardUrl}
                      onClick={() => setOpenedForPath(null)}
                      role="menuitem"
                    >
                      Open workspace
                    </Link>
                    <button
                      className="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-lg border-t border-zinc-100 px-3 py-2 pt-2.5 text-left font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50 dark:border-white/[0.06] dark:text-red-300 dark:hover:bg-red-500/10"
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
                className="inline-flex min-h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full bg-[#F97316] px-2.5 py-1.5 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#FB923C] sm:min-h-9 sm:gap-1.5 sm:px-3.5 sm:py-2 sm:text-sm xl:px-4"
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
                className="inline-flex min-h-8 shrink-0 items-center whitespace-nowrap rounded-full px-2 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-white sm:min-h-9 sm:px-2.5 sm:py-2 sm:text-sm"
                href="/login"
              >
                Sign in
              </Link>
              <Link
                className="inline-flex min-h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full bg-[#F97316] px-2.5 py-1.5 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#FB923C] sm:min-h-9 sm:gap-1.5 sm:px-3.5 sm:py-2 sm:text-sm xl:px-4"
                href={primaryHref}
              >
                <span className="hidden sm:inline">{primaryLabel}</span>
                <span className="sm:hidden">Start</span>
                <ArrowRight aria-hidden="true" className="size-3.5 shrink-0 sm:size-4" />
              </Link>
            </>
          )}
          <button
            aria-controls="mobile-primary-navigation"
            aria-expanded={mobileNavOpen}
            aria-label={
              mobileNavOpen ? "Close navigation menu" : "Open navigation menu"
            }
            className="flex size-8 shrink-0 items-center justify-center rounded-full border border-zinc-300 bg-zinc-100 text-zinc-800 transition-colors hover:bg-zinc-200 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4621A] dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-white sm:size-9 lg:hidden"
            onClick={() => {
              setOpenedForPath(null);
              setMobileNavOpenedForPath((prev) =>
                prev === pathname ? null : (pathname ?? ""),
              );
            }}
            type="button"
          >
            {mobileNavOpen ? (
              <X aria-hidden="true" className="size-4" />
            ) : (
              <Menu aria-hidden="true" className="size-4" />
            )}
          </button>
        </div>
      </div>

      <div
        id="mobile-primary-navigation"
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out lg:hidden ${
          mobileNavOpen
            ? "grid-rows-[1fr] opacity-100"
            : "pointer-events-none invisible grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="overflow-hidden">
          <nav
            aria-label="Mobile navigation"
            className="border-t border-zinc-200 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#0B0C0E] sm:px-6"
          >
            <ul className="flex flex-col gap-1">
              {navigationLinks.map(({ label, href }) => {
                const isActive = href !== "/" && pathname === href;
                return (
                  <li key={label}>
                    <Link
                      className={`flex min-h-10 items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                        isActive
                          ? "bg-[#FFF1E8] text-[#B94F0B] dark:bg-white/[0.08] dark:text-[#E47735]"
                          : "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-200 dark:hover:bg-white/[0.06] dark:hover:text-white"
                      }`}
                      href={href}
                      onClick={() => setMobileNavOpenedForPath(null)}
                    >
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </div>
    </header>
  );
}
