"use client";

import {
  AlertTriangle,
  Building2,
  CalendarClock,
  Flag,
  Maximize2,
  Mic,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type {
  CandidateIntegrityHistory,
  CandidateIntegritySummary,
  IntegrityReviewVerdict,
} from "@/types";

const FLAG_TYPE_LABELS: Record<string, string> = {
  SUSPICIOUS_SNAPSHOT: "Suspicious Snapshot",
  MULTIPLE_FACES: "Multiple Faces Detected",
  LOOKING_AWAY: "Looking Away Repeatedly",
  SUSPICIOUS_AUDIO: "Suspicious Audio",
  BACKGROUND_VOICE: "Background Voice Detected",
  TAB_OR_APP_SWITCH: "Tab or App Switch",
  OTHER: "Other Integrity Concern",
};

const VERDICT_BADGES: Record<
  IntegrityReviewVerdict,
  { label: string; className: string }
> = {
  PENDING: {
    label: "Pending Review",
    className:
      "border-amber-300/80 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200",
  },
  NO_VIOLATION: {
    label: "No Violation",
    className:
      "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]",
  },
  CONFIRMED_VIOLATION: {
    label: "Confirmed Violation",
    className:
      "border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300",
  },
};

function formatElapsedMmSs(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return "00:00";
  }
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatFlagType(type: string): string {
  return (
    FLAG_TYPE_LABELS[type] ??
    type
      .split("_")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(" ")
  );
}

export interface CandidateIntegrityBadgeProps {
  summary?: CandidateIntegritySummary | null;
  context?: "other-exams" | "platform";
  className?: string;
}

export function CandidateIntegrityBadge({
  summary,
  context = "platform",
  className = "",
}: CandidateIntegrityBadgeProps) {
  if (!summary || (summary.totalFlags === 0 && summary.confirmedViolations === 0)) {
    return null;
  }

  const attemptsSuffix =
    summary.flaggedAttemptsCount > 1 ? "Exams" : "Exam";
  const tooltip = `${summary.confirmedViolations} confirmed violation(s), ${summary.totalFlags} integrity flag(s) across ${summary.flaggedAttemptsCount} assessment attempt(s).`;

  if (summary.confirmedViolations > 0) {
    const violationWord =
      summary.confirmedViolations === 1 ? "Violation" : "Violations";
    const flagPart =
      summary.totalFlags > 0
        ? ` · ${summary.totalFlags} ${summary.totalFlags === 1 ? "Flag" : "Flags"}`
        : "";
    const contextSuffix =
      context === "other-exams" ? ` (Other ${attemptsSuffix})` : "";

    return (
      <span
        title={tooltip}
        className={`inline-flex shrink-0 items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800 dark:border-red-500/40 dark:bg-red-950/45 dark:text-red-300 ${className}`}
      >
        <ShieldAlert aria-hidden="true" className="size-3 shrink-0" />
        <span>
          {summary.confirmedViolations} Confirmed {violationWord}
          {flagPart}
          {contextSuffix}
        </span>
      </span>
    );
  }

  const flagWord = summary.totalFlags === 1 ? "Flag" : "Flags";
  const label =
    context === "other-exams"
      ? `${summary.totalFlags} Prior ${flagWord} (Other ${attemptsSuffix})`
      : `${summary.totalFlags} ${flagWord}`;

  return (
    <span
      title={tooltip}
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-300/80 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200 ${className}`}
    >
      <Flag aria-hidden="true" className="size-3 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

interface LightboxEvidenceState {
  id: string;
  imageUrl: string;
  elapsedSecs: number;
  timestamp: string;
  assessmentTitle: string;
  flagType: string;
}

export interface CandidateIntegrityHistoryPanelProps {
  history?: CandidateIntegrityHistory | null;
  title?: string;
  subtitle?: string;
  emptyMessage?: string;
  sectionId?: string;
}

export function CandidateIntegrityHistoryPanel({
  history,
  title = "Assessment Integrity History",
  subtitle,
  emptyMessage = "No integrity flags or confirmed violations recorded across other assessments.",
  sectionId,
}: CandidateIntegrityHistoryPanelProps) {
  const [lightboxEvidence, setLightboxEvidence] =
    useState<LightboxEvidenceState | null>(null);

  useEffect(() => {
    if (!lightboxEvidence) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setLightboxEvidence(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxEvidence]);

  const incidents = history?.incidents ?? [];
  const summary = history?.summary ?? {
    totalFlags: 0,
    confirmedViolations: 0,
    flaggedAttemptsCount: 0,
  };

  if (incidents.length === 0) {
    return (
      <section
        id={sectionId}
        className="min-w-0 scroll-mt-20 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417] sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/[0.08]">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold tracking-tight text-[#090D16] dark:text-white">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                {subtitle}
              </p>
            )}
          </div>
          <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]">
            <ShieldCheck aria-hidden="true" className="size-3" />
            Clean Record
          </span>
        </div>

        <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-3 text-xs text-emerald-900 dark:border-[#1A3D2C] dark:bg-[#13281E]/50 dark:text-emerald-200">
          <ShieldCheck
            aria-hidden="true"
            className="size-4 shrink-0 text-emerald-600 dark:text-[#4ADE80]"
          />
          <span>{emptyMessage}</span>
        </div>
      </section>
    );
  }

  const hasConfirmedViolation = summary.confirmedViolations > 0;
  const panelBorderClass = hasConfirmedViolation
    ? "border-red-300/80 dark:border-red-500/35"
    : "border-amber-300/80 dark:border-amber-500/30";

  return (
    <section
      id={sectionId}
      className={`min-w-0 scroll-mt-20 rounded-xl border bg-white p-4 dark:bg-[#121417] sm:p-5 ${panelBorderClass}`}
    >
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 dark:border-white/[0.08] lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {hasConfirmedViolation ? (
              <ShieldAlert
                aria-hidden="true"
                className="size-4 shrink-0 text-red-600 dark:text-red-400"
              />
            ) : (
              <AlertTriangle
                aria-hidden="true"
                className="size-4 shrink-0 text-amber-600 dark:text-amber-400"
              />
            )}
            <h2 className="text-sm font-semibold tracking-tight text-[#090D16] dark:text-white">
              {title}
            </h2>
          </div>
          {subtitle && (
            <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-semibold ${
              hasConfirmedViolation
                ? "border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-950/45 dark:text-red-300"
                : "border-slate-200 bg-[#F8FAFC] text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300"
            }`}
          >
            <ShieldAlert aria-hidden="true" className="size-3" />
            {summary.confirmedViolations} Confirmed Violations
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-amber-300/80 bg-amber-50 px-2 py-1 font-semibold text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200">
            <Flag aria-hidden="true" className="size-3" />
            {summary.totalFlags} Total Flags
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-1 font-medium text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300">
            {summary.flaggedAttemptsCount}{" "}
            {summary.flaggedAttemptsCount === 1 ? "Assessment" : "Assessments"}
          </span>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-4">
        {incidents.map((incident) => {
          const verdict = VERDICT_BADGES[incident.reviewVerdict];

          return (
            <article
              key={incident.attemptId}
              className="min-w-0 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5 dark:border-white/[0.08] dark:bg-[#161619] sm:p-4"
            >
              <div className="flex flex-col gap-2 border-b border-slate-200 pb-3 dark:border-white/[0.08] sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xs font-semibold text-[#090D16] dark:text-white sm:text-sm">
                      {incident.assessmentTitle}
                    </h3>
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                        incident.isSameCompany
                          ? "border-orange-300/70 bg-orange-50 text-[#B94F0B] dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-[#FB923C]"
                          : "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-300"
                      }`}
                    >
                      <Building2 aria-hidden="true" className="size-3" />
                      {incident.isSameCompany
                        ? "Same Company"
                        : `External: ${incident.companyName}`}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-zinc-400">
                    <span>Role: {incident.jobTitle}</span>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                      <CalendarClock aria-hidden="true" className="size-3" />
                      {formatDateTime(incident.startedAt)}
                    </span>
                  </div>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center self-start rounded border px-2 py-0.5 text-[11px] font-semibold ${verdict.className}`}
                >
                  {verdict.label}
                </span>
              </div>

              {incident.reviewReason && (
                <div className="mt-3 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-300">
                  <span className="font-semibold text-[#090D16] dark:text-white">
                    Recruiter Verdict Note:
                  </span>{" "}
                  {incident.reviewReason}
                  {incident.reviewedAt && (
                    <span className="ml-2 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                      ({formatDateTime(incident.reviewedAt)})
                    </span>
                  )}
                </div>
              )}

              {incident.flags.length === 0 ? (
                <p className="mt-3 text-xs italic text-slate-600 dark:text-zinc-400">
                  No individual flags attached to this attempt.
                </p>
              ) : (
                <div className="mt-3 flex flex-col gap-2.5">
                  {incident.flags.map((flag) => (
                    <div
                      key={flag.id}
                      className="flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/[0.08] dark:bg-[#121417] sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300">
                            <Flag aria-hidden="true" className="size-3" />
                            {formatFlagType(flag.type)}
                          </span>
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${
                              flag.flaggedBy
                                ? "border-amber-300/80 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200"
                                : "border-slate-200 bg-[#F8FAFC] text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300"
                            }`}
                          >
                            {flag.flaggedBy
                              ? `Flagged by ${flag.flaggedBy.name}`
                              : "Proctoring System"}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                            {formatDateTime(flag.timestamp)}
                          </span>
                        </div>

                        <p className="break-words text-xs leading-relaxed text-[#090D16] dark:text-zinc-200">
                          {flag.description}
                        </p>
                      </div>

                      {(flag.snapshot || flag.audioSnapshot) && (
                        <div className="flex w-full shrink-0 flex-col gap-2 sm:w-56">
                          {flag.snapshot && (
                            <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-1.5 dark:border-white/[0.08] dark:bg-[#161619]">
                              <button
                                aria-label={`Inspect evidence snapshot at ${formatElapsedMmSs(flag.snapshot.elapsedSecs)}`}
                                className="group relative block aspect-video w-full overflow-hidden rounded bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
                                onClick={() =>
                                  setLightboxEvidence({
                                    id: flag.snapshot!.id,
                                    imageUrl: flag.snapshot!.imageUrl,
                                    elapsedSecs: flag.snapshot!.elapsedSecs,
                                    timestamp: flag.snapshot!.timestamp,
                                    assessmentTitle: incident.assessmentTitle,
                                    flagType: formatFlagType(flag.type),
                                  })
                                }
                                type="button"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  alt={`Evidence snapshot from ${incident.assessmentTitle} at ${formatElapsedMmSs(flag.snapshot.elapsedSecs)}`}
                                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                  loading="lazy"
                                  src={flag.snapshot.imageUrl}
                                />
                                <span className="absolute bottom-1 right-1 rounded bg-black/70 p-1 text-white">
                                  <Maximize2
                                    aria-hidden="true"
                                    className="size-2.5"
                                  />
                                </span>
                              </button>
                              <p className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-600 dark:text-zinc-400">
                                <span>Snapshot</span>
                                <span>
                                  {formatElapsedMmSs(flag.snapshot.elapsedSecs)}
                                </span>
                              </p>
                            </div>
                          )}

                          {flag.audioSnapshot && (
                            <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-2 dark:border-white/[0.08] dark:bg-[#161619]">
                              <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-slate-600 dark:text-zinc-400">
                                <span className="inline-flex items-center gap-1">
                                  <Mic
                                    aria-hidden="true"
                                    className="size-2.5 text-sky-600 dark:text-sky-400"
                                  />
                                  Audio
                                </span>
                                <span>
                                  {formatElapsedMmSs(
                                    flag.audioSnapshot.elapsedSecs,
                                  )}{" "}
                                  · {flag.audioSnapshot.durationSecs}s
                                </span>
                              </div>
                              <audio
                                className="w-full max-w-full"
                                controls
                                preload="none"
                                src={flag.audioSnapshot.audioUrl}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {lightboxEvidence && (
        <div
          aria-labelledby="cross-integrity-lightbox-title"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setLightboxEvidence(null)}
          role="dialog"
        >
          <div
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#121417]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-white/[0.08]">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h3
                  className="text-sm font-semibold text-[#090D16] dark:text-white"
                  id="cross-integrity-lightbox-title"
                >
                  {lightboxEvidence.assessmentTitle} — {lightboxEvidence.flagType}
                </h3>
                <span className="rounded border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-mono text-xs text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300">
                  {formatElapsedMmSs(lightboxEvidence.elapsedSecs)}
                </span>
                <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                  {formatDateTime(lightboxEvidence.timestamp)}
                </span>
              </div>
              <button
                aria-label="Close evidence preview"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:hover:bg-[#202024]"
                onClick={() => setLightboxEvidence(null)}
                type="button"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-black/90 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                alt={`Full-size integrity evidence at ${formatElapsedMmSs(lightboxEvidence.elapsedSecs)}`}
                className="max-h-[68vh] w-auto max-w-full rounded object-contain"
                src={lightboxEvidence.imageUrl}
              />
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 dark:border-white/[0.08]">
              <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                Snapshot ID: {lightboxEvidence.id}
              </span>
              <button
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:hover:bg-[#202024]"
                onClick={() => setLightboxEvidence(null)}
                type="button"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
