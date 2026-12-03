"use client";

import {
  Activity,
  BriefcaseBusiness,
  Building2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  LayoutDashboard,
  LogOut,
  ShieldAlert,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import Logo from "@/asset/svg/Logo";
import { useAuth } from "@/providers/authProvider";

const navigationItems = [
  { label: "Operational Queue", href: "/admin", icon: LayoutDashboard },
  { label: "Company Verification", href: "/admin/company-verification", icon: Building2 },
  { label: "User Directory", href: "/admin/user-directory", icon: Users },
  { label: "Jobs Moderation", href: "/admin/jobs-moderation", icon: BriefcaseBusiness },
  { label: "Integrity Cases", href: "/admin/integrity-cases", icon: ShieldAlert },
  { label: "Worker Telemetry", href: "/admin/worker-telemetry", icon: Activity },
  { label: "BDT Subscriptions", href: "/admin/bdt-subscriptions", icon: CreditCard },
];

export function AdminSidebar() {
  const pathname = usePathname() ?? "/admin";
  const [isCollapsed, setIsCollapsed] = useState(false);
  const { user, logout, logoutPending } = useAuth();
  const adminName = user?.name || "System Admin";
  const initials =
    adminName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "SA";

  return (
    <aside
      aria-label="Admin sidebar"
      className={`sticky top-[var(--landing-navbar-height)] flex h-[calc(100dvh_-_var(--landing-navbar-height))] shrink-0 self-start flex-col border-r border-zinc-200 bg-white text-zinc-950 transition-[width] duration-200 dark:border-[#1F242D] dark:bg-[#0B0C0E] dark:text-white lg:top-16 lg:h-[calc(100vh-4rem)] ${
        isCollapsed ? "w-16" : "w-64"
      }`}
    >
      <div
        className={`relative flex h-16 shrink-0 items-center border-b border-zinc-200 px-3 dark:border-[#1F242D] ${
          isCollapsed ? "justify-center" : "justify-start gap-3"
        }`}
      >
        <Link
          aria-label="TalentGraph home"
          className="flex min-w-0 items-center gap-3"
          href="/"
          title={isCollapsed ? "TalentGraph" : undefined}
        >
          <Logo size={32} showText={false} />
          {!isCollapsed && (
            <span className="hidden min-w-0 items-center gap-2 md:flex">
              <span className="truncate text-sm font-bold tracking-tight">
                TalentGraph
              </span>
              <span className="rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 text-xs font-bold tracking-wider text-zinc-900 dark:border-[#34343B] dark:bg-[#202024] dark:text-zinc-200">
                ADMIN
              </span>
            </span>
          )}
        </Link>
        <button
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="absolute right-0 top-1.5 z-10 flex size-7 translate-x-1/2 items-center justify-center rounded-full border border-zinc-300 bg-white text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-[#34343B] dark:bg-[#121417] dark:text-zinc-300 dark:hover:bg-[#1B1E23] dark:hover:text-white"
          onClick={() => setIsCollapsed((collapsed) => !collapsed)}
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          type="button"
        >
          {isCollapsed ? (
            <ChevronRight aria-hidden="true" className="size-4" />
          ) : (
            <ChevronLeft aria-hidden="true" className="size-4" />
          )}
        </button>
      </div>

      <nav
        aria-label="Admin navigation"
        className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 py-4"
      >
        {navigationItems.map(({ label, href, icon: Icon }) => {
          const isActive =
            href === "/admin" ? pathname === href : pathname.startsWith(href);

          return (
            <Link
              aria-current={isActive ? "page" : undefined}
              className={`flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-orange-500 text-white shadow-sm dark:bg-[#D4621A]"
                  : "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-[#17191D] dark:hover:text-white"
              } ${isCollapsed ? "justify-center px-0" : ""}`}
              href={href}
              key={href}
              title={isCollapsed ? label : undefined}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              {!isCollapsed && (
                <span className="hidden min-w-0 truncate md:block">{label}</span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto shrink-0 border-t border-zinc-200 p-3 dark:border-[#1F242D]">
        <div
          className={`mb-3 flex min-w-0 items-center gap-2.5 ${
            isCollapsed ? "justify-center" : ""
          }`}
          title={isCollapsed ? `${adminName} · Administrator` : undefined}
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-zinc-300 bg-zinc-100 text-sm font-semibold text-zinc-950 dark:border-[#34343B] dark:bg-[#202024] dark:text-white">
            {initials}
          </span>
          {!isCollapsed && (
            <span className="hidden min-w-0 md:block">
              <span className="block truncate text-sm font-semibold">
                {adminName}
              </span>
              <span className="block truncate text-xs text-zinc-600 dark:text-zinc-400">
                Administrator
              </span>
            </span>
          )}
        </div>
        <button
          aria-label="Sign out"
          className={`flex min-h-9 w-full items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-2 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-75 dark:border-[#34343B] dark:bg-[#121417] dark:text-zinc-200 dark:hover:bg-[#1B1E23] ${
            isCollapsed ? "" : "md:px-3"
          }`}
          disabled={!user || logoutPending}
          onClick={() => logout()}
          title={isCollapsed ? "Sign out" : undefined}
          type="button"
        >
          <LogOut aria-hidden="true" className="size-4 shrink-0" />
          {!isCollapsed && (
            <span className="hidden md:inline">Sign Out</span>
          )}
        </button>
      </div>
    </aside>
  );
}
