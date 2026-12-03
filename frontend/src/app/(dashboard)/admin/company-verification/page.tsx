"use client";

import type { ReactNode } from "react";
import {
  ArrowDownToLine,
  CheckCircle2,
  CircleHelp,
  Hourglass,
  Lock,
  Search,
  Shield,
  Workflow,
} from "lucide-react";

type StatusTone = "success" | "warning" | "danger" | "neutral" | "blue";

const toneClasses: Record<StatusTone, string> = {
  success: "border-[#1A3D2C] bg-emerald-100 dark:bg-[#13281E] text-emerald-700 dark:text-[#4ADE80]",
  warning: "border-[#44301B] bg-amber-100 dark:bg-[#2C2114] text-[#E5933A]",
  danger: "border-[#482026] bg-rose-100 dark:bg-[#2E181D] text-[#F87171]",
  neutral: "border-zinc-300 bg-zinc-100 text-zinc-900 dark:border-[#3A3A40] dark:bg-[#2A2A2E] dark:text-[#B3B3B3]",
  blue: "border-blue-300 bg-blue-50 text-blue-800 dark:border-[#273B5E] dark:bg-[#1C2029] dark:text-[#70A8FF]",
};

function StatusPill({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: StatusTone;
}) {
  return (
    <span
      className={`inline-flex max-w-full items-center whitespace-normal break-words rounded-full border px-2 py-0.5 font-mono text-xs font-medium leading-4 ${toneClasses[tone]}`}
    >
      {children}
    </span>
  );
}

const metrics = [
  {
    title: "Pending Dual-Check",
    value: "0",
    suffix: "companies",
    icon: Hourglass,
    iconTone: "text-zinc-600 dark:text-[#A1A1AA]",
    note: "No pending verification requests",
    pill: "Queue empty",
    pillTone: "neutral" as const,
  },
  {
    title: "Legitimacy Approved",
    value: "0 / 0",
    suffix: "companies",
    icon: CheckCircle2,
    iconTone: "text-zinc-600 dark:text-[#A1A1AA]",
    note: "No approvals recorded",
    pill: "No decisions",
    pillTone: "neutral" as const,
  },
  {
    title: "Affiliation Blocked",
    value: "0",
    suffix: "companies",
    icon: Shield,
    iconTone: "text-zinc-600 dark:text-[#A1A1AA]",
    note: "No blocked affiliations",
    pill: "No blocked cases",
    pillTone: "neutral" as const,
  },
  {
    title: "Startup Alternative Path",
    value: "0",
    suffix: "companies",
    icon: Workflow,
    iconTone: "text-zinc-600 dark:text-[#A1A1AA]",
    note: "No startup alternatives pending",
    pill: "No exceptions",
    pillTone: "neutral" as const,
  },
];

