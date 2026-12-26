"use client";

import { useEffect, useMemo, useState } from "react";
import { downloadCsv } from "@/lib/csv";
import {
  AlertTriangle,
  ArrowDownToLine,
  Ban,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileSearch,
  Fingerprint,
  Maximize2,
  Mic,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  useAdminIntegrityAudits,
  useAdminUpdateAssessmentBan,
} from "@/hooks";
import type {
  IntegrityAuditAudioSnapshot,
  IntegrityAuditItem,
  IntegrityAuditSnapshot,
  IntegrityReviewVerdict,
} from "@/types";

interface NormalizedSnapshotItem {
  id: string;
  url: string | null;
  elapsedSecs: number | null;
  timestamp: string | null;
}

interface NormalizedAudioItem {
  id: string;
  url: string | null;
  durationSecs: number | null;
  elapsedSecs: number | null;
  timestamp: string | null;
}

function formatElapsedMmSs(seconds?: number | null): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return "—";
  }
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function extractSnapshots(
  audit: IntegrityAuditItem | null,
): NormalizedSnapshotItem[] {
  if (!audit) return [];
  const byId = new Map<string, NormalizedSnapshotItem>();

  const register = (snap?: IntegrityAuditSnapshot | null) => {
    if (!snap?.id || byId.has(snap.id)) return;
    const rawUrl = snap.imageUrl ?? snap.url ?? "";
    const url = rawUrl.trim() || null;
    byId.set(snap.id, {
      id: snap.id,
      url,
      elapsedSecs: snap.elapsedSecs ?? null,
      timestamp: snap.timestamp ?? null,
    });
  };

  for (const snap of audit.snapshots ?? []) register(snap);
  for (const snap of audit.proctoring?.snapshots ?? []) register(snap);
  for (const flag of audit.integrityFlags ?? []) register(flag.snapshot);
  for (const flag of audit.proctoring?.integrityFlags ?? []) {
    register(flag.snapshot);
  }

  return Array.from(byId.values());
}

function extractAudioClips(
  audit: IntegrityAuditItem | null,
): NormalizedAudioItem[] {
  if (!audit) return [];
  const byId = new Map<string, NormalizedAudioItem>();

  const register = (clip?: IntegrityAuditAudioSnapshot | null) => {
    if (!clip?.id || byId.has(clip.id)) return;
    const rawUrl = clip.audioUrl ?? clip.url ?? "";
    const url = rawUrl.trim() || null;
    byId.set(clip.id, {
      id: clip.id,
      url,
      durationSecs: clip.durationSecs ?? null,
      elapsedSecs: clip.elapsedSecs ?? null,
      timestamp: clip.timestamp ?? null,
    });
  };

  for (const clip of audit.audioSnapshots ?? []) register(clip);
  for (const clip of audit.proctoring?.audioSnapshots ?? []) register(clip);
  for (const flag of audit.integrityFlags ?? []) register(flag.audioSnapshot);
  for (const flag of audit.proctoring?.integrityFlags ?? []) {
    register(flag.audioSnapshot);
  }

  return Array.from(byId.values());
}

type VerdictTab = IntegrityReviewVerdict | "ALL";

