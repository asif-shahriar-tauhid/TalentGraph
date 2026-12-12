"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowDownToLine,
  CheckCircle2,
  CircleHelp,
  Hourglass,
  Lock,
  Search,
  Shield,
  Workflow,
  X,
} from "lucide-react";

type StatusTone = "success" | "warning" | "danger" | "neutral" | "blue";

const toneClasses: Record<StatusTone, string> = {
  success:
    "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]",
  warning:
    "border-amber-300 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-[#E5933A]",
  danger:
    "border-rose-300 bg-rose-50 text-rose-800 dark:border-[#482026] dark:bg-[#2E181D] dark:text-[#F87171]",
  neutral:
    "border-slate-200 bg-slate-100 text-slate-700 dark:border-[#3A3A40] dark:bg-[#2A2A2E] dark:text-[#B3B3B3]",
  blue:
    "border-blue-300 bg-blue-50 text-blue-800 dark:border-[#273B5E] dark:bg-[#1C2029] dark:text-[#70A8FF]",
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
    iconTone: "text-slate-600 dark:text-[#A1A1AA]",
    note: "No pending verification requests",
    pill: "Queue empty",
    pillTone: "neutral" as const,
  },
  {
    title: "Legitimacy Approved",
    value: "0 / 0",
    suffix: "companies",
    icon: CheckCircle2,
    iconTone: "text-slate-600 dark:text-[#A1A1AA]",
    note: "No approvals recorded",
    pill: "No decisions",
    pillTone: "neutral" as const,
  },
  {
    title: "Affiliation Blocked",
    value: "0",
    suffix: "companies",
    icon: Shield,
    iconTone: "text-slate-600 dark:text-[#A1A1AA]",
    note: "No blocked affiliations",
    pill: "No blocked cases",
    pillTone: "neutral" as const,
  },
  {
    title: "Startup Alternative Path",
    value: "0",
    suffix: "companies",
    icon: Workflow,
    iconTone: "text-slate-600 dark:text-[#A1A1AA]",
    note: "No startup alternatives pending",
    pill: "No exceptions",
    pillTone: "neutral" as const,
  },
];

function MetricCard({ metric }: { metric: (typeof metrics)[number] }) {
  const Icon = metric.icon;

  return (
    <article className="flex min-h-[148px] flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-600 dark:text-[#A1A1AA]">
            {metric.title}
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-[28px] font-semibold leading-tight text-[#090D16] dark:text-white">
              {metric.value}
            </span>
            <span className="text-xs text-slate-500 dark:text-[#71717A]">
              {metric.suffix}
            </span>
          </div>
        </div>
        <span className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] dark:border-white/[0.08] dark:bg-[#1F1F24]">
          <Icon aria-hidden="true" className={`size-5 ${metric.iconTone}`} />
        </span>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-white/[0.08]">
        <span className="text-xs text-slate-500 dark:text-[#71717A]">
          {metric.note}
        </span>
        <StatusPill tone={metric.pillTone}>{metric.pill}</StatusPill>
      </div>
    </article>
  );
}

export default function CompanyVerificationPage() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  const exportAuditLog = () => {
    const csv = "Company,Registration,Domain,Status,Submitted At\n";
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "talentgraph-company-verification-queue.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div className="min-w-0 w-full space-y-6 overflow-x-clip font-sans text-[#090D16] dark:text-[#D4D4D8]">
      <div className="mx-auto w-full max-w-[1440px] min-w-0 space-y-6">
        <header className="flex min-w-0 flex-col gap-4 border-b border-slate-200 pb-5 dark:border-white/[0.08] xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-xs font-medium tracking-wider text-slate-500 dark:text-[#71717A]">
              ADMIN /{" "}
              <span className="font-semibold text-[#D4621A]">
                VERIFICATION QUEUE
              </span>
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
              Company Verification Queue
            </h1>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {searchOpen && (
              <label className="relative flex h-9 items-center rounded-lg border border-slate-200 bg-white px-2.5 dark:border-white/[0.08] dark:bg-[#161619]">
                <Search
                  aria-hidden="true"
                  className="mr-2 size-4 text-slate-500 dark:text-[#71717A]"
                />
                <input
                  aria-label="Search verification queue"
                  autoFocus
                  className="w-36 bg-transparent text-xs text-[#090D16] outline-none placeholder:text-slate-500 dark:text-white dark:placeholder:text-[#71717A] sm:w-44"
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Search company or domain..."
                  value={searchTerm}
                />
                {searchTerm && (
                  <button
                    aria-label="Clear search"
                    className="ml-1 text-slate-500 hover:text-[#090D16] dark:text-zinc-400 dark:hover:text-white"
                    onClick={() => setSearchTerm("")}
                    type="button"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                )}
              </label>
            )}
            <button
              aria-label={searchOpen ? "Close search" : "Search verification queue"}
              className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
              onClick={() => setSearchOpen((prev) => !prev)}
              title="Search verification queue"
              type="button"
            >
              <Search aria-hidden="true" className="size-4" />
            </button>
            <button
              aria-label="Export Audit Log"
              className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
              onClick={exportAuditLog}
              title="Export verification CSV"
              type="button"
            >
              <ArrowDownToLine aria-hidden="true" className="size-4" />
            </button>
          </div>
        </header>

        <section
          aria-label="Verification queue metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {metrics.map((metric) => (
            <MetricCard key={metric.title} metric={metric} />
          ))}
        </section>

        <section className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-3">
          <div className="min-w-0 space-y-4 xl:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-[#090D16] dark:text-white">
                  Pending Triage Dossiers (0)
                </h2>
                <span className="size-1.5 rounded-full bg-[#D4621A]" />
              </div>
              <span className="font-mono text-xs tracking-wider text-slate-500 dark:text-[#71717A]">
                NO REQUESTS PENDING
              </span>
            </div>

            <div className="flex min-h-56 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-white/[0.08] dark:bg-[#121417]">
              <p className="text-sm font-medium text-[#090D16] dark:text-white">
                {searchTerm.trim()
                  ? `No pending verification dossiers match "${searchTerm.trim()}"`
                  : "No pending company verification requests in queue"}
              </p>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-zinc-400">
                Dual-check corporate legitimacy and recruiter affiliation
                dossiers will appear here once submitted.
              </p>
            </div>
          </div>

          <aside className="min-w-0 xl:col-span-1">
            <div className="flex min-h-56 flex-col justify-center gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417]">
              <span className="font-mono text-xs font-semibold tracking-wider text-[#D4621A]">
                DUAL AUDIT INSPECTOR
              </span>
              <p className="text-sm text-slate-600 dark:text-[#D4D4D8]">
                No company selected — select a pending dossier to inspect
                verification artifacts.
              </p>
            </div>
          </aside>
        </section>

        <footer className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-center text-xs text-slate-600 dark:border-white/[0.08] dark:text-[#71717A] sm:text-left">
          <div className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-emerald-500 dark:bg-[#4ADE80]" />
            <span className="min-w-0 break-words">
              TalentGraph governance shell • All actions are audited with
              cryptographic SHA-256 integrity
            </span>
          </div>
          <a
            className="flex flex-wrap items-center justify-center gap-1.5 transition-colors hover:text-[#090D16] dark:hover:text-[#A1A1AA]"
            href="mailto:governance@talentgraph.com"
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
