import type { ReactNode } from "react";
import { AdminSidebar } from "@/components/layouts/dashboard/AdminSidebar";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="admin-dashboard flex min-h-screen min-w-0 overflow-x-clip bg-zinc-50 text-zinc-950 dark:bg-[#0D0D0F] dark:text-white">
      <AdminSidebar />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
