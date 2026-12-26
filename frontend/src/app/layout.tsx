import type { Metadata } from "next";
import "./globals.css";
import { BrowserNotificationBridge } from "@/components/common/BrowserNotificationBridge";
import { GooeyToaster } from "@/components/ui/goey-toaster";
import { TalentGraphChatbot } from "@/components/chat/TalentGraphChatbot";
import { GlobalHeader } from "@/components/layout/GlobalHeader";
import Providers from "@/providers";

function resolveMetadataBase(): URL {
  const rawUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000");

  try {
    return new URL(rawUrl);
  } catch {
    return new URL("http://localhost:3000");
  }
}

const APP_DESCRIPTION =
  "Don't just claim a skill. Prove it. AI-assisted, evidence-grounded technical hiring connecting verified GitHub code, candidate CVs, and technical assessments.";

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: {
    default: "TalentGraph | Evidence-Based Technical Recruitment",
    template: "%s | TalentGraph",
  },
  description: APP_DESCRIPTION,
  manifest: "/manifest.json",
  icons: {
    icon: "/dark.svg",
  },
  openGraph: {
    title: "TalentGraph | Evidence-Based Technical Recruitment",
    description: APP_DESCRIPTION,
    siteName: "TalentGraph",
    type: "website",
  },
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
      <body className="min-h-full flex flex-col bg-background font-sans antialiased text-foreground [--landing-navbar-height:5.5rem] lg:[--landing-navbar-height:3.625rem]">
        <Providers>
          <GlobalHeader />
          <div className="app-route-content flex min-h-0 flex-1 flex-col">
            {children}
          </div>
          <GooeyToaster />
          <BrowserNotificationBridge />
          <TalentGraphChatbot />
        </Providers>
      </body>
    </html>
  );
}
