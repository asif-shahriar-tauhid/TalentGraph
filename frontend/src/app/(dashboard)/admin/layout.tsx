"use client";

import {
  Activity,
  Briefcase,
  Building2,
  CreditCard,
  LayoutDashboard,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layouts/dashboard";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <DashboardShell
      userRole="SYSTEM_ADMIN"
      roleTitle="Admin Workspace"
      roleBadge="ADMIN"
      roleBadgeClassName="border-orange-500/30 bg-orange-500/10 text-[#B94F0B] dark:text-[#FB923C]"
      alwaysVisibleSidebar
      allowDevelopmentPreview={process.env.NODE_ENV === "development"}
      footerNote="Governance shell"
      footerSecurityText="All governance actions are audited."
      navGroups={[
        {
          title: "Governance queues",
          items: [
            {
              label: "Operational Queue",
              href: "/admin",
              icon: LayoutDashboard,
              isActive: (path) => path === "/admin",
            },
            {
              label: "Company Verification",
              href: "/admin/company-verification",
              icon: Building2,
              isActive: (path) => path.startsWith("/admin/company-verification"),
            },
            {
              label: "User Directory",
              href: "/admin/user-directory",
              icon: Users,
              isActive: (path) => path.startsWith("/admin/user-directory"),
            },
            {
              label: "Jobs Moderation",
              href: "/admin/jobs-moderation",
              icon: Briefcase,
              isActive: (path) => path.startsWith("/admin/jobs-moderation"),
            },
            {
              label: "Integrity Cases",
              href: "/admin/integrity-cases",
              icon: ShieldAlert,
              isActive: (path) => path.startsWith("/admin/integrity-cases"),
            },
          ],
        },
        {
          title: "Operations & billing",
          items: [
            {
              label: "Worker Telemetry",
              href: "/admin/worker-telemetry",
              icon: Activity,
              isActive: (path) => path.startsWith("/admin/worker-telemetry"),
            },
            {
              label: "BDT Subscriptions",
              href: "/admin/bdt-subscriptions",
              icon: CreditCard,
              isActive: (path) => path.startsWith("/admin/bdt-subscriptions"),
            },
            {
              label: "Platform Settings",
              href: "/admin/settings",
              icon: Settings,
              isActive: (path) => path.startsWith("/admin/settings"),
            },
          ],
        },
      ]}
    >
      {children}
    </DashboardShell>
  );
}