function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function initials(name?: string | null): string {
  if (!name) return "—";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function verdictBadgeClasses(verdict: IntegrityReviewVerdict): string {
  if (verdict === "NO_VIOLATION") {
    return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";
  }
  if (verdict === "CONFIRMED_VIOLATION") {
    return "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300";
  }
  return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300";
}

export default function IntegrityCasesPage() {
  const [verdictTab, setVerdictTab] = useState<VerdictTab>("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [justification, setJustification] = useState("");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [failedImageIds, setFailedImageIds] = useState<Record<string, true>>(
    {},
  );
  const [failedAudioIds, setFailedAudioIds] = useState<Record<string, true>>(
    {},
  );

  const auditsQuery = useAdminIntegrityAudits({
    verdict: verdictTab === "ALL" ? undefined : verdictTab,
    page,
    limit: 20,
  });

  const pendingCountQuery = useAdminIntegrityAudits({
    verdict: "PENDING",
    limit: 1,
  });
  const confirmedCountQuery = useAdminIntegrityAudits({
    verdict: "CONFIRMED_VIOLATION",
    limit: 1,
  });

  const banMutation = useAdminUpdateAssessmentBan();

  const audits = useMemo(
    () => auditsQuery.data?.data?.audits ?? [],
    [auditsQuery.data?.data?.audits],
  );
  const bannedCandidatesCount =
    auditsQuery.data?.data?.summary?.bannedCandidatesCount ?? 0;
  const meta = auditsQuery.data?.meta;
  const totalPages = meta?.totalPages ?? 1;

  const filteredAudits = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return audits;
    return audits.filter((item) => {
      const candidate = item.application.candidate.name.toLowerCase();
      const email = item.application.candidate.user.email.toLowerCase();
      const jobTitle = item.application.job.title.toLowerCase();
      const company = item.application.job.company.name.toLowerCase();
      return (
        candidate.includes(q) ||
        email.includes(q) ||
        jobTitle.includes(q) ||
        company.includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [audits, searchTerm]);

  const selectedCase: IntegrityAuditItem | null = useMemo(() => {
    if (selectedId) {
      const match = filteredAudits.find((item) => item.id === selectedId);
      if (match) return match;
    }
    return filteredAudits[0] ?? null;
  }, [filteredAudits, selectedId]);

  const snapshots = useMemo(
    () => extractSnapshots(selectedCase),
    [selectedCase],
  );
  const audioClips = useMemo(
    () => extractAudioClips(selectedCase),
    [selectedCase],
  );
  const lightboxSnapshot =
    lightboxIndex !== null ? (snapshots[lightboxIndex] ?? null) : null;

  useEffect(() => {
    if (lightboxIndex === null) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setLightboxIndex(null);
      } else if (event.key === "ArrowLeft" && snapshots.length > 1) {
        event.preventDefault();
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + snapshots.length) % snapshots.length,
        );
      } else if (event.key === "ArrowRight" && snapshots.length > 1) {
        event.preventDefault();
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % snapshots.length,
        );
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [lightboxIndex, snapshots.length]);

  const handleSelectCase = (id: string) => {
    setSelectedId(id);
    setJustification("");
    setLightboxIndex(null);
    setFailedImageIds({});
    setFailedAudioIds({});
  };

  const handleToggleBan = (nextBanned: boolean) => {
    if (!selectedCase || justification.trim().length < 5) return;
    banMutation.mutate(
      {
        userId: selectedCase.application.candidate.user.id,
        payload: {
          isAssessmentBanned: nextBanned,
          reason: justification.trim(),
        },
      },
      {
        onSuccess: () => {
          setJustification("");
        },
      },
    );
  };

  const downloadAudit = () => {
    const rows = [
      [
        "Audit ID",
        "Candidate",
        "Email",
        "Job",
        "Company",
        "Flags",
        "Snapshots",
        "Audio Snapshots",
        "Verdict",
        "Assessment Banned",
      ],
      ...filteredAudits.map((item) => [
        item.id,
        item.application.candidate.name,
        item.application.candidate.user.email,
        item.application.job.title,
        item.application.job.company.name,
        String(item._count.integrityFlags),
        String(item._count.snapshots),
        String(item._count.audioSnapshots),
        item.reviewVerdict,
        String(item.application.candidate.user.isAssessmentBanned),
      ]),
    ];
    downloadCsv(
      `talentgraph-integrity-audits-${verdictTab.toLowerCase()}.csv`,
      rows,
    );
  };

  const metrics = [
    {
      label: "Total audits (filtered)",
      value: String(meta?.total ?? audits.length),
      detail: "Assessment sessions returned",
      icon: FileSearch,
      tone: "text-[#D4621A]",
    },
    {
      label: "Pending review",
      value: String(pendingCountQuery.data?.meta?.total ?? 0),
      detail: "Awaiting integrity review",
      icon: Clock3,
      tone: "text-amber-600 dark:text-amber-400",
    },
    {
      label: "Confirmed violations",
      value: String(confirmedCountQuery.data?.meta?.total ?? 0),
      detail: "Verified integrity breaches",
      icon: ShieldAlert,
      tone: "text-rose-600 dark:text-rose-400",
    },
    {
      label: "Banned candidates",
      value: String(bannedCandidatesCount),
      detail: "Active assessment bans",
      icon: Ban,
      tone: "text-rose-600 dark:text-rose-400",
    },
  ];

  const isCandidateBanned =
    selectedCase?.application.candidate.user.isAssessmentBanned ?? false;

  return (
    <div className="min-w-0 w-full space-y-6 overflow-x-clip font-sans text-[#090D16] dark:text-[#D4D4D8]">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5 dark:border-white/[0.08]">
        <div>
          <div className="mb-1 flex items-center gap-2 font-mono text-xs tracking-wider text-slate-500 dark:text-[#71717A]">
            <span>ADMIN</span>
            <span>/</span>
            <span className="font-semibold text-[#D4621A]">
              INTEGRITY AUDITS
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
            Assessment Integrity Audit Queue
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            aria-label="Refresh integrity audits"
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={() => void auditsQuery.refetch()}
            title="Refresh audits"
            type="button"
          >
            <RefreshCw
              aria-hidden="true"
              className={`size-4 ${auditsQuery.isFetching ? "animate-spin" : ""}`}
            />
          </button>
          <button
            aria-label="Download integrity audit CSV"
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={downloadAudit}
            title="Download audit CSV"
            type="button"
          >
            <ArrowDownToLine aria-hidden="true" className="size-4" />
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1600px] min-w-0 flex-1 flex-col gap-5">
        <section
          aria-label="Integrity audit metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          {metrics.map(({ label, value, detail, icon: Icon, tone }) => (
            <article
              className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]"
              key={label}
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs text-zinc-600 dark:text-[#A1A1AA]">
                  {label}
                </p>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                  <Icon aria-hidden="true" className={`size-4 ${tone}`} />
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                {value}
              </p>
              <p className="mt-3 border-t border-zinc-200 pt-3 text-xs text-[#71717A] dark:border-[#222227]">
                {detail}
              </p>
            </article>
          ))}
        </section>

        <section
          aria-label="Integrity case audit queue"
          className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]"
        >
          <div className="flex flex-col gap-3 border-b border-zinc-200 px-3 py-3 dark:border-[#222227] lg:flex-row lg:items-center lg:justify-between lg:px-4">
            <div
              aria-label="Filter integrity cases"
              className="flex max-w-full gap-1 overflow-x-auto py-0.5"
              role="tablist"
            >
              {(
                [
                  { id: "ALL", label: "All audits" },
                  { id: "PENDING", label: "Pending review" },
                  { id: "NO_VIOLATION", label: "No violation" },
                  { id: "CONFIRMED_VIOLATION", label: "Confirmed violation" },
                ] as const
              ).map(({ id, label }) => (
                <button
                  aria-selected={verdictTab === id}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${
                    verdictTab === id
                      ? "bg-[#D4621A] font-semibold text-[#18181B]"
                      : "text-slate-600 hover:bg-slate-100 hover:text-[#090D16] dark:text-[#A1A1AA] dark:hover:bg-[#1A1A1E] dark:hover:text-white"
                  }`}
                  key={id}
                  onClick={() => {
                    setVerdictTab(id);
                    setPage(1);
                  }}
                  role="tab"
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
              <label className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
                <Search
                  aria-hidden="true"
                  className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#71717A]"
                />
                <input
                  aria-label="Search integrity cases"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-zinc-50 py-2 pl-8 pr-3 text-xs text-zinc-950 outline-none placeholder:text-[#71717A] focus:border-[#D4621A] focus:ring-1 focus:ring-[#D4621A] dark:border-white/[0.08] dark:bg-[#161619] dark:text-white"
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Search candidate, email, job, company"
                  type="search"
                  value={searchTerm}
                />
              </label>
              <button
                className="h-9 rounded-lg border border-slate-200 bg-zinc-50 px-3 text-xs text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
                onClick={() => {
                  setVerdictTab("ALL");
                  setSearchTerm("");
                  setPage(1);
                }}
                type="button"
              >
                Reset
              </button>
            </div>
          </div>

          <div className="w-full min-w-0 overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
              <thead className="bg-white/70 text-xs uppercase tracking-wider text-[#71717A] dark:bg-[#121215]/70">
                <tr className="border-b border-zinc-200 dark:border-[#222227]">
                  <th className="px-4 py-3 font-semibold">Audit &amp; Score</th>
                  <th className="px-4 py-3 font-semibold">Candidate</th>
                  <th className="px-4 py-3 font-semibold">Role &amp; Company</th>
                  <th className="px-4 py-3 font-semibold">Telemetry Counts</th>
                  <th className="px-4 py-3 font-semibold">Review Verdict</th>
                  <th className="px-4 py-3 font-semibold">Ban Standing</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Inspect
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#222227]">
                {auditsQuery.isLoading ? (
                  <tr>
                    <td className="px-4 py-12 text-center text-xs text-[#71717A]" colSpan={7}>
                      Loading integrity audit records...
                    </td>
                  </tr>
                ) : auditsQuery.isError ? (
                  <tr>
                    <td className="px-4 py-12 text-center text-xs text-rose-700 dark:text-rose-300" colSpan={7}>
                      Could not load assessment integrity audits.
                    </td>
                  </tr>
                ) : filteredAudits.length === 0 ? (
                  <tr>
                    <td className="px-4 py-16 text-center" colSpan={7}>
                      <div className="mx-auto flex max-w-md flex-col items-center">
                        <span className="mb-3 flex size-11 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#A1A1AA]">
                          <FileSearch aria-hidden="true" className="size-5" />
                        </span>
                        <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                          {audits.length === 0
                            ? "No integrity audit sessions found"
                            : "No cases match your search filter"}
                        </h2>
                        <p className="mt-1 text-xs leading-5 text-[#71717A]">
                          {audits.length === 0
                            ? "Completed and flagged candidate assessments will appear here."
                            : "Try clearing the search query or switching tabs."}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredAudits.map((item) => (
                    <tr
                      aria-selected={selectedCase?.id === item.id}
                      className={`cursor-pointer hover:bg-slate-100 dark:hover:bg-[#1A1A1E] ${
                        selectedCase?.id === item.id
                          ? "border-l-2 border-l-[#D4621A] bg-orange-50/50 dark:bg-[#252528]"
                          : ""
                      }`}
                      key={item.id}
                      onClick={() => handleSelectCase(item.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          handleSelectCase(item.id);
                        }
                      }}
                      tabIndex={0}
                    >
                      <td className="px-4 py-3.5 font-mono">
                        <span className="block font-semibold text-zinc-950 dark:text-white">
                          {item.id.slice(0, 10)}…
                        </span>
                        <span className="text-xs text-[#71717A]">
                          Score: {item.totalScore} · {item.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="block font-medium text-zinc-950 dark:text-white">
                          {item.application.candidate.name}
                        </span>
                        <span className="font-mono text-xs text-zinc-600 dark:text-[#A1A1AA]">
                          {item.application.candidate.user.email}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="block text-zinc-950 dark:text-white">
                          {item.application.job.title}
                        </span>
                        <span className="text-xs text-[#71717A]">
                          {item.application.job.company.name}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono">
                        <span className="text-amber-700 dark:text-[#E5933A]">
                          {item._count.integrityFlags} flags
                        </span>
                        <span className="ml-2 text-zinc-600 dark:text-[#A1A1AA]">
                          · {item._count.snapshots} cam · {item._count.audioSnapshots} audio
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${verdictBadgeClasses(
                            item.reviewVerdict,
                          )}`}
                        >
                          {item.reviewVerdict}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        {item.application.candidate.user.isAssessmentBanned ? (
                          <span className="rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                            BANNED
                          </span>
                        ) : (
                          <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                            ACTIVE
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          aria-label={`Inspect audit ${item.id}`}
                          className="inline-flex size-8 items-center justify-center rounded border border-zinc-200 bg-white text-zinc-950 hover:border-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-white"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleSelectCase(item.id);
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

          <div className="flex flex-col gap-2 border-t border-zinc-200 px-4 py-3 text-xs text-[#71717A] dark:border-[#222227] sm:flex-row sm:items-center sm:justify-between">
            <span>
              Showing {filteredAudits.length} of {meta?.total ?? audits.length}{" "}
              audit records
            </span>
            {totalPages > 1 ? (
              <div className="flex items-center gap-2">
                <button
                  className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-50 dark:border-white/[0.08]"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  type="button"
                >
                  Previous
                </button>
                <span className="font-mono">
                  Page {page} / {totalPages}
                </span>
                <button
                  className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-50 dark:border-white/[0.08]"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  type="button"
                >
                  Next
                </button>
              </div>
            ) : (
              <span className="font-mono">
                Assessment integrity audit records
              </span>
            )}
          </div>
        </section>

        <section
          aria-labelledby="case-inspector-heading"
          className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-100 px-4 py-3 dark:border-[#222227] dark:bg-[#17171B]">
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-[#D4621A]">
                Forensic Audit Inspector &amp; Ban Override
              </p>
              <h2
                className="mt-0.5 text-sm font-semibold text-zinc-950 dark:text-white"
                id="case-inspector-heading"
              >
                Case Inspector
              </h2>
            </div>
            {selectedCase ? (
              <span className="font-mono text-xs text-zinc-600 dark:text-[#A1A1AA]">
                {selectedCase.id}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs text-[#71717A]">
                <ShieldCheck aria-hidden="true" className="size-3.5" />
                No case selected
              </span>
            )}
          </div>

          <div className="grid min-w-0 grid-cols-1 divide-y divide-slate-200 dark:divide-[#222227] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            <section className="flex flex-col gap-4 p-4">
              <h3 className="flex items-center gap-2 border-b border-zinc-200 pb-2 text-xs font-semibold uppercase tracking-wider text-[#71717A] dark:border-[#222227]">
                <Users aria-hidden="true" className="size-3.5" />
                Candidate &amp; Assessment Provenance
              </h3>
              <div className="rounded-lg border border-slate-200 bg-zinc-100 p-3 dark:border-white/[0.08] dark:bg-[#17171B]">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-lg border border-zinc-200 bg-white text-sm font-bold text-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                    {selectedCase
                      ? initials(selectedCase.application.candidate.name)
                      : "—"}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-zinc-950 dark:text-white">
                      {selectedCase?.application.candidate.name ??
                        "No candidate selected"}
                    </p>
                    <p className="truncate font-mono text-xs text-[#71717A]">
                      {selectedCase?.application.candidate.user.email ??
                        "Select an audit row above"}
                    </p>
                  </div>
                </div>
                <dl className="mt-4 space-y-2 border-t border-zinc-200 pt-3 text-xs dark:border-[#222227]">
                  {(
                    [
                      [
                        "Target role",
                        selectedCase?.application.job.title ?? "—",
                      ],
                      [
                        "Company",
                        selectedCase?.application.job.company.name ?? "—",
                      ],
                      [
                        "Started at",
                        formatDateTime(selectedCase?.startedAt),
                      ],
                      [
                        "Completed at",
                        formatDateTime(selectedCase?.completedAt),
                      ],
                      [
                        "Total score",
                        selectedCase ? String(selectedCase.totalScore) : "—",
                      ],
                    ] as const
                  ).map(([label, value]) => (
                    <div
                      className="flex flex-wrap justify-between gap-2"
                      key={label}
                    >
                      <dt className="text-[#71717A]">{label}</dt>
                      <dd className="text-right font-medium text-zinc-800 dark:text-[#D4D4D8]">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div className="mt-auto rounded-lg border border-slate-200 border-l-2 border-l-[#D4621A] bg-zinc-100 p-3 dark:border-white/[0.08] dark:bg-[#17171B]">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#D4621A]">
                  <ShieldCheck aria-hidden="true" className="size-3.5" />
                  Governance Guardrail
                </h4>
                <p className="mt-1 text-xs leading-4 text-zinc-600 dark:text-[#A1A1AA]">
                  Automated signals support human review; account-wide
                  assessment bans require an authorized administrator rationale.
                </p>
              </div>
            </section>

            <section className="min-w-0 space-y-4 p-4">
              <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-2 dark:border-[#222227]">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                  <Camera aria-hidden="true" className="size-3.5" />
                  Recorded Proctoring Telemetry Counts
                </h3>
                <span className="font-mono text-xs text-[#71717A]">
                  {selectedCase?.reviewVerdict ?? "No selection"}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-center dark:border-white/[0.08] dark:bg-[#17171B]">
                  <span className="block font-mono text-[10px] uppercase text-slate-500 dark:text-zinc-400">
                    Flags
                  </span>
                  <span className="mt-1 block font-mono text-lg font-bold text-[#090D16] dark:text-white">
                    {selectedCase?._count.integrityFlags ?? 0}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-center dark:border-white/[0.08] dark:bg-[#17171B]">
                  <span className="block font-mono text-[10px] uppercase text-slate-500 dark:text-zinc-400">
                    Camera Frames
                  </span>
                  <span className="mt-1 block font-mono text-lg font-bold text-[#090D16] dark:text-white">
                    {selectedCase?._count.snapshots ?? 0}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-center dark:border-white/[0.08] dark:bg-[#17171B]">
                  <span className="flex items-center justify-center gap-1 font-mono text-[10px] uppercase text-slate-500 dark:text-zinc-400">
                    <Mic aria-hidden="true" className="size-3" />
                    Audio Clips
                  </span>
                  <span className="mt-1 block font-mono text-lg font-bold text-[#090D16] dark:text-white">
                    {selectedCase?._count.audioSnapshots ?? 0}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#090D16] dark:text-white">
                    <Camera
                      aria-hidden="true"
                      className="size-3.5 text-[#D4621A]"
                    />
                    Camera Snapshots
                  </h4>
                  <span className="rounded border border-slate-200 bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:border-white/[0.08] dark:bg-[#17171B] dark:text-zinc-400">
                    {snapshots.length > 0
                      ? `${snapshots.length} frames`
                      : `${selectedCase?._count.snapshots ?? 0} recorded`}
                  </span>
                </div>

                {snapshots.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {snapshots.map((snap, index) => {
                      const canDisplay =
                        Boolean(snap.url) && !failedImageIds[snap.id];
                      return (
                        <div
                          className="min-w-0 rounded-lg border border-slate-200 bg-[#F8FAFC] p-1.5 dark:border-white/[0.08] dark:bg-[#17171B]"
                          key={snap.id}
                        >
                          {canDisplay ? (
                            <button
                              aria-label={`Enlarge camera snapshot #${index + 1}`}
                              className="group relative block aspect-video w-full overflow-hidden rounded border border-slate-200 bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:border-white/[0.08] dark:bg-[#0B0C0E]"
                              onClick={() => setLightboxIndex(index)}
                              type="button"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                alt={`Camera snapshot #${index + 1} at ${formatElapsedMmSs(snap.elapsedSecs)}`}
                                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                loading="lazy"
                                onError={() =>
                                  setFailedImageIds((prev) => ({
                                    ...prev,
                                    [snap.id]: true,
                                  }))
                                }
                                src={snap.url ?? undefined}
                              />
                              <span className="absolute left-1 top-1 rounded bg-black/75 px-1 py-0.5 font-mono text-[9px] font-semibold text-white">
                                #{index + 1}
                              </span>
                              <span className="absolute bottom-1 right-1 rounded bg-black/75 p-0.5 text-white opacity-90 transition-opacity group-hover:opacity-100">
                                <Maximize2
                                  aria-hidden="true"
                                  className="size-2.5"
                                />
                              </span>
                            </button>
                          ) : (
                            <div className="flex aspect-video w-full flex-col items-center justify-center rounded border border-dashed border-slate-300 bg-white px-2 text-center dark:border-white/15 dark:bg-[#0B0C0E]">
                              <Camera
                                aria-hidden="true"
                                className="size-4 text-slate-400 dark:text-zinc-500"
                              />
                              <span className="mt-1 text-[10px] font-medium text-slate-600 dark:text-zinc-400">
                                Frame #{index + 1} unavailable
                              </span>
                            </div>
                          )}
                          <div className="mt-1 flex items-center justify-between gap-1 font-mono text-[10px] text-slate-600 dark:text-zinc-400">
                            <span>{formatElapsedMmSs(snap.elapsedSecs)}</span>
                            <span className="truncate">
                              {formatDateTime(snap.timestamp)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (selectedCase?._count.snapshots ?? 0) === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 bg-[#F8FAFC] px-3 py-2.5 text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#17171B] dark:text-zinc-400">
                    No camera snapshots recorded for this attempt.
                  </p>
                ) : null}
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#090D16] dark:text-white">
                    <Mic
                      aria-hidden="true"
                      className="size-3.5 text-[#D4621A]"
                    />
                    Audio Clips
                  </h4>
                  <span className="rounded border border-slate-200 bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:border-white/[0.08] dark:bg-[#17171B] dark:text-zinc-400">
                    {audioClips.length > 0
                      ? `${audioClips.length} clips`
                      : `${selectedCase?._count.audioSnapshots ?? 0} recorded`}
                  </span>
                </div>

                {audioClips.length > 0 ? (
                  <div className="space-y-2">
                    {audioClips.map((clip, index) => {
                      const canPlay =
                        Boolean(clip.url) && !failedAudioIds[clip.id];
                      return (
                        <article
                          className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5 dark:border-white/[0.08] dark:bg-[#17171B]"
                          key={clip.id}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                            <span className="font-mono font-semibold text-[#090D16] dark:text-white">
                              Clip #{index + 1}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-slate-600 dark:text-zinc-400">
                              {(clip.elapsedSecs !== null ||
                                clip.durationSecs !== null) && (
                                <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
                                  {formatElapsedMmSs(clip.elapsedSecs)}
                                  {clip.durationSecs !== null
                                    ? ` · ${clip.durationSecs}s`
                                    : ""}
                                </span>
                              )}
                              <span>{formatDateTime(clip.timestamp)}</span>
                            </div>
                          </div>
                          {canPlay ? (
                            <audio
                              aria-label={`Audio clip #${index + 1}`}
                              className="mt-2 w-full max-w-full"
                              controls
                              onError={() =>
                                setFailedAudioIds((prev) => ({
                                  ...prev,
                                  [clip.id]: true,
                                }))
                              }
                              preload="metadata"
                              src={clip.url ?? undefined}
                            />
                          ) : (
                            <p className="mt-2 rounded border border-dashed border-slate-300 bg-white px-2.5 py-2 text-[11px] text-slate-600 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-zinc-400">
                              Audio clip unavailable — media URL missing or
                              failed to load.
                            </p>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ) : (selectedCase?._count.audioSnapshots ?? 0) === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 bg-[#F8FAFC] px-3 py-2.5 text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#17171B] dark:text-zinc-400">
                    No audio clips recorded for this attempt.
                  </p>
                ) : null}
              </div>

              {(!selectedCase ||
                (selectedCase._count.snapshots > 0 && snapshots.length === 0) ||
                (selectedCase._count.audioSnapshots > 0 &&
                  audioClips.length === 0)) && (
                <div className="rounded-lg border border-dashed border-slate-200 bg-[#F8FAFC] p-3.5 text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#17171B] dark:text-zinc-400">
                  <p className="font-semibold text-[#090D16] dark:text-white">
                    Media artifacts &amp; admin verdict API status
                  </p>
                  <p className="mt-1 leading-relaxed">
                    The admin integrity audit endpoint currently returns
                    aggregate flag/snapshot/audio counts and candidate ban
                    state. Signed media URLs and standalone admin verdict
                    overrides are not exposed by the backend admin API yet.
                  </p>
                </div>
              )}
            </section>

            <section className="flex min-w-0 flex-col gap-3 p-4">
              <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-2 dark:border-[#222227]">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                  <Fingerprint aria-hidden="true" className="size-3.5" />
                  Candidate Assessment Ban Control
                </h3>
                {selectedCase && (
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      isCandidateBanned
                        ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                        : "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                    }`}
                  >
                    {isCandidateBanned ? "BANNED" : "NOT BANNED"}
                  </span>
                )}
              </div>

              <div>
                <label
                  className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]"
                  htmlFor="integrity-justification"
                >
                  <span>Mandatory Audit Justification (min 5 chars)</span>
                  <span className="font-mono text-[#71717A]">
                    POST /admin/users/:id/assessment-ban
                  </span>
                </label>
                <textarea
                  className="min-h-24 w-full resize-y rounded-lg border border-slate-200 bg-zinc-50 p-2.5 text-xs text-zinc-950 outline-none placeholder:text-[#71717A] focus:border-[#D4621A] disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white"
                  disabled={!selectedCase || banMutation.isPending}
                  id="integrity-justification"
                  onChange={(event) => setJustification(event.target.value)}
                  placeholder="Enter reason for applying or lifting the candidate's assessment ban..."
                  value={justification}
                />
              </div>

              <div className="mt-auto grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                  disabled={
                    !selectedCase ||
                    !isCandidateBanned ||
                    justification.trim().length < 5 ||
                    banMutation.isPending
                  }
                  onClick={() => handleToggleBan(false)}
                  type="button"
                >
                  <CheckCircle2 aria-hidden="true" className="size-3.5" />
                  Lift Assessment Ban
                </button>
                <button
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#482026] dark:bg-[#2E181D] dark:text-[#F87171] dark:hover:bg-[#3D1D24]"
                  disabled={
                    !selectedCase ||
                    isCandidateBanned ||
                    justification.trim().length < 5 ||
                    banMutation.isPending
                  }
                  onClick={() => handleToggleBan(true)}
                  type="button"
                >
                  <Ban aria-hidden="true" className="size-3.5 shrink-0" />
                  {banMutation.isPending
                    ? "Updating..."
                    : "Trigger Assessment Ban"}
                </button>
              </div>
            </section>
          </div>
        </section>
      </div>

      {lightboxSnapshot && lightboxIndex !== null && (
        <div
          aria-labelledby="admin-snapshot-lightbox-title"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-[1px]"
          onClick={() => setLightboxIndex(null)}
          role="dialog"
        >
          <div
            className="flex max-h-[90svh] w-[calc(100vw-24px)] max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-[#090D16] shadow-2xl dark:border-white/[0.1] dark:bg-[#121417] dark:text-white"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-white/[0.08]">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  className="text-sm font-semibold"
                  id="admin-snapshot-lightbox-title"
                >
                  Snapshot #{lightboxIndex + 1} of {snapshots.length}
                </h3>
                <span className="rounded border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-mono text-xs text-slate-700 dark:border-white/[0.08] dark:bg-[#17171B] dark:text-zinc-300">
                  {formatElapsedMmSs(lightboxSnapshot.elapsedSecs)}
                </span>
                <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                  {formatDateTime(lightboxSnapshot.timestamp)}
                </span>
              </div>
              <button
                aria-label="Close snapshot preview"
                className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#17171B] dark:text-white dark:hover:bg-[#202024]"
                onClick={() => setLightboxIndex(null)}
                type="button"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-black/90 p-3">
              {lightboxSnapshot.url && !failedImageIds[lightboxSnapshot.id] ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  alt={`Full-size snapshot #${lightboxIndex + 1} at ${formatElapsedMmSs(lightboxSnapshot.elapsedSecs)}`}
                  className="max-h-[68vh] w-auto max-w-full rounded object-contain"
                  onError={() =>
                    setFailedImageIds((prev) => ({
                      ...prev,
                      [lightboxSnapshot.id]: true,
                    }))
                  }
                  src={lightboxSnapshot.url}
                />
              ) : (
                <div className="flex flex-col items-center gap-2 py-12 text-center text-zinc-300">
                  <Camera aria-hidden="true" className="size-7 text-zinc-500" />
                  <p className="text-xs">
                    Snapshot media URL is missing or failed to load.
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 dark:border-white/[0.08]">
              <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                ID: {lightboxSnapshot.id}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {snapshots.length > 1 && (
                  <>
                    <button
                      aria-label="Previous snapshot"
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 text-xs font-medium text-[#090D16] hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#17171B] dark:text-white dark:hover:bg-[#202024]"
                      onClick={() =>
                        setLightboxIndex(
                          (lightboxIndex - 1 + snapshots.length) %
                            snapshots.length,
                        )
                      }
                      type="button"
                    >
                      <ChevronLeft aria-hidden="true" className="size-3.5" />
                      Prev
                    </button>
                    <button
                      aria-label="Next snapshot"
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 text-xs font-medium text-[#090D16] hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#17171B] dark:text-white dark:hover:bg-[#202024]"
                      onClick={() =>
                        setLightboxIndex((lightboxIndex + 1) % snapshots.length)
                      }
                      type="button"
                    >
                      Next
                      <ChevronRight aria-hidden="true" className="size-3.5" />
                    </button>
                  </>
                )}
                <button
                  className="inline-flex min-h-9 items-center rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 text-xs font-medium text-[#090D16] hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#17171B] dark:text-white dark:hover:bg-[#202024]"
                  onClick={() => setLightboxIndex(null)}
                  type="button"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <footer className="mt-auto flex flex-col gap-2 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-white/[0.08] dark:text-[#71717A] sm:flex-row sm:items-center sm:justify-between">
        <span className="flex items-center gap-2">
          <span className="size-1.5 rounded-full bg-emerald-500 dark:bg-[#4ADE80]" />
          TalentGraph governance workspace
        </span>
        <span className="flex items-center gap-1.5">
          <AlertTriangle aria-hidden="true" className="size-3.5" />
          Integrity ban actions require human justification
        </span>
      </footer>
    </div>
  );
}
