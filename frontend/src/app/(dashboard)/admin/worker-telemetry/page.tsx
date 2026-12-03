'use client';

import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  Check,
  Clock3,
  Code2,
  Database,
  FileSearch,
  Moon,
  PauseCircle,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  Workflow,
  XCircle,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useTheme } from "@/providers/themeProvider";

type QueueGroup = "ast" | "cv" | "github" | "assessment" | "dlq";
type QueueFilter = "all" | QueueGroup;

interface WorkerQueue {
  id: string;
  name: string;
  cluster: string;
  pipeline: string;
  description: string;
  group: QueueGroup;
  active: number;
  concurrency: number;
  latency: number;
  p95: number;
  retries: number;
  recovery: string;
  health: string;
}

const workerQueues: WorkerQueue[] = [];

const queueTabs: { id: QueueFilter; label: string }[] = [
  { id: "all", label: "All Queues" },
  { id: "ast", label: "AST Code Analysis" },
  { id: "cv", label: "CV Parsing & OCR" },
  { id: "github", label: "GitHub Sync Daemon" },
  { id: "assessment", label: "Assessment Telemetry" },
  { id: "dlq", label: "Dead-Letter Queue" },
];

const metrics = [
  { label: "Active BullMQ Workers", value: "0", detail: "No connected worker processes", icon: Workflow },
  { label: "Task Ingestion Throughput", value: "0/m", detail: "No ingestion events received", icon: Activity },
  { label: "Median Job Latency (P50)", value: "0ms", detail: "No completed jobs to measure", icon: Clock3 },
  { label: "Dead-Letter / Retriable Queue", value: "0", detail: "No retry or dead-letter records", icon: AlertTriangle },
];

