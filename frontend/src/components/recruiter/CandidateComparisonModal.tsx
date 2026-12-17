"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ExternalLink,
  FileCode2,
  GitCompare,
  LoaderCircle,
  RefreshCw,
  Scale,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import { useEffect } from "react";
import { UserAvatar } from "@/components/common/UserAvatar";
import type {
  CandidateComparisonResponse,
  ComparisonCandidateSummary,
  ComparisonPermalinkRef,
} from "@/types";

export interface CandidateComparisonModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRetry: () => void;
  isLoading: boolean;
  errorMessage?: string | null;
  data?: CandidateComparisonResponse | null;
  candidateALabel?: string;
  candidateBLabel?: string;
}

function formatScore(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function CandidateSummaryCard({
  candidate,
  label,
  isWinner,
  isTie,
}: {
  candidate: ComparisonCandidateSummary;
  label: "Candidate A" | "Candidate B";
  isWinner: boolean;
  isTie: boolean;
}) {
  const cardBorder = isWinner
    ? "border-emerald-300 bg-emerald-50/40 dark:border-[#1A3D2C] dark:bg-[#13281E]/50"
    : "border-slate-200 bg-[#F8FAFC] dark:border-white/[0.08] dark:bg-[#0B0C0E]";

  return (
    <div className={`min-w-0 rounded-xl border p-3.5 ${cardBorder}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:border-white/10 dark:bg-[#121417] dark:text-zinc-300">
          {label}
        </span>
        {isWinner ? (
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]">
            <Trophy aria-hidden="true" className="size-3" />
            Winner
          </span>
        ) : isTie ? (
          <span className="inline-flex items-center gap-1 rounded-md border border-amber-300/80 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200">
            <Scale aria-hidden="true" className="size-3" />
            Tied
          </span>
        ) : (
          <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:border-white/10 dark:bg-[#121417] dark:text-zinc-400">
            {candidate.status}
          </span>
        )}
      </div>

      <div className="mt-2.5 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <UserAvatar
            name={candidate.name}
            imageUrl={candidate.imageUrl}
            size="lg"
            shape="rounded"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#090D16] dark:text-white">
              {candidate.name}
            </p>
            <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-zinc-400">
              {candidate.headline || "Applicant"}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-mono text-lg font-bold text-[#F97316]">
            {formatScore(candidate.liveWeightedScore)}%
          </p>
          <p className="text-[11px] text-slate-500 dark:text-zinc-400">
            Live Weighted
          </p>
        </div>
      </div>
    </div>
  );
}

function CandidateEvidenceGroup({
  candidateName,
  candidateTag,
  permalinks,
}: {
  candidateName: string;
  candidateTag: "Candidate A" | "Candidate B";
  permalinks: ComparisonPermalinkRef[];
}) {
  if (permalinks.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:border-white/10 dark:bg-[#171A1F] dark:text-zinc-300">
          {candidateTag}
        </span>
        <span className="text-xs font-semibold text-[#090D16] dark:text-white">
          {candidateName}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {permalinks.map((ref) => (
          <a
            key={`${ref.candidateId}-${ref.permalink}`}
            href={ref.permalink}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex min-w-0 items-start justify-between gap-2.5 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 transition-colors hover:border-[#F97316] hover:bg-[#FFF1E8]/40 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:hover:border-[#F97316]/60 dark:hover:bg-[#171A1F]"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <FileCode2
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-[#F97316]"
                />
                <span className="font-mono text-xs font-semibold text-[#090D16] dark:text-white">
                  {ref.repoName || "github-repo"}
                </span>
              </div>
              {ref.filePath && (
                <p className="break-all font-mono text-[11px] text-slate-600 dark:text-zinc-400">
                  {ref.filePath}
                </p>
              )}
              <p className="text-xs text-slate-700 dark:text-zinc-300">
                {ref.label}
              </p>
            </div>
            <ExternalLink
              aria-hidden="true"
              className="mt-0.5 size-3.5 shrink-0 text-slate-400 transition-colors group-hover:text-[#F97316]"
            />
          </a>
        ))}
      </div>
    </div>
  );
}

export default function CandidateComparisonModal({
  isOpen,
  onClose,
  onRetry,
  isLoading,
  errorMessage,
  data,
  candidateALabel,
  candidateBLabel,
}: CandidateComparisonModalProps) {
  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const candidateA = data?.candidateA;
  const candidateB = data?.candidateB;
  const verdict = data?.verdict;

  const winnerCandidate =
    verdict && !verdict.isTie && verdict.winnerCandidateId
      ? verdict.winnerCandidateId === candidateA?.candidateId
        ? candidateA
        : verdict.winnerCandidateId === candidateB?.candidateId
          ? candidateB
          : null
      : null;

  const permalinksA =
    verdict?.verifiedPermalinks.filter(
      (item) => item.candidateId === candidateA?.candidateId,
    ) ?? [];
  const permalinksB =
    verdict?.verifiedPermalinks.filter(
      (item) => item.candidateId === candidateB?.candidateId,
    ) ?? [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="candidate-comparison-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-4"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-[#090D16] shadow-2xl dark:border-white/[0.1] dark:bg-[#121417] dark:text-[#F5F5F5]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-white/[0.08] sm:px-5">
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              {data?.jobTitle
                ? `HEAD-TO-HEAD COMPARISON · ${data.jobTitle}`
                : "HEAD-TO-HEAD CANDIDATE COMPARISON"}
            </p>
            <h2
              id="candidate-comparison-modal-title"
              className="mt-0.5 flex flex-wrap items-center gap-2 text-lg font-bold text-[#090D16] dark:text-white"
            >
              <GitCompare
                aria-hidden="true"
                className="size-4 shrink-0 text-[#F97316]"
              />
              <span>
                {candidateA && candidateB
                  ? `${candidateA.name} vs ${candidateB.name}`
                  : candidateALabel && candidateBLabel
                    ? `${candidateALabel} vs ${candidateBLabel}`
                    : "Pairwise Candidate Comparison"}
              </span>
            </h2>
          </div>

          <button
            type="button"
            aria-label="Close comparison modal"
            onClick={onClose}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:text-white dark:hover:bg-[#1c1e24]"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <LoaderCircle
                aria-hidden="true"
                className="size-7 animate-spin text-[#F97316]"
              />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#090D16] dark:text-white">
                  Analyzing verified GitHub evidence &amp; dossiers...
                </p>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  {candidateALabel && candidateBLabel
                    ? `Comparing ${candidateALabel} and ${candidateBLabel} against job requirements.`
                    : "Comparing verified candidate skill dossiers and GitHub code evidence."}
                </p>
              </div>
            </div>
          ) : errorMessage ? (
            <div className="space-y-4 py-6">
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
              >
                <p className="font-semibold">Unable to generate comparison</p>
                <p className="mt-1 text-xs">{errorMessage}</p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-white dark:hover:bg-[#1c1e24]"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-1.5 text-xs font-bold text-[#18181B] hover:bg-[#E85D04]"
                >
                  <RefreshCw aria-hidden="true" className="size-3.5" />
                  Retry Comparison
                </button>
              </div>
            </div>
          ) : data && candidateA && candidateB && verdict ? (
            <div className="space-y-5">
              {/* Winner & Metadata Banner */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {winnerCandidate ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]">
                    <Trophy aria-hidden="true" className="size-3.5" />
                    Winner: {winnerCandidate.name}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/80 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200">
                    <Scale aria-hidden="true" className="size-3.5" />
                    Tie — Evenly Matched
                  </span>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={
                      data.cached
                        ? "inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]"
                        : "inline-flex items-center gap-1 rounded-md border border-amber-300/80 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200"
                    }
                  >
                    {data.cached ? (
                      <>
                        <Database aria-hidden="true" className="size-3" />
                        Cached verdict
                      </>
                    ) : (
                      <>
                        <Sparkles aria-hidden="true" className="size-3" />
                        Freshly generated
                      </>
                    )}
                  </span>
                  <span className="rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-300">
                    {data.provider} / {data.modelUsed}
                  </span>
                </div>
              </div>

              {/* Candidate A vs B Header Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <CandidateSummaryCard
                  candidate={candidateA}
                  label="Candidate A"
                  isWinner={
                    !verdict.isTie &&
                    verdict.winnerCandidateId === candidateA.candidateId
                  }
                  isTie={verdict.isTie || !verdict.winnerCandidateId}
                />
                <CandidateSummaryCard
                  candidate={candidateB}
                  label="Candidate B"
                  isWinner={
                    !verdict.isTie &&
                    verdict.winnerCandidateId === candidateB.candidateId
                  }
                  isTie={verdict.isTie || !verdict.winnerCandidateId}
                />
              </div>

              {/* Executive Verdict Summary */}
              <section className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
                <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                  Executive Verdict Summary
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#090D16] dark:text-zinc-100">
                  {verdict.summary}
                </p>
              </section>

              {/* Per-Skill Head-to-Head Breakdown */}
              <section className="space-y-2.5">
                <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                  Per-Skill Head-to-Head Breakdown
                </h3>
                {verdict.skillComparisons.length === 0 ? (
                  <p className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:text-zinc-400">
                    No skill-level comparisons were returned for this job.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/[0.08]">
                    <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-[#F8FAFC] font-semibold uppercase tracking-wider text-slate-600 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-400">
                          <th className="px-3.5 py-2.5">Skill</th>
                          <th className="px-3.5 py-2.5">{candidateA.name}</th>
                          <th className="px-3.5 py-2.5">{candidateB.name}</th>
                          <th className="px-3.5 py-2.5">Edge</th>
                          <th className="px-3.5 py-2.5">Reasoning</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                        {verdict.skillComparisons.map((item) => {
                          const aWon =
                            item.winnerCandidateId === candidateA.candidateId;
                          const bWon =
                            item.winnerCandidateId === candidateB.candidateId;

                          return (
                            <tr
                              key={item.skillId}
                              className="align-top hover:bg-slate-50 dark:hover:bg-white/[0.02]"
                            >
                              <td className="px-3.5 py-3 font-semibold text-[#090D16] dark:text-white">
                                {item.skillName}
                              </td>
                              <td
                                className={`px-3.5 py-3 font-mono font-semibold ${
                                  aWon
                                    ? "text-emerald-700 dark:text-[#4ADE80]"
                                    : "text-slate-700 dark:text-zinc-300"
                                }`}
                              >
                                {formatScore(item.candidateAScore)}
                              </td>
                              <td
                                className={`px-3.5 py-3 font-mono font-semibold ${
                                  bWon
                                    ? "text-emerald-700 dark:text-[#4ADE80]"
                                    : "text-slate-700 dark:text-zinc-300"
                                }`}
                              >
                                {formatScore(item.candidateBScore)}
                              </td>
                              <td className="px-3.5 py-3">
                                {aWon ? (
                                  <span className="inline-flex rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]">
                                    {candidateA.name}
                                  </span>
                                ) : bWon ? (
                                  <span className="inline-flex rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]">
                                    {candidateB.name}
                                  </span>
                                ) : (
                                  <span className="inline-flex rounded border border-amber-300/80 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200">
                                    Tie
                                  </span>
                                )}
                              </td>
                              <td className="px-3.5 py-3 leading-relaxed text-slate-700 dark:text-zinc-300">
                                {item.reasoning}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Strengths & Risks/Gaps Two-Column Comparison */}
              <section className="space-y-2.5">
                <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                  Strengths &amp; Risks / Gaps
                </h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {[
                    {
                      candidate: candidateA,
                      strengths: verdict.strengthsA,
                      risks: verdict.risksOrGapsA,
                    },
                    {
                      candidate: candidateB,
                      strengths: verdict.strengthsB,
                      risks: verdict.risksOrGapsB,
                    },
                  ].map((col) => (
                    <div
                      key={col.candidate.candidateId}
                      className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 dark:border-white/[0.08] dark:bg-[#0B0C0E]"
                    >
                      <p className="text-sm font-bold text-[#090D16] dark:text-white">
                        {col.candidate.name}
                      </p>

                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-[#4ADE80]">
                          Strengths
                        </p>
                        {col.strengths.length === 0 ? (
                          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                            No specific strengths highlighted.
                          </p>
                        ) : (
                          <ul className="mt-1.5 space-y-1.5">
                            {col.strengths.map((point, index) => (
                              <li
                                key={`${col.candidate.candidateId}-s-${index}`}
                                className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-zinc-300"
                              >
                                <CheckCircle2
                                  aria-hidden="true"
                                  className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-[#4ADE80]"
                                />
                                <span>{point}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                          Risks &amp; Gaps
                        </p>
                        {col.risks.length === 0 ? (
                          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                            No significant risks or gaps identified.
                          </p>
                        ) : (
                          <ul className="mt-1.5 space-y-1.5">
                            {col.risks.map((point, index) => (
                              <li
                                key={`${col.candidate.candidateId}-r-${index}`}
                                className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-zinc-300"
                              >
                                <AlertTriangle
                                  aria-hidden="true"
                                  className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-300"
                                />
                                <span>{point}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Verified GitHub Code Evidence */}
              <section className="space-y-3">
                <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                  Verified GitHub Code Evidence
                </h3>
                {verdict.verifiedPermalinks.length === 0 ? (
                  <p className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:text-zinc-400">
                    No verified GitHub code permalinks were cited for this
                    comparison.
                  </p>
                ) : (
                  <div className="space-y-4">
                    <CandidateEvidenceGroup
                      candidateName={candidateA.name}
                      candidateTag="Candidate A"
                      permalinks={permalinksA}
                    />
                    <CandidateEvidenceGroup
                      candidateName={candidateB.name}
                      candidateTag="Candidate B"
                      permalinks={permalinksB}
                    />
                  </div>
                )}
              </section>
            </div>
          ) : null}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 dark:border-white/[0.08] sm:px-5">
          <p className="text-[11px] text-slate-600 dark:text-zinc-400">
            Evidence-assisted comparison to support recruiter judgment.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-white dark:hover:bg-[#1c1e24]"
          >
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}