function MetricCard({ metric }: { metric: (typeof metrics)[number] }) {
  const Icon = metric.icon;

  return (
    <article className="flex min-h-[148px] flex-col justify-between rounded-xl border border-[#25252A] bg-zinc-50 dark:bg-[#151518] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">{metric.title}</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-[28px] font-semibold leading-tight text-zinc-950 dark:text-white">
              {metric.value}
            </span>
            <span className="text-xs text-[#71717A]">{metric.suffix}</span>
          </div>
        </div>
        <span className="flex size-9 items-center justify-center rounded-lg border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24]">
          <Icon aria-hidden="true" className={`size-5 ${metric.iconTone}`} />
        </span>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 dark:border-[#222227] pt-3">
        <span className="text-xs text-[#71717A]">{metric.note}</span>
        <StatusPill tone={metric.pillTone}>{metric.pill}</StatusPill>
      </div>
    </article>
  );
}

export default function CompanyVerificationPage() {
  return (
    <div className="flex min-h-screen w-full min-w-0 overflow-x-clip bg-zinc-50 font-sans text-zinc-950 dark:bg-[#0D0D0F] dark:text-[#D4D4D8] selection:bg-[#D4621A] selection:text-zinc-950 dark:selection:text-white">
      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <main className="flex-1 min-w-0 w-full p-4 md:p-6 overflow-y-auto overflow-x-hidden">
          <div className="mx-auto w-full max-w-[1440px] min-w-0">
          <header className="mb-6 flex min-w-0 flex-col gap-4">
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-xs font-medium tracking-wider text-[#71717A]">
                  ADMIN / VERIFICATION QUEUE
                </span>
                <h1 className="text-[25px] font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-[28px]">
                  Company Verification Queue
                </h1>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  aria-label="Search"
                  className="flex size-9 items-center justify-center rounded-lg border border-[#27272C] bg-zinc-50 dark:bg-[#161619] text-zinc-600 dark:text-[#A1A1AA] transition-colors hover:bg-zinc-100 dark:hover:bg-[#202024] hover:text-zinc-950 dark:hover:text-white"
                  type="button"
                >
                  <Search aria-hidden="true" className="size-[18px]" />
                </button>
                <button
                  aria-label="Export Audit Log"
                  className="flex size-9 items-center justify-center rounded-lg border border-[#27272C] bg-zinc-50 dark:bg-[#161619] text-zinc-600 dark:text-[#A1A1AA] transition-colors hover:bg-zinc-100 dark:hover:bg-[#202024] hover:text-zinc-950 dark:hover:text-white"
                  type="button"
                >
                  <ArrowDownToLine aria-hidden="true" className="size-[18px]" />
                </button>
                <button
                  aria-label="Dark mode enabled"
                  className="flex size-9 items-center justify-center rounded-lg border border-[#27272C] bg-zinc-50 dark:bg-[#161619] text-zinc-600 dark:text-[#A1A1AA]"
                  type="button"
                >
                  <span className="size-3 rounded-full bg-[#D4621A]" />
                </button>
              </div>
            </div>
          </header>

          <section
            aria-label="Verification queue metrics"
            className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            {metrics.map((metric) => (
              <MetricCard key={metric.title} metric={metric} />
            ))}
          </section>

          <section className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-3">
            <div className="min-w-0 space-y-4 xl:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
                    Pending Triage Dossiers (0)
                  </h2>
                  <span className="size-1.5 rounded-full bg-[#D4621A]" />
                </div>
                <span className="font-mono text-xs tracking-wider text-[#71717A]">
                  NO REQUESTS PENDING
                </span>
              </div>

              <div className="flex min-h-56 flex-col items-center justify-center rounded-xl border border-zinc-300 bg-zinc-50 p-8 text-center dark:border-[#25252A] dark:bg-[#151518]">
                <p className="text-sm font-medium text-zinc-900 dark:text-white">
                  No pending company verification requests in queue
                </p>
              </div>
            </div>

            <aside className="min-w-0 xl:sticky xl:top-6 xl:col-span-1">
              <div className="flex min-h-56 flex-col justify-center gap-4 rounded-xl border border-[#25252A] bg-zinc-50 p-5 dark:bg-[#151518]">
                <span className="font-mono text-xs font-semibold tracking-wider text-[#D4621A]">
                  DUAL AUDIT INSPECTOR
                </span>
                <p className="text-sm text-zinc-700 dark:text-[#D4D4D8]">
                  No company selected — select a pending dossier to inspect verification artifacts
                </p>
              </div>
            </aside>
          </section>
          </div>
        </main>

        <footer className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 border-t border-[#1C1C20] bg-white dark:bg-[#121215] px-4 py-3 text-center text-xs text-[#71717A] sm:text-left">
          <div className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-[#4ADE80]" />
            <span className="min-w-0 break-words">
              TalentGraph governance shell • All actions are audited with cryptographic
              SHA-256 integrity
            </span>
          </div>
          <a
            className="flex flex-wrap items-center justify-center gap-1.5 transition-colors hover:text-zinc-600 dark:hover:text-[#A1A1AA]"
            href="mailto:security@talentgraph.example"
          >
            <Lock aria-hidden="true" className="size-3.5" />
            Need help? Contact platform security
            <CircleHelp aria-hidden="true" className="size-3.5" />
          </a>
        </footer>
      </div>
    </div>
  );
}