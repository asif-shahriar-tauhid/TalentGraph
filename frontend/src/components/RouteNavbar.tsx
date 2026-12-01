"use client";

import { usePathname } from "next/navigation";
import { LandingNavbar } from "@/components/LandingNavbar";

export function RouteNavbar() {
  const pathname = usePathname();
  const isDashboardRoute =
    pathname?.startsWith("/recruiter") ||
    pathname?.startsWith("/candidate") ||
    pathname?.startsWith("/admin");
  const showMobileMenu =
    pathname?.startsWith("/candidate") ||
    pathname?.startsWith("/recruiter") ||
    false;

  return (
    <LandingNavbar
      variant={isDashboardRoute ? "dashboard" : "public"}
      showMobileMenu={showMobileMenu}
      onToggleSidebar={() =>
        window.dispatchEvent(new Event("talentgraph:toggle-dashboard-sidebar"))
      }
    />
  );
}
