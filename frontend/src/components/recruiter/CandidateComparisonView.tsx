"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

interface CandidateComparisonViewProps {
  jobId: string;
}

function Icon({
  children,
  className = "text-[18px]",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={`material-symbols-outlined ${className}`}>
      {children}
    </span>
  );
}

const greenBadgeClass =
  "rounded-full border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400";
const primaryTextClass = "text-[#090D16] dark:text-white";
const secondaryTextClass = "text-slate-600 dark:text-zinc-400";
const panelClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]";

function CandidateSlot({
  slot,
  primary,
}: {
  slot: 1 | 2;
  primary: boolean;
}) {
  return (
    <article
      className={`relative flex min-w-0 flex-col justify-between rounded-xl border bg-white p-3.5 dark:bg-[#121417] sm:p-5 ${
        primary
          ? "border-[#F97316] shadow-lg dark:border-[#e66426]"
          : "border-slate-200 dark:border-white/[0.08]"
      }`}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-base font-bold text-slate-600 dark:bg-[#202025] dark:text-zinc-400">
              --
            </div>
            <div className="flex min-w-0 flex-col">
              <span
                className={`line-clamp-2 text-base font-semibold ${primaryTextClass}`}
              >
                No Candidate Selected
              </span>
              <span className={`truncate text-[11px] ${secondaryTextClass}`}>
                Awaiting candidate selection
              </span>
            </div>
          </div>
          <span className="shrink-0 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 dark:border-white/[0.08] dark:bg-[#202025] dark:text-zinc-400">
            Slot {slot}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-white/[0.08] dark:bg-[#202025] dark:text-zinc-400">
            Role Unassigned
          </span>
          <span
            className={`${greenBadgeClass} flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold`}
          >
            <span className="size-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
            Qualified
          </span>
        </div>

        <div className="pt-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <span
              className={`text-3xl font-bold leading-none tracking-tight sm:text-4xl ${primaryTextClass}`}
            >
              0.00
            </span>
            <span className={`text-xs ${secondaryTextClass}`}>
              / 100 deterministic match
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#201f21]">
            <div
              className="h-full rounded-full bg-[#e66426]"
              style={{ width: "0%" }}
            />
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-2.5 border-t border-slate-200 pt-3 dark:border-white/[0.08]">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm">
            <span className={secondaryTextClass}>AST code volume</span>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className={`font-medium ${primaryTextClass}`}>
                0 lines • 0 repos
              </span>
              <span
                className={`${greenBadgeClass} rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold`}
              >
                100% provenance
              </span>
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm">
            <span className={secondaryTextClass}>Biometric exam</span>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className={`font-medium ${primaryTextClass}`}>
                0/100 · 0/0 valid · —
              </span>
              <span
                className={`${greenBadgeClass} rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold`}
              >
                Passed
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-white/[0.08]">
        <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:border-white/[0.08] dark:bg-[#202025] dark:text-zinc-400">
          Stage: Awaiting Evaluation
        </span>
        {primary ? (
          <button
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#D4621A] px-4 text-[13px] font-semibold text-[#18181B] opacity-60 shadow-sm"
            disabled
            type="button"
          >
            <span>Advance to offer</span>
            <Icon className="text-[16px]">arrow_forward</Icon>
          </button>
        ) : (
          <button
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-600 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-400"
            disabled
            type="button"
          >
            <Icon className="text-[16px]">bookmark</Icon>
            <span>Keep in shortlist</span>
          </button>
        )}
      </div>
    </article>
  );
}

export default function CandidateComparisonView({
  jobId,
}: CandidateComparisonViewProps) {
  const router = useRouter();

  const exportMatrix = () => {
    const csv = [
      "Slot,Candidate,Deterministic Match",
      "1,No Candidate Selected,0.00 / 100",
      "2,No Candidate Selected,0.00 / 100",
    ].join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "candidate-comparison.csv";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const addCandidate = () => {
    router.push(`/recruiter/jobs/${encodeURIComponent(jobId)}/applicants`);
  };

  return (
    <div className="min-w-0 w-full overflow-x-clip bg-[#F8FAFC] font-[Inter,sans-serif] text-[#090D16] dark:bg-[#0B0C0E] dark:text-white">
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
      />
      <div className="mx-auto flex min-h-[calc(100vh-8rem)] w-full max-w-[1280px] min-w-0 flex-col overflow-x-clip rounded-none border-0 bg-white shadow-none dark:bg-[#121417] sm:rounded-xl sm:border sm:border-slate-200 sm:shadow-2xl sm:dark:border-white/[0.08]">
        <header className="flex shrink-0 flex-col gap-3 border-b border-slate-200 bg-white px-2.5 py-3.5 dark:border-white/[0.08] dark:bg-[#121417] sm:px-6 sm:py-4">
          <div className="flex min-w-0 flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-col">
              <div className={`flex min-w-0 flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-wider ${secondaryTextClass}`}>
                <span>Recruiter</span>
                <span className="text-slate-400 dark:text-zinc-600">/</span>
                <span>Jobs</span>
                <span className="text-slate-400 dark:text-zinc-600">/</span>
                <span className={primaryTextClass}>{`#${jobId}`}</span>
                <span className="text-slate-400 dark:text-zinc-600">/</span>
                <span>Candidate Evaluation &amp; Evidence Explorer</span>
                <span className="text-slate-400 dark:text-zinc-600">/</span>
                <span className="font-medium text-[#D4621A]">
                  Candidate Comparison
                </span>
              </div>
              <h1 className={`mt-0.5 flex flex-wrap items-center gap-3 text-xl font-bold tracking-tight ${primaryTextClass}`}>
                Deterministic Candidate Comparison
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:bg-[#202025] dark:text-zinc-400">
                  DUAL AUDIT
                </span>
              </h1>
            </div>
            <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:shrink-0">
              <button
                className="inline-flex h-9 w-full min-w-0 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:hover:bg-[#2a2a2c] sm:w-auto"
                onClick={exportMatrix}
                type="button"
              >
                <Icon className="text-[16px] text-slate-600 dark:text-zinc-400">
                  download
                </Icon>
                <span>Export Matrix (CSV/PDF)</span>
              </button>
              <button
                aria-label="Close comparison"
                className="inline-flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-400 dark:hover:bg-[#2a2a2c]"
                onClick={() => router.back()}
                type="button"
              >
                <Icon>close</Icon>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-white/[0.08]">
            <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 dark:bg-[#151518]">
              <span className="size-2 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              <span className={`text-[13px] font-medium ${primaryTextClass}`}>
                0 of 0 Applicants
              </span>
              <span className="text-slate-400 dark:text-zinc-600">•</span>
              <span className={`font-mono text-[11px] ${secondaryTextClass}`}>
                Awaiting evidence synthesis
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className={`text-[11px] ${secondaryTextClass}`}>
                Slot 3:
              </span>
              <button
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-400 dark:hover:bg-[#201f21] dark:hover:text-white"
                onClick={addCandidate}
                type="button"
              >
                <Icon className="text-[14px]">person_add</Icon>
                <span>Add Candidate to Matrix</span>
                <Icon className="text-[14px]">expand_more</Icon>
              </button>
            </div>
          </div>
        </header>

        <div className="flex min-w-0 flex-1 flex-col gap-3 bg-[#F8FAFC] p-2.5 dark:bg-[#0B0C0E] sm:gap-5 sm:p-5 lg:gap-6 lg:p-6">
          <section
            aria-label="Candidate comparison slots"
            className="grid min-w-0 w-full grid-cols-1 gap-3 sm:gap-5 lg:grid-cols-2 lg:gap-6"
          >
            <CandidateSlot primary slot={1} />
            <CandidateSlot primary={false} slot={2} />
          </section>

          <section className={`${panelClass} flex min-w-0 flex-col overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3.5 dark:border-white/[0.08] dark:bg-[#121417] sm:px-5">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Icon className="text-[18px] text-[#D4621A]">account_tree</Icon>
                <h2 className={`text-base font-semibold ${primaryTextClass}`}>
                  Weighted Skill Matrix Comparison
                </h2>
                <span className={`rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] ${secondaryTextClass} dark:bg-[#202025]`}>
                  0 Deterministic Criteria
                </span>
              </div>
              <div className={`flex flex-wrap items-center gap-3 text-[11px] ${secondaryTextClass}`}>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[#D4621A]" />
                  Slot 1
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[#2797e2]" />
                  Slot 2
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-[640px]">
                <div className="grid grid-cols-12 items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 font-mono text-xs uppercase tracking-wider text-slate-600 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-400 sm:px-5">
                  <div className="col-span-3">Criterion &amp; Weighting</div>
                  <div className="col-span-4 flex items-center justify-between gap-2 lg:pr-4">
                    <span>Slot 1</span>
                    <span className="font-semibold text-[#D4621A]">
                      Contrib / Source
                    </span>
                  </div>
                  <div className="col-span-4 flex items-center justify-between gap-2 lg:pr-4">
                    <span>Slot 2</span>
                    <span className="font-semibold text-slate-600 dark:text-zinc-400">
                      Contrib / Source
                    </span>
                  </div>
                  <div className="col-span-1 text-right">Delta</div>
                </div>
                <div className="flex min-h-24 items-center justify-center px-4 py-6 sm:px-5">
                  <div className="flex min-w-0 flex-col items-center gap-1 text-center">
                    <Icon className="text-[20px] text-slate-400 dark:text-zinc-500">
                      account_tree
                    </Icon>
                    <p className={`text-[13px] font-medium ${primaryTextClass}`}>
                      No role criteria loaded
                    </p>
                    <p className={`text-[11px] ${secondaryTextClass}`}>
                      Awaiting evidence synthesis
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className={`${panelClass} flex min-w-0 flex-col gap-3 p-3.5 sm:p-5`}>
            <div className="flex min-w-0 items-center gap-2">
              <Icon className="text-[18px] text-[#D4621A]">auto_awesome</Icon>
              <h2 className={`text-base font-semibold ${primaryTextClass}`}>
                Deterministic Synthesis &amp; Evidence Evaluation
              </h2>
            </div>
            <div className="mt-1 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="min-w-0 rounded-lg bg-slate-50 p-3.5 dark:bg-[#121417]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#D4621A]">
                  PRIMARY DIFFERENTIATOR
                </span>
                <p className={`mt-1.5 text-xs leading-relaxed ${secondaryTextClass}`}>
                  Awaiting evidence synthesis
                </p>
              </div>
              <div className="min-w-0 rounded-lg bg-slate-50 p-3.5 dark:bg-[#121417]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                  ALTERNATIVE ARCHETYPE
                </span>
                <p className={`mt-1.5 text-xs leading-relaxed ${secondaryTextClass}`}>
                  Awaiting evidence synthesis
                </p>
              </div>
            </div>
            <div className="mt-1 flex min-w-0 items-start gap-2.5 rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:bg-[#121417] dark:text-zinc-400">
              <Icon className="shrink-0 text-[16px] text-amber-700 dark:text-amber-400">
                shield
              </Icon>
              <span className="text-[12px] leading-snug">
                TalentGraph AI provides deterministic calculations and
                verifiable source citations. Final hiring decisions,
                compensation adjustments, and candidate advancements remain
                strictly under human recruiter authority.
              </span>
            </div>
          </section>
        </div>

        <footer className="flex shrink-0 flex-col items-center justify-between gap-4 border-t border-slate-200 bg-white px-4 py-4 dark:border-white/[0.08] dark:bg-[#121417] sm:flex-row sm:px-6">
          <div aria-hidden="true" className="hidden min-w-0 flex-1 sm:block" />
          <div className="flex w-full shrink-0 flex-col-reverse gap-3 sm:w-auto sm:flex-row">
            <button
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-medium text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:hover:bg-[#2a2a2c] sm:w-auto"
              onClick={() => router.back()}
              type="button"
            >
              Close Comparison
            </button>
            <button
              className="flex min-h-10 w-full flex-wrap items-center justify-center gap-2 rounded-lg bg-[#D4621A] px-3 py-2 text-[13px] font-semibold text-white opacity-60 shadow-md sm:w-auto sm:px-5 sm:py-0"
              disabled
              type="button"
            >
              <span>Proceed with Selected Candidate</span>
              <Icon className="text-[18px]">arrow_forward</Icon>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
