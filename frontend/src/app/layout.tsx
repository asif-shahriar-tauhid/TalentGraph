import type { Metadata } from "next";
import "./globals.css";
import { GooeyToaster } from "@/components/ui/goey-toaster";
import { GlobalHeader } from "@/components/layout/GlobalHeader";
import Providers from "@/providers";

export const metadata: Metadata = {
  title: "TalentGraph | Evidence-Based Technical Recruitment",
  description:
    "Don't just claim a skill. Prove it. AI-assisted, evidence-grounded technical hiring connecting verified GitHub code, candidate CVs, and technical assessments.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className="dark h-full font-sans antialiased"
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("app-theme");var d=t==="light"?false:t==="system"?window.matchMedia("(prefers-color-scheme: dark)").matches:true;document.documentElement.classList.toggle("dark",d);document.documentElement.classList.toggle("light",!d);document.documentElement.style.colorScheme=d?"dark":"light";}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-background font-sans text-sm leading-relaxed antialiased text-foreground [--landing-navbar-height:89px] lg:[--landing-navbar-height:58px]">
        <Providers>
          <GlobalHeader />
          <div className="app-route-content flex min-h-0 flex-1 flex-col">
            {children}
          </div>
          <GooeyToaster />
        </Providers>
      </body>
    </html>
  );
}
