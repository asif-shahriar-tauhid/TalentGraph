"use client";

import { usePathname } from "next/navigation";
import { LandingNavbar } from "@/components/LandingNavbar";

export function RouteNavbar() {
  const pathname = usePathname();
  const isCandidateRoute = pathname?.startsWith("/candidate") ?? false;
  const isDashboardRoute =
    pathname?.startsWith("/recruiter") ||
    isCandidateRoute ||
    pathname?.startsWith("/admin");
  const showMobileMenu =
    isCandidateRoute ||
    pathname?.startsWith("/recruiter") ||
    false;

  return (
    <LandingNavbar
      variant={
        isCandidateRoute
          ? "candidate"
          : isDashboardRoute
            ? "dashboard"
            : "public"
      }
      showMobileMenu={showMobileMenu}
      onToggleSidebar={() =>
        window.dispatchEvent(new Event("talentgraph:toggle-dashboard-sidebar"))
      }
    />
  );
}
