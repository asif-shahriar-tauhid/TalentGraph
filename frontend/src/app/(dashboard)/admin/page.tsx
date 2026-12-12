"use client";

import {
  ArrowDownToLine,
  BadgeCheck,
  Check,
  ChevronRight,
  CircleHelp,
  CreditCard,
  FileText,
  Search,
  ShieldAlert,
  WalletCards,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

type ThroughputRange = "7D" | "30D" | "90D";

const throughput = {
  "7D": {
    labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    approved: [0, 0, 0, 0, 0, 0, 0],
    flagged: [0, 0, 0, 0, 0, 0, 0],
    approvedTotal: 0,
    flaggedTotal: 0,
  },
  "30D": {
    labels: ["1", "5", "10", "15", "20", "25", "30"],
    approved: [0, 0, 0, 0, 0, 0, 0],
    flagged: [0, 0, 0, 0, 0, 0, 0],
    approvedTotal: 0,
    flaggedTotal: 0,
  },
  "90D": {
    labels: ["Aug 1", "Aug 15", "Sep 1", "Sep 15", "Oct 1", "Oct 15", "Oct 31"],
    approved: [0, 0, 0, 0, 0, 0, 0],
    flagged: [0, 0, 0, 0, 0, 0, 0],
    approvedTotal: 0,
    flaggedTotal: 0,
  },
} satisfies Record<
  ThroughputRange,
  {
    labels: string[];
    approved: number[];
    flagged: number[];
    approvedTotal: number;
    flaggedTotal: number;
  }
>;

type AuditEvent = {
  title: string;
  time: string;
  icon: typeof Check | typeof ShieldAlert | typeof WalletCards;
  tone: "success" | "danger" | "warning";
};

const auditEvents: AuditEvent[] = [];

const queueComposition = [
  { label: "Company checks", percent: 0, color: "bg-[#D4621A]" },
  { label: "Integrity review", percent: 0, color: "bg-rose-500" },
  { label: "Job moderation", percent: 0, color: "bg-amber-400" },
  { label: "Payments", percent: 0, color: "bg-emerald-400" },
];

function makeLinePath(values: number[]) {
  return values
    .map((value, index) => {
      const x = 26 + (index * 648) / (values.length - 1);
      const y = 12 + ((60 - value) / 60) * 132;
      return `${index === 0 ? "M" : "L"} ${x} ${y}`;
    })
    .join(" ");
}

export default function AdminDashboardPage() {
  const [range, setRange] = useState<ThroughputRange>("7D");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  const chartData = throughput[range];
  const filteredEvents = useMemo(
    () =>
      auditEvents.filter((event) =>
        `${event.title} ${event.time}`
          .toLowerCase()
          .includes(searchTerm.trim().toLowerCase()),
      ),
    [searchTerm],
  );

  const exportAuditEvents = () => {
    const csvRows = [
      ["Event", "Time"],
      ...auditEvents.map((event) => [event.title, event.time]),
    ];
    const csv = csvRows
      .map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "talentgraph-audit-events.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div
      className="min-w-0 space-y-6 overflow-x-clip text-[#090D16] dark:text-[#A1A1AA]"
      id="operational-queue"
    >
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 dark:border-white/[0.08] xl:flex-row xl:items-center">
        <div>
          <div className="mb-1 flex items-center gap-2 font-mono text-xs tracking-wider text-slate-500 dark:text-[#71717A]">
            <span>ADMIN</span>
            <span>/</span>
            <span className="font-semibold text-[#D4621A]">OVERVIEW</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
            Operational governance
          </h1>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {searchOpen && (
            <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 dark:border-white/[0.08] dark:bg-[#161619] sm:flex-none">
              <Search aria-hidden="true" className="size-4 shrink-0 text-slate-500 dark:text-[#71717A]" />
              <input
                autoFocus
                className="w-full min-w-0 bg-transparent text-xs text-[#090D16] outline-none placeholder:text-slate-500 dark:text-white dark:placeholder:text-[#71717A] sm:w-52"
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search audit events"
                value={searchTerm}
              />
            </label>
          )}
          <button
            aria-label={searchOpen ? "Close audit search" : "Search audit events"}
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={() => {
              setSearchOpen((open) => !open);
              setSearchTerm("");
            }}
            type="button"
          >
            <Search aria-hidden="true" className="size-4" />
          </button>
          <button
            aria-label="Export audit events"
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={exportAuditEvents}
            title="Export audit events"
            type="button"
          >
            <ArrowDownToLine aria-hidden="true" className="size-4" />
          </button>
        </div>
      </header>

      <section
        aria-label="Operational metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {[
          {
            label: "Company verification",
            value: "0",
            detail: "No pending approvals",
            status: "Queue empty",
            href: "/admin/company-verification",
            icon: FileText,
            statusClass: "border-slate-200 bg-slate-100 text-slate-700 dark:border-[#3A3A40] dark:bg-[#202024] dark:text-zinc-300",
          },
          {
            label: "Integrity flags",
            value: "0",
            detail: "No active flagged cases",
            status: "No flags",
            href: "/admin/integrity-cases",
            icon: ShieldAlert,
            statusClass: "border-slate-200 bg-slate-100 text-slate-700 dark:border-[#3A3A40] dark:bg-[#202024] dark:text-zinc-300",
          },
          {
            label: "Background ingestion",
            value: "0",
            detail: "0 active jobs / 0 retries",
            status: "Idle",
            href: "/admin/worker-telemetry",
            icon: Zap,
            statusClass: "border-slate-200 bg-slate-100 text-slate-700 dark:border-[#3A3A40] dark:bg-[#202024] dark:text-zinc-300",
          },
          {
            label: "Webhook revenue",
            value: "৳0",
            detail: "No verified BDT recorded",
            status: "No revenue",
            href: "/admin/bdt-subscriptions",
            icon: CreditCard,
            statusClass: "border-slate-200 bg-slate-100 text-slate-700 dark:border-[#3A3A40] dark:bg-[#202024] dark:text-zinc-300",
          },
        ].map((metric) => {
          const Icon = metric.icon;
          return (
            <Link
              className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-[#F97316]/60 dark:border-white/[0.08] dark:bg-[#121417]"
              href={metric.href}
              key={metric.label}
            >
              <div className="flex items-start justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  {metric.label}
                </span>
                <div className="flex size-7 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-slate-600 dark:border-white/[0.08] dark:bg-[#1F1F24] dark:text-zinc-400">
                  <Icon aria-hidden="true" className="size-3.5" />
                </div>
              </div>
              <div className="my-2 text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
                {metric.value}
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2 dark:border-white/[0.08]">
                <span className="text-xs text-slate-600 dark:text-zinc-400">{metric.detail}</span>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ${metric.statusClass}`}
                >
                  {metric.status}
                </span>
              </div>
            </Link>
          );
        })}
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417] xl:col-span-8">
          <div>
            <div className="mb-2 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-[#090D16] dark:text-white">
                  Review throughput
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                  Approvals and integrity flags processed by day
                </p>
              </div>
              <div
                aria-label="Throughput date range"
                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-[#F8FAFC] p-1 dark:border-[#2c2c32] dark:bg-[#1c1c20]"
                role="group"
              >
                {(["7D", "30D", "90D"] as const).map((option) => (
                  <button
                    aria-pressed={range === option}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition ${
                      range === option
                        ? "bg-[#D4621A] font-semibold text-[#18181B] shadow-sm"
                        : "text-slate-700 hover:text-[#090D16] dark:text-zinc-400 dark:hover:text-white"
                    }`}
                    key={option}
                    onClick={() => setRange(option)}
                    type="button"
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-6">
              <div className="relative pl-9">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex flex-col justify-between pb-1 font-mono text-xs text-slate-500 dark:text-zinc-500">
                  {[60, 45, 30, 15, 0].map((tick) => (
                    <span key={tick}>{tick}</span>
                  ))}
                </div>
                <svg
                  aria-label={`Review throughput for the last ${range}`}
                  className="h-44 w-full overflow-visible text-slate-200 dark:text-[#25252a]"
                  preserveAspectRatio="xMidYMid meet"
                  role="img"
                  viewBox="0 0 700 160"
                >
                  {[12, 45, 78, 111, 144].map((y, index) => (
                    <line
                      key={y}
                      stroke="currentColor"
                      strokeDasharray={index === 4 ? undefined : "4 5"}
                      strokeWidth="1"
                      x1="26"
                      x2="674"
                      y1={y}
                      y2={y}
                    />
                  ))}
                  <path
                    d={makeLinePath(chartData.approved)}
                    fill="none"
                    stroke="#E56218"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2.5"
                  />
                  <path
                    d={makeLinePath(chartData.flagged)}
                    fill="none"
                    stroke="#F43F5E"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                  />
                  {chartData.approved.map((value, index) => {
                    const x = 26 + (index * 648) / (chartData.approved.length - 1);
                    const y = 12 + ((60 - value) / 60) * 132;
                    return (
                      <circle
                        className="fill-white dark:fill-[#121417]"
                        cx={x}
                        cy={y}
                        key={`${range}-approved-${index}`}
                        r="3"
                        stroke="#E56218"
                        strokeWidth="2"
                      />
                    );
                  })}
                </svg>
              </div>
              <div className="ml-9 flex justify-between pr-1 pt-2 font-mono text-xs text-zinc-500">
                {chartData.labels.map((label) => (
                  <span key={label}>{label}</span>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 dark:border-[#222227] pt-4 text-xs">
            <div className="flex items-center gap-5">
              <div className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[#E56218]" />
                <span className="text-zinc-600 dark:text-zinc-400">Approved</span>
                <span className="font-semibold text-zinc-950 dark:text-white">
                  {chartData.approvedTotal.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-rose-500" />
                <span className="text-zinc-600 dark:text-zinc-400">Flagged</span>
                <span className="font-semibold text-zinc-950 dark:text-white">
                  {chartData.flaggedTotal.toLocaleString()}
                </span>
              </div>
            </div>
            <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              No prior activity
            </div>
          </div>
        </article>

        <article className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417] xl:col-span-4">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-white">
              Queue composition
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              Open work by operational queue
            </p>
          </div>
          <div
            aria-label="Queue distribution"
            className="mt-6 flex h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-[#25252A]"
            role="img"
          >
            {queueComposition.map((queue) => (
              <span
                className={queue.color}
                key={queue.label}
                style={{ width: `${queue.percent}%` }}
                title={`${queue.label}: ${queue.percent}%`}
              />
            ))}
          </div>
          <div className="my-auto space-y-4 py-5">
            {queueComposition.every((queue) => queue.percent === 0) ? (
              <p className="py-5 text-center text-xs text-zinc-600 dark:text-zinc-400">
                No open queue items (0%)
              </p>
            ) : (
              queueComposition.map((queue) => (
                <div
                  className="flex items-center justify-between text-xs"
                  key={queue.label}
                >
                  <span className="text-zinc-700 dark:text-zinc-300">{queue.label}</span>
                  <span className="font-mono text-[13px] text-zinc-600 dark:text-zinc-400">
                    {queue.percent}%
                  </span>
                </div>
              ))
            )}
          </div>
        </article>
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417] xl:col-span-7">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-white">
                  Worker health
                </h2>
                <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                  Real-time background processing
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:border-[#3A3A40] dark:bg-[#202024] dark:text-zinc-300">
                No active workers
              </span>
            </div>
            <div className="mt-6 mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              {[
                { value: "0", label: "Active jobs" },
                { value: "0ms", label: "Median latency" },
                { value: "0", label: "Retriable jobs" },
              ].map((metric) => (
                <div key={metric.label}>
                  <div
                    className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-white"
                  >
                    {metric.value}
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                    {metric.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="border-t border-zinc-200 dark:border-[#222227] pt-4">
            <p className="py-4 text-xs text-zinc-600 dark:text-zinc-400">
              No worker activity recorded yet
            </p>
          </div>
        </article>

        <article
          className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417] xl:col-span-5"
          id="audit-events"
        >
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-white">
              Recent audit events
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              Latest governance activity
            </p>
          </div>
          <div className="my-3 space-y-2">
            {auditEvents.length === 0 ? (
              <p className="py-5 text-center text-xs text-zinc-500">
                No audit events recorded yet — platform governance activity will appear here
              </p>
            ) : filteredEvents.length > 0 ? (
              filteredEvents.map((event) => {
                const Icon = event.icon;
                const toneClasses = {
                  success: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-emerald-400",
                  danger: "border-rose-300 bg-rose-50 text-rose-800 dark:border-[#482026] dark:bg-[#2E181D] dark:text-rose-400",
                  warning: "border-amber-300 bg-amber-50 text-amber-800 dark:border-[#442B1A] dark:bg-[#2B1D14] dark:text-[#E5933A]",
                }[event.tone];
                return (
                  <a
                    className="group flex items-center justify-between rounded-lg p-2 transition hover:bg-white dark:hover:bg-[#1a1a1e]"
                    href="#audit-events"
                    key={event.title}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex size-7 shrink-0 items-center justify-center rounded-full border ${toneClasses}`}
                      >
                        <Icon aria-hidden="true" className="size-3.5" />
                      </div>
                      <div>
                        <div className="text-xs font-medium text-zinc-950 dark:text-white transition group-hover:text-[#B94F0B] dark:group-hover:text-[#E5933A]">
                          {event.title}
                        </div>
                        <div className="text-xs text-zinc-500">
                          {event.time}
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      aria-hidden="true"
                      className="size-4 text-zinc-600 transition group-hover:text-zinc-600 dark:group-hover:text-zinc-400"
                    />
                  </a>
                );
              })
            ) : (
              <p className="py-5 text-center text-xs text-zinc-500">
                No audit events match “{searchTerm}”.
              </p>
            )}
          </div>
        </article>
      </section>

      <footer className="flex flex-col items-center justify-between gap-2 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-white/[0.08] dark:text-zinc-500 sm:flex-row">
        <div className="flex items-center gap-1.5">
          <span>TalentGraph governance shell</span>
          <span>•</span>
          <span>All actions are audited</span>
        </div>
        <div className="flex items-center gap-2">
          <CircleHelp aria-hidden="true" className="size-3.5" />
          <span>Need help? Contact platform security</span>
          <BadgeCheck aria-hidden="true" className="ml-1 size-3.5" />
        </div>
      </footer>
    </div>
  );
}