export default function WorkerTelemetryPage() {
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("all");
  const [search, setSearch] = useState("");
  const [selectedQueue, setSelectedQueue] = useState<WorkerQueue | null>(null);
  const [justification, setJustification] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const { toggleTheme, resolvedTheme } = useTheme();

  const filteredQueues = useMemo(() => {
    const query = search.trim().toLowerCase();
    return workerQueues.filter((queue) => {
      const matchesFilter = queueFilter === "all" || queue.group === queueFilter;
      const matchesSearch =
        !query ||
        `${queue.name} ${queue.cluster} ${queue.pipeline} ${queue.description}`
          .toLowerCase()
          .includes(query);
      return matchesFilter && matchesSearch;
    });
  }, [queueFilter, search]);

  const exportQueues = () => {
    const content = filteredQueues.map((queue) => JSON.stringify(queue)).join("\n");
    const url = URL.createObjectURL(
      new Blob([content], { type: "application/x-ndjson" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "talentgraph-worker-telemetry.jsonl";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const resetFilters = () => {
    setQueueFilter("all");
    setSearch("");
  };

  return (
    <div className="flex min-h-screen w-full overflow-x-clip bg-zinc-50 text-zinc-950 dark:bg-[#0D0D0F] dark:text-[#D4D4D8] selection:bg-[#D4621A]/30 selection:text-zinc-950 dark:selection:text-white">
      <div className="flex min-w-0 w-full flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-col gap-4 border-b border-zinc-200 dark:border-[#222227] bg-zinc-50/95 dark:bg-[#0D0D0F]/95 px-4 py-4 backdrop-blur-sm sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[#71717A]">
              <span>Admin</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-[#D4621A]">Worker Telemetry</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-2xl">
              Worker Telemetry &amp; Background Ingestion
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              aria-label="Focus worker queue search"
              className="flex size-9 items-center justify-center rounded-lg border border-[#27272C] bg-zinc-50 dark:bg-[#161619] text-zinc-600 dark:text-[#A1A1AA] transition-colors hover:bg-zinc-100 dark:hover:bg-[#202024] hover:text-zinc-950 dark:hover:text-white"
              onClick={() => searchRef.current?.focus()}
              title="Search telemetry buffer"
              type="button"
            >
              <Search aria-hidden="true" className="size-4" />
            </button>
            <button
              aria-label="Export worker telemetry JSONL"
              className="flex size-9 items-center justify-center rounded-lg border border-[#27272C] bg-zinc-50 dark:bg-[#161619] text-zinc-600 dark:text-[#A1A1AA] transition-colors hover:bg-zinc-100 dark:hover:bg-[#202024] hover:text-zinc-950 dark:hover:text-white"
              onClick={exportQueues}
              title="Export ingestion metrics"
              type="button"
            >
              <ArrowDownToLine aria-hidden="true" className="size-4" />
            </button>
            <button
              aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`}
              className="flex size-9 items-center justify-center rounded-lg border border-[#27272C] bg-zinc-50 dark:bg-[#161619] text-zinc-600 dark:text-[#A1A1AA] transition-colors hover:bg-zinc-100 dark:hover:bg-[#202024] hover:text-zinc-950 dark:hover:text-white"
              onClick={toggleTheme}
              title="Toggle theme"
              type="button"
            >
              {resolvedTheme === "dark" ? (
                <Sun aria-hidden="true" className="size-4" />
              ) : (
                <Moon aria-hidden="true" className="size-4" />
              )}
            </button>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-[1600px] min-w-0 flex-1 flex-col gap-5 p-4 md:p-6 lg:p-8">
          <section
            aria-label="Worker telemetry metrics"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            {metrics.map(({ label, value, detail, icon: Icon }) => (
              <article
                className="flex min-h-32 flex-col justify-between rounded-xl border border-[#25252A] bg-zinc-50 dark:bg-[#151518] p-4"
                key={label}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">{label}</p>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24] text-[#D4621A]">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                </div>
                <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                  {value}
                </p>
                <p className="border-t border-zinc-200 dark:border-[#222227] pt-3 text-xs text-[#71717A]">
                  {detail}
                </p>
              </article>
            ))}
          </section>

          <section
            aria-label="Worker queues"
            className="min-w-0 overflow-hidden rounded-xl border border-[#25252A] bg-zinc-50 dark:bg-[#151518]"
          >
            <div className="flex flex-col gap-3 border-b border-zinc-200 dark:border-[#222227] p-3 lg:flex-row lg:items-center lg:justify-between lg:p-4">
              <div
                aria-label="Filter worker queues"
                className="flex max-w-full gap-2 overflow-x-auto pb-1 lg:pb-0"
                role="tablist"
              >
                {queueTabs.map(({ id, label }) => (
                  <button
                    aria-selected={queueFilter === id}
                    className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:text-xs ${
                      queueFilter === id
                        ? "bg-[#D4621A] text-zinc-950 dark:text-white shadow-sm"
                        : "border border-[#27272C] bg-zinc-50 dark:bg-[#161619] text-zinc-600 dark:text-[#A1A1AA] hover:bg-zinc-100 dark:hover:bg-[#202024] hover:text-zinc-950 dark:hover:text-white"
                    }`}
                    key={id}
                    onClick={() => setQueueFilter(id)}
                    role="tab"
                    type="button"
                  >
                    {label}
                    <span className="ml-1 font-mono text-xs opacity-75">
                      {workerQueues.filter(
                        (queue) => id === "all" || queue.group === id,
                      ).length}
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 lg:justify-end">
                <label className="relative min-w-0 flex-1 sm:w-48 sm:flex-none">
                  <span className="sr-only">Search worker queues</span>
                  <Search
                    aria-hidden="true"
                    className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#71717A]"
                  />
                  <input
                    className="h-9 w-full rounded-lg border border-[#27272C] bg-zinc-50 dark:bg-[#161619] py-2 pl-8 pr-3 text-xs text-zinc-950 dark:text-white outline-none placeholder:text-[#71717A] focus:border-[#D4621A]"
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search queues"
                    ref={searchRef}
                    type="search"
                    value={search}
                  />
                </label>
                <span className="flex items-center gap-1.5 whitespace-nowrap font-mono text-xs text-[#71717A]">
                  <span className="size-1.5 rounded-full bg-[#71717A]" />
                  Live socket: awaiting connection
                </span>
                <button
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#27272C] bg-zinc-50 dark:bg-[#161619] px-3 text-xs font-medium text-[#71717A] disabled:cursor-not-allowed disabled:opacity-70"
                  disabled
                  title="Unavailable until a Redis cluster is connected"
                  type="button"
                >
                  <RefreshCw aria-hidden="true" className="size-3.5" />
                  Sync redis cluster
                </button>
                <button
                  className="h-9 rounded-lg border border-[#27272C] bg-zinc-50 dark:bg-[#161619] px-3 text-xs text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white"
                  onClick={resetFilters}
                  type="button"
                >
                  Reset
                </button>
              </div>
            </div>

            <div className="w-full min-w-0 overflow-x-auto">
              <table className="w-full min-w-[1120px] border-collapse text-left text-xs">
                <thead className="bg-white/70 dark:bg-[#121215]/70 font-mono text-xs uppercase tracking-wider text-[#71717A]">
                  <tr className="border-b border-zinc-200 dark:border-[#222227]">
                    <th className="px-4 py-3 font-medium">Queue Name &amp; Cluster</th>
                    <th className="px-4 py-3 font-medium">Job Type &amp; Pipeline</th>
                    <th className="px-4 py-3 font-medium">Active / Concurrency</th>
                    <th className="px-4 py-3 font-medium">Latency / P95</th>
                    <th className="px-4 py-3 font-medium">Recovery / Retries</th>
                    <th className="px-4 py-3 font-medium">Health &amp; Status</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222227]">
                  {filteredQueues.length === 0 ? (
                    <tr>
                      <td className="px-4 py-16 text-center" colSpan={7}>
                        <div className="mx-auto flex max-w-md flex-col items-center">
                          <span className="mb-3 flex size-11 items-center justify-center rounded-full border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24] text-zinc-600 dark:text-[#A1A1AA]">
                            <Database aria-hidden="true" className="size-5" />
                          </span>
                          <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                            {workerQueues.length === 0
                              ? "No background ingestion queues connected"
                              : "No queues match these filters"}
                          </h2>
                          <p className="mt-1 text-xs leading-5 text-[#71717A]">
                            {workerQueues.length === 0
                              ? "BullMQ workers and pipeline stats will stream live here."
                              : "Try another search or reset your filters."}
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredQueues.map((queue) => (
                      <tr
                        aria-selected={selectedQueue?.id === queue.id}
                        className={`cursor-pointer transition-colors hover:bg-[#1A1A1E] ${
                          selectedQueue?.id === queue.id
                            ? "border-l-2 border-l-[#D4621A] bg-white dark:bg-[#1A1A1E]"
                            : ""
                        }`}
                        key={queue.id}
                        onClick={() => setSelectedQueue(queue)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedQueue(queue);
                          }
                        }}
                        tabIndex={0}
                      >
                        <td className="px-4 py-3.5">
                          <span className="block font-mono font-semibold text-zinc-950 dark:text-white">
                            {queue.name}
                          </span>
                          <span className="text-xs text-[#71717A]">
                            Cluster: {queue.cluster}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="block font-medium text-zinc-950 dark:text-white">{queue.pipeline}</span>
                          <span className="text-xs text-zinc-600 dark:text-[#A1A1AA]">
                            {queue.description}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-zinc-700 dark:text-[#D4D4D8]">
                          <span className="font-semibold text-zinc-950 dark:text-white">{queue.active} Active</span>
                          <span className="text-xs text-[#71717A]">
                            {" "}/ {queue.concurrency} Concurrency
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-zinc-950 dark:text-white">
                          {queue.latency}ms
                          <span className="text-xs text-[#71717A]">
                            {" "}(P95: {queue.p95}ms)
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-zinc-600 dark:text-[#A1A1AA]">
                          {queue.recovery} · {queue.retries} retries
                        </td>
                        <td className="px-4 py-3.5 text-zinc-600 dark:text-[#A1A1AA]">{queue.health}</td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            aria-label={`Inspect ${queue.name}`}
                            className="inline-flex size-8 items-center justify-center rounded border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24] text-zinc-950 dark:text-white hover:border-[#D4621A]"
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedQueue(queue);
                            }}
                            type="button"
                          >
                            <FileSearch aria-hidden="true" className="size-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-2 border-t border-zinc-200 dark:border-[#222227] bg-white/30 dark:bg-[#121215]/30 px-4 py-3 font-mono text-xs text-[#71717A] sm:flex-row sm:items-center sm:justify-between">
              <span>
                Showing {filteredQueues.length} of {workerQueues.length} connected queues
              </span>
              <span>Telemetry sync unavailable · Redis not connected</span>
            </div>
          </section>

          <section
            aria-label="Worker queue inspector"
            className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3"
          >
            {!selectedQueue && (
              <div className="lg:col-span-3 rounded-xl border border-[#25252A] bg-zinc-50 dark:bg-[#151518] px-4 py-4 text-center">
                <p className="text-sm text-zinc-600 dark:text-[#A1A1AA]">
                  Select a worker queue from the table above to inspect queue dossier and run telemetry controls
                </p>
              </div>
            )}

            <section className="flex flex-col justify-between gap-4 rounded-xl border border-[#25252A] bg-zinc-50 dark:bg-[#151518] p-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-zinc-200 dark:border-[#222227] pb-2.5">
                  <div className="flex items-center gap-2">
                    <Database aria-hidden="true" className="size-4 text-[#D4621A]" />
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">Target Queue Dossier</h2>
                  </div>
                  <span className="rounded border border-[#1A3D2C] bg-emerald-100 dark:bg-[#13281E] px-1.5 py-0.5 font-mono text-[9px] text-emerald-700 dark:text-[#4ADE80]">
                    Active Focus
                  </span>
                </div>
                <dl className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <dt className="text-[#71717A]">Queue Ref</dt>
                    <dd className="break-all text-right font-mono text-xs text-zinc-600 dark:text-[#A1A1AA]">
                      {selectedQueue?.id ?? "Awaiting queue selection"}
                    </dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <dt className="text-[#71717A]">Execution Stack</dt>
                    <dd className="text-right font-mono text-xs text-zinc-600 dark:text-[#A1A1AA]">
                      {selectedQueue ? "BullMQ · Redis" : "Awaiting worker telemetry"}
                    </dd>
                  </div>
                </dl>
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#71717A]">Memory Footprint</span>
                    <span className="font-mono text-zinc-600 dark:text-[#A1A1AA]">
                      {selectedQueue ? "Awaiting worker telemetry" : "0 MB · no worker connected"}
                    </span>
                  </div>
                  <div
                    aria-label="Memory footprint unavailable until a worker connects"
                    className="h-2 overflow-hidden rounded-full border border-zinc-300 bg-zinc-100 dark:border-[#2C2C32] dark:bg-[#1C1C20]"
                    role="img"
                  >
                    <div className="h-full w-0 bg-[#D4621A]" />
                  </div>
                </div>
                <div className="rounded-lg border border-[#27272C] bg-zinc-100 dark:bg-[#17171B] p-3">
                  <h3 className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#D4621A]">
                    <ShieldCheck aria-hidden="true" className="size-3.5" />
                    Ingestion Rule Guarantee (Section 11 &amp; 14)
                  </h3>
                  <p className="text-xs leading-4 text-zinc-600 dark:text-[#A1A1AA]">
                    Least-privilege processing; raw repository code must not execute in worker memory. Enforce isolated analysis, SHA-256 fingerprinting, and safe retry semantics.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-zinc-200 dark:border-[#222227] pt-3 font-mono text-[9px] text-[#71717A]">
                <span className="flex items-center gap-1">
                  <Check aria-hidden="true" className={`size-3 ${selectedQueue ? "text-emerald-700 dark:text-[#4ADE80]" : "text-[#71717A]"}`} />
                  {selectedQueue ? "Queue details loaded" : "Awaiting selection"}
                </span>
                <span>Policy Spec v1.3</span>
              </div>
            </section>

            <section className="flex flex-col gap-3 rounded-xl border border-[#25252A] bg-zinc-50 dark:bg-[#151518] p-4">
              <div className="flex items-center justify-between gap-2 border-b border-zinc-200 dark:border-[#222227] pb-2.5">
                <div className="flex items-center gap-2">
                  <Activity aria-hidden="true" className="size-4 text-[#D4621A]" />
                  <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">Live Telemetry &amp; Spikes</h2>
                </div>
                <span className="font-mono text-[9px] text-[#71717A]">
                  {selectedQueue ? "Awaiting events" : "Preview · awaiting data"}
                </span>
              </div>
              <div
                aria-label="Illustrative telemetry spike histogram; live measurements will appear when a worker connects"
                className="rounded-lg border border-[#25252A] bg-white dark:bg-[#121215] p-3"
              >
                <div className="mb-2 flex items-center justify-between text-[9px] font-mono text-[#71717A]">
                  <span>Throughput · last 6 hours</span>
                  <span>Peak view</span>
                </div>
                <div className="flex h-20 items-end justify-between gap-2 border-b border-zinc-200 dark:border-[#222227] pb-1.5">
                  {[36, 52, 72, 48, 32, 60].map((height, index) => (
                    <div className="flex h-full flex-1 items-end justify-center" key={height}>
                      <div
                        className={`w-5 max-w-full rounded-t-[2px] ${index === 2 ? "bg-[#E56218]" : "bg-[#D4621A]/60"}`}
                        style={{ height: `${height}px` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex justify-between gap-2 pt-1.5 text-[9px] font-mono text-[#71717A]">
                  <span>10:00</span>
                  <span>11:00</span>
                  <span className="text-[#D4621A]">12:00 peak</span>
                  <span>13:00</span>
                  <span>14:00</span>
                  <span>Now</span>
                </div>
                {!selectedQueue && (
                  <p className="mt-2 text-[9px] text-[#71717A]">
                    Illustrative preview only; no live telemetry is connected.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 border-y border-zinc-200 dark:border-[#222227] py-3 text-center sm:grid-cols-3">
                {[
                  ["Active Jobs", selectedQueue ? String(selectedQueue.active) : "0"],
                  ["Median Latency", selectedQueue ? `${selectedQueue.latency}ms` : "0ms"],
                  ["Retriable", selectedQueue ? String(selectedQueue.retries) : "0"],
                ].map(([label, value]) => (
                  <div key={label}>
                    <span className="block text-[9px] uppercase text-[#71717A]">{label}</span>
                    <span className="font-mono text-sm font-semibold text-zinc-600 dark:text-[#A1A1AA]">
                      {value}
                    </span>
                  </div>
                ))}
              </div>
              <div
                aria-label="Worker event stream"
                className="min-h-20 overflow-x-auto rounded-lg border border-[#25252A] bg-white dark:bg-[#121215] p-2 font-mono text-xs text-zinc-600 dark:text-[#A1A1AA]"
              >
                <p className="mb-1 text-[#71717A]">{"//"} Event stream · awaiting connection</p>
                <p className="whitespace-nowrap text-emerald-700 dark:text-[#4ADE80]">
                  {">"} [bullmq:job_completed] awaiting live payload
                </p>
                <p className="mt-1 whitespace-nowrap">
                  {">"} [bullmq:quota_check] awaiting live payload
                </p>
              </div>
            </section>

            <section className="flex flex-col justify-between gap-3 rounded-xl border border-[#25252A] bg-zinc-50 dark:bg-[#151518] p-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 dark:border-[#222227] pb-2.5">
                  <div className="flex items-center gap-2">
                    <Code2 aria-hidden="true" className="size-4 text-[#D4621A]" />
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                      Forensic Operations &amp; Retry
                    </h2>
                  </div>
                  <span className="font-mono text-[9px] text-zinc-600 dark:text-[#A1A1AA]">ISO-27001 Audited</span>
                </div>
                <div>
                  <label
                    className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]"
                    htmlFor="telemetry-justification"
                  >
                    <span>Audit Justification Note</span>
                    <span className="text-[#71717A]">Required for execution</span>
                  </label>
                  <textarea
                    className="min-h-24 w-full resize-y rounded-lg border border-[#27272C] bg-zinc-50 dark:bg-[#161619] p-2.5 text-xs text-zinc-950 dark:text-white outline-none placeholder:text-[#71717A] focus:border-[#D4621A] disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={!selectedQueue}
                    id="telemetry-justification"
                    onChange={(event) => setJustification(event.target.value)}
                    placeholder="Provide a reason for queue operations or safe retry..."
                    required
                    value={justification}
                  />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-zinc-50 px-2 text-xs font-medium text-zinc-900 disabled:cursor-not-allowed disabled:opacity-75 dark:border-[#34343B] dark:bg-[#161619] dark:text-[#A1A1AA]"
                    disabled={!selectedQueue || !justification.trim()}
                    type="button"
                  >
                    <PauseCircle aria-hidden="true" className="size-3.5" />
                    Pause Queue
                  </button>
                  <button
                    className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-zinc-50 px-2 text-xs font-medium text-zinc-900 disabled:cursor-not-allowed disabled:opacity-75 dark:border-[#34343B] dark:bg-[#161619] dark:text-[#A1A1AA]"
                    disabled={!selectedQueue || !justification.trim()}
                    type="button"
                  >
                    <XCircle aria-hidden="true" className="size-3.5" />
                    Flush DLQ Cache
                  </button>
                </div>
              </div>
              <button
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-[#D4621A] px-3 text-center text-xs font-semibold text-zinc-950 transition-colors hover:bg-[#BF5313] disabled:cursor-not-allowed disabled:opacity-75 dark:border-[#9A4517] dark:text-white"
                disabled={!selectedQueue || !justification.trim()}
                type="button"
              >
                <Play aria-hidden="true" className="size-3.5" />
                Commit Telemetry Action &amp; Retry Safe Job
              </button>
            </section>
          </section>
        </main>

        <footer className="mt-auto flex flex-col gap-2 border-t border-[#1C1C20] px-4 py-4 text-xs text-[#71717A] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <span className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-[#71717A]" />
            TalentGraph governance shell · Worker telemetry actions are audited
          </span>
          <span className="flex items-center gap-1.5">
            <Code2 aria-hidden="true" className="size-3.5" />
            Need cluster diagnostics? Contact platform DevOps
          </span>
        </footer>
      </div>
    </div>
  );
}
