import type { ReactNode } from "react";
import { Footer } from "@/components/layouts/public";

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="frontend-type-scale flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <main className="min-w-0 flex-1">{children}</main>
      <Footer />
    </div>
  );
}
