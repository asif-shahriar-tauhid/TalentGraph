"use client";

import Link from "next/link";
import { useState } from "react";
import {
  BadgeCheck,
  Building2,
  ClipboardCheck,
  Clock3,
  Code2,
  Cpu,
  CreditCard,
  Download,
  Eye,
  FileCheck2,
  FileText,
  GitCommitHorizontal,
  History,
  Lock,
  MailCheck,
  PauseCircle,
  Scale,
  Send,
  ShieldCheck,
} from "lucide-react";

interface FormalOfferViewProps {
  jobId?: string;
}

const neutralBadge =
  "rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-400";

export default function FormalOfferView({ jobId }: FormalOfferViewProps) {
  const requisition = jobId ? `#${jobId}` : "#UNASSIGNED";
  const [feedback, setFeedback] = useState("");
  const panel =
    "rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]";
  const inset =
    "rounded-lg border border-slate-200 bg-[#F8FAFC] dark:border-white/[0.08] dark:bg-[#15181C]";

  return (
    <div className="formal-offer-view min-w-0 w-full overflow-x-clip text-[#090D16] dark:text-white">
      <div className="flex min-w-0 flex-col font-sans">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3 dark:border-white/[0.08] dark:bg-[#121417] sm:px-6 rounded-t-xl">
          <div className="flex min-w-0 flex-wrap items-center gap-2 font-mono text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400">
            <span>Recruiter</span>
            <span className="text-slate-400 dark:text-zinc-600">/</span>
            <span>Jobs</span>
            <span className="text-slate-400 dark:text-zinc-600">/</span>
            <span className="font-semibold text-[#D4621A]">{requisition}</span>
            <span className="text-slate-400 dark:text-zinc-600">/</span>
            <span className="text-[#090D16] dark:text-white">
              Hiring Pipeline • Final Decision &amp; Offer
            </span>
          </div>
          <button
            type="button"
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#090D16] hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#171A1F] dark:text-white dark:hover:bg-[#20242B]"
            onClick={() =>
              setFeedback(
                "No timeline log entries exist until a candidate is advanced to this stage.",
              )
            }
          >
            <History aria-hidden="true" className="size-3.5" />
            <span>Timeline Log</span>
          </button>
        </div>

        <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6 py-6">
          <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
            <div className="min-w-0">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center whitespace-nowrap rounded border border-orange-200 bg-orange-50 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#B94F0B] dark:border-[#522915] dark:bg-[#2E1810] dark:text-[#FB923C] sm:text-xs">
                  STAGE 4 / 4 • AWAITING CANDIDATE
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300 sm:text-xs">
                  <FileCheck2 aria-hidden="true" className="size-3.5 shrink-0" />
                  Protocol Standing: Pending
                </span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
                Final Decision &amp; Formal Offer Protocol
              </h1>
              <p className="mt-0.5 break-words text-sm leading-5 text-slate-600 dark:text-zinc-400">
                Role:{" "}
                <span className="font-medium text-[#090D16] dark:text-white">
                  No Active Role Selected
                </span>{" "}
                • Requisition:{" "}
                <span className="font-mono text-[#090D16] dark:text-white">
                  {requisition}
                </span>{" "}
                • Awaiting Primary Candidate
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-[#090D16] hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#121417] dark:text-white dark:hover:bg-[#20242B]"
                onClick={() =>
                  setFeedback(
                    "Audit proofline is unavailable until a candidate is selected for formal offer.",
                  )
                }
              >
                <Eye aria-hidden="true" className="size-4 shrink-0" />
                Audit Proofline
              </button>
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#D4621A] px-3.5 py-2 text-xs font-semibold text-[#18181B] opacity-60 shadow-sm"
              >
                <Send aria-hidden="true" className="size-4 shrink-0" />
                Awaiting Candidate Selection
              </button>
            </div>
          </div>

          {feedback && (
            <div
              role="status"
              className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-[#3A2A1D] dark:bg-[#211910] dark:text-[#F4D6BF]"
            >
              {feedback}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/[0.08] dark:bg-[#121417] sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["1", "1. Under Review", "0 Screened", "Pending"],
              ["2", "2. Shortlisted", "0 Verified", "Pending"],
              ["3", "3. Technical Stage", "0 Evaluated", "Pending"],
            ].map(([stepNum, title, detail, status]) => (
              <div
                key={title}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#15181C]"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex size-6 items-center justify-center rounded-full border border-slate-300 bg-white font-mono text-xs font-semibold text-slate-600 dark:border-white/[0.12] dark:bg-[#121417] dark:text-zinc-400">
                    {stepNum}
                  </div>
                  <div>
                    <p className="text-[13px] font-semibold text-[#090D16] dark:text-white">
                      {title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      {detail}
                    </p>
                  </div>
                </div>
                <span className={neutralBadge}>{status}</span>
              </div>
            ))}
            <div className="flex items-center justify-between rounded-lg border border-orange-300 bg-orange-50 p-3 dark:border-[#642D11] dark:bg-[#24150D]">
              <div className="flex items-center gap-2.5">
                <div className="flex size-6 items-center justify-center rounded-full bg-[#D4621A] font-mono text-xs font-bold text-[#18181B]">
                  4
                </div>
                <div>
                  <p className="text-[13px] font-semibold text-[#B45309] dark:text-[#FFB691]">
                    4. Decision &amp; Offer
                  </p>
                  <p className="text-xs text-amber-800 dark:text-[#D88F68]">
                    Awaiting Candidate
                  </p>
                </div>
              </div>
              <span className="rounded border border-orange-300 bg-orange-100 px-1.5 py-0.5 font-mono text-xs font-semibold tracking-wider text-[#B45309] dark:border-[#7A3614] dark:bg-[#421D0A] dark:text-[#FFB691]">
                PENDING
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
            <div className="flex min-w-0 flex-col gap-6 xl:col-span-8">
              <section className={`${panel} overflow-hidden p-5 sm:p-6`}>
                <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 dark:border-white/[0.08] sm:flex-row sm:items-center">
                  <div className="flex items-start gap-3.5">
                    <div className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-orange-200 bg-gradient-to-br from-orange-50 to-white text-lg font-bold text-[#D4621A] dark:border-[#44281A] dark:from-[#2D1B11] dark:to-[#161619] dark:text-[#E56218]">
                      --
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-bold leading-7 tracking-[-0.01em] text-[#090D16] dark:text-white">
                          No Candidate Selected
                        </h2>
                        <span className="flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300">
                          <ShieldCheck aria-hidden="true" className="size-3.5" />
                          Unranked
                        </span>
                      </div>
                      <p className="mt-0.5 text-[13px] text-slate-600 dark:text-zinc-400">
                        Status: Unranked • Awaiting candidate selection
                      </p>
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5 px-3.5 dark:border-white/[0.08] dark:bg-[#15181C] sm:text-right">
                    <p className="font-mono text-xs uppercase text-slate-600 dark:text-zinc-400">
                      Composite Score
                    </p>
                    <div className="mt-0.5 flex items-baseline gap-1.5 sm:justify-end">
                      <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-2xl font-bold leading-none tabular-nums text-[#090D16] dark:border-white/[0.08] dark:bg-[#121417] dark:text-white">
                        0.00
                      </span>
                      <span className="font-mono text-xs text-slate-600 dark:text-zinc-400">
                        / 100
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-slate-600 dark:text-zinc-400">
                      No Cohort Data
                    </p>
                  </div>
                </div>

                <div className="border-b border-slate-200 py-4 dark:border-white/[0.08]">
                  <p className="mb-2.5 flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                    <GitCommitHorizontal
                      aria-hidden="true"
                      className="size-4 text-[#D4621A]"
                    />
                    VERIFIED ARTIFACT TRAIL
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
                    {[
                      {
                        Icon: Code2,
                        label: "Awaiting GitHub provenance",
                        meta: "0",
                        detail: "—",
                        proof: "—",
                      },
                      {
                        Icon: Cpu,
                        label: "Awaiting live assessment",
                        meta: "0",
                        detail: "—",
                        proof: "—",
                      },
                      {
                        Icon: BadgeCheck,
                        label: "Awaiting CV validation",
                        meta: "0",
                        detail: "—",
                        proof: "—",
                      },
                    ].map(({ Icon, label, meta, detail, proof }) => (
                      <div
                        key={label}
                        className={`${inset} flex min-w-0 flex-col justify-between p-3`}
                      >
                        <div className="mb-1 flex items-start justify-between gap-2">
                          <span className="flex min-w-0 items-start gap-1.5 font-mono text-xs text-slate-700 dark:text-zinc-300">
                            <Icon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                            <span className="min-w-0 break-words">{label}</span>
                          </span>
                          <span className="shrink-0 font-mono text-xs text-slate-600 dark:text-zinc-400">
                            {meta}
                          </span>
                        </div>
                        <p className="text-xs text-[#090D16] dark:text-white">
                          {detail}
                        </p>
                        <p className="mt-1 font-mono text-xs text-slate-600 dark:text-zinc-400">
                          {proof}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4">
                  <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div className="flex items-center gap-2">
                      <ClipboardCheck
                        aria-hidden="true"
                        className="size-4 text-[#D4621A]"
                      />
                      <h3 className="text-base font-semibold text-[#090D16] dark:text-white">
                        Technical Interview Consensus Scorecard
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                      <span className="text-slate-600 dark:text-zinc-400">
                        Consensus Verdict:
                      </span>
                      <span className={neutralBadge}>
                        Awaiting Verdict (0.0/100)
                      </span>
                    </div>
                  </div>
                  <div className={`${inset} p-3`}>
                    <p className="text-[13px] italic text-slate-600 dark:text-zinc-400">
                      No panelist evaluations recorded yet
                    </p>
                  </div>
                </div>
              </section>

              <section className={`${panel} p-5 sm:p-6`}>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/[0.08]">
                  <div>
                    <h3 className="flex items-center gap-2 text-base font-semibold text-[#090D16] dark:text-white">
                      <CreditCard
                        aria-hidden="true"
                        className="size-4 text-[#D4621A]"
                      />
                      Formal Compensation &amp; Term Configuration
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                      Awaiting compensation configuration
                    </p>
                  </div>
                  <span className="rounded border border-orange-200 bg-orange-50 px-2.5 py-1 font-mono text-xs font-semibold text-[#B45309] dark:border-[#642D11] dark:bg-[#24150D] dark:text-[#FFB691]">
                    BDT Standard (৳)
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-4 pt-4 md:grid-cols-2">
                  <div className={`${inset} flex flex-col justify-between p-3.5`}>
                    <div>
                      <span className="font-mono text-xs uppercase text-slate-600 dark:text-zinc-400">
                        Proposed Base Salary (Monthly)
                      </span>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="text-2xl font-bold tabular-nums text-[#090D16] dark:text-white">
                          ৳0
                        </span>
                        <span className="font-mono text-xs text-slate-600 dark:text-zinc-400">
                          / month
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 font-mono text-xs dark:border-white/[0.08]">
                      <span className="text-slate-600 dark:text-zinc-400">
                        Annualized:
                      </span>
                      <span className={neutralBadge}>৳0 BDT</span>
                    </div>
                  </div>
                  <div className={`${inset} flex flex-col justify-between p-3.5`}>
                    <div>
                      <span className="font-mono text-xs uppercase text-slate-600 dark:text-zinc-400">
                        Signing Bonus
                      </span>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="text-2xl font-bold tabular-nums text-[#090D16] dark:text-white">
                          ৳0
                        </span>
                        <span className="font-mono text-xs text-slate-600 dark:text-zinc-400">
                          BDT
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 font-mono text-xs dark:border-white/[0.08]">
                      <span className="text-slate-600 dark:text-zinc-400">
                        Disbursement:
                      </span>
                      <span className="font-medium text-[#090D16] dark:text-white">
                        Unassigned
                      </span>
                    </div>
                  </div>
                  <div className={`${inset} p-3.5`}>
                    <span className="font-mono text-xs uppercase text-slate-600 dark:text-zinc-400">
                      Equity
                    </span>
                    <p className="mt-1 font-semibold text-[#090D16] dark:text-white">
                      0.00%
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                      Unassigned
                    </p>
                  </div>
                  <div className={`${inset} p-3.5`}>
                    <span className="font-mono text-xs uppercase text-slate-600 dark:text-zinc-400">
                      Work Arrangement
                    </span>
                    <p className="mt-1 flex items-center gap-1.5 font-semibold text-[#090D16] dark:text-white">
                      <Building2
                        aria-hidden="true"
                        className="size-4 text-slate-500 dark:text-zinc-400"
                      />
                      Unassigned
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                      Unassigned
                    </p>
                  </div>
                  <div className={`${inset} p-3.5`}>
                    <span className="font-mono text-xs uppercase text-slate-600 dark:text-zinc-400">
                      Equipment Grant
                    </span>
                    <p className="mt-1 font-semibold text-[#090D16] dark:text-white">
                      ৳0 BDT
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                      Unassigned
                    </p>
                  </div>
                  <div className={`${inset} p-3.5`}>
                    <span className="font-mono text-xs uppercase text-slate-600 dark:text-zinc-400">
                      Offer Lifecycle &amp; Target Start
                    </span>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[13px] font-semibold text-[#090D16] dark:text-white">
                          Target Start Date
                        </p>
                        <p className="font-mono text-xs text-slate-600 dark:text-zinc-400">
                          Not Set
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[13px] font-semibold text-[#090D16] dark:text-white">
                          Validity Window
                        </p>
                        <p className="font-mono text-xs text-amber-800 dark:text-[#F59E0B]">
                          Not Configured
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              <section className={`${panel} p-5 sm:p-6`}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-white/[0.08]">
                  <div className="flex items-center gap-2">
                    <FileText
                      aria-hidden="true"
                      className="size-4 text-[#D4621A]"
                    />
                    <h3 className="text-base font-semibold text-[#090D16] dark:text-white">
                      Formal Letterhead Dispatch Preview
                    </h3>
                  </div>
                  <span className="flex items-center gap-1 font-mono text-xs text-slate-600 dark:text-zinc-400">
                    <Lock aria-hidden="true" className="size-3.5" />
                    Proofline SHA-256 Embedded
                  </span>
                </div>
                <div className="relative mt-4 overflow-hidden rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 font-mono text-xs leading-relaxed text-slate-600 dark:border-white/[0.08] dark:bg-[#15181C] dark:text-zinc-400">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-white/[0.08]">
                    <span className="font-semibold text-[#090D16] dark:text-white">
                      UNCONFIGURED ORGANIZATION // TALENT ACQUISITION PROTOCOL
                    </span>
                    <span className={neutralBadge}>PENDING</span>
                  </div>
                  <p className="mb-2">
                    Dear{" "}
                    <span className="font-semibold text-[#090D16] dark:text-white">
                      [Candidate Name]
                    </span>
                    ,
                  </p>
                  <p className="mb-2">
                    Formal offer draft for{" "}
                    <span className="font-medium text-[#090D16] dark:text-white">
                      [Selected Role] ({requisition})
                    </span>{" "}
                    is awaiting candidate selection and configuration. Score:{" "}
                    <span className={neutralBadge}>0.00/100</span>
                  </p>
                  <div className="my-2 grid grid-cols-1 gap-2 rounded border border-slate-200 bg-white p-2.5 text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-400 sm:grid-cols-2">
                    <div>
                      • Role Band:{" "}
                      <span className="text-[#090D16] dark:text-white">
                        Unassigned
                      </span>
                    </div>
                    <div>
                      • Monthly Base:{" "}
                      <span className="text-[#090D16] dark:text-white">
                        ৳0 BDT
                      </span>
                    </div>
                    <div>
                      • Workstation Grant:{" "}
                      <span className="text-[#090D16] dark:text-white">
                        ৳0 BDT
                      </span>
                    </div>
                    <div>
                      • Protocol Ledger Hash:{" "}
                      <span className="text-[#090D16] dark:text-white">
                        Pending generation
                      </span>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-slate-600 dark:text-zinc-400">
                    This offer is awaiting candidate selection and configuration.
                  </p>
                </div>
              </section>

              <section className={`${panel} p-4`}>
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs font-bold text-slate-600 dark:border-white/[0.08] dark:bg-[#202025] dark:text-zinc-400">
                      --
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-[14px] font-semibold text-[#090D16] dark:text-white">
                          No Alternate Selected
                        </h4>
                        <span className="font-mono text-xs text-slate-600 dark:text-zinc-400">
                          —
                        </span>
                        <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-[#E5933A]">
                          Unassigned
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                        Contingency Standby • Unassigned
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="hidden font-mono text-xs text-slate-600 dark:text-zinc-400 sm:inline">
                      Contingency Standby
                    </span>
                    <button
                      type="button"
                      disabled
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-500 opacity-60 dark:border-white/[0.08] dark:bg-[#171A1F] dark:text-zinc-400"
                    >
                      Keep in Warm Pool
                    </button>
                  </div>
                </div>
              </section>
            </div>

            <aside className="flex min-w-0 flex-col gap-6 xl:col-span-4">
              <section className={`${panel} p-4`}>
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-white/[0.08]">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-base font-semibold text-[#090D16] dark:text-white">
                      <Clock3
                        aria-hidden="true"
                        className="size-4 text-slate-500 dark:text-zinc-400"
                      />
                      Stage Transition Audit
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      Awaiting candidate and offer verification
                    </p>
                  </div>
                  <span className={neutralBadge}>0 / 5 Pending</span>
                </div>
                <div className="mt-2 divide-y divide-slate-200 dark:divide-white/[0.08]">
                  {[
                    [
                      "Deterministic Score Cutoff",
                      "Pending",
                      "Awaiting candidate score.",
                    ],
                    [
                      "Panelist Verdict Consensus",
                      "Pending",
                      "Awaiting panelist evaluations.",
                    ],
                    [
                      "Identity & Snapshot Trail Review",
                      "Pending",
                      "Awaiting candidate verification.",
                    ],
                    [
                      "Compensation Band Check",
                      "Pending",
                      "Awaiting compensation configuration.",
                    ],
                    ["VP Engineering Sign-off", "Pending", "Awaiting approval."],
                  ].map(([title, meta, detail]) => (
                    <div key={title} className="flex items-start gap-2.5 py-2.5">
                      <Clock3
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-slate-400 dark:text-zinc-500"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[13px] font-medium text-[#090D16] dark:text-white">
                            {title}
                          </p>
                          <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                            {meta}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-zinc-400">
                          {detail}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className={`${panel} p-4`}>
                <h3 className="mb-3 flex items-center gap-1.5 text-base font-semibold text-[#090D16] dark:text-white">
                  <ShieldCheck
                    aria-hidden="true"
                    className="size-4 text-[#D4621A]"
                  />
                  Security &amp; Legal Controls
                </h3>
                <div className="space-y-2.5 font-mono text-xs">
                  <div className={`${inset} p-2.5`}>
                    <p className="text-slate-600 dark:text-zinc-400">
                      Signing Ledger Token:
                    </p>
                    <p className="mt-0.5 break-all text-[#090D16] dark:text-white">
                      sha256-pending...
                    </p>
                  </div>
                  <div
                    className={`${inset} flex items-center justify-between p-2.5`}
                  >
                    <span className="text-slate-600 dark:text-zinc-400">
                      NDA &amp; IP Annex 4.1:
                    </span>
                    <span className="font-semibold text-slate-700 dark:text-zinc-300">
                      Pending
                    </span>
                  </div>
                  <div
                    className={`${inset} flex items-center justify-between p-2.5`}
                  >
                    <span className="text-slate-600 dark:text-zinc-400">
                      Offer Acceptance Route:
                    </span>
                    <span className="font-medium text-[#090D16] dark:text-white">
                      Awaiting
                    </span>
                  </div>
                </div>
                <div className={`${inset} mt-4 p-3`}>
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#090D16] dark:text-white">
                    <Scale
                      aria-hidden="true"
                      className="size-4 text-emerald-700 dark:text-emerald-400"
                    />
                    Strict Meritocracy Standard
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                    TalentGraph guarantees candidate selection and rank are 100%
                    immune to sponsored promotion. Placement is mathematically
                    bounded to proven competence.
                  </p>
                </div>
              </section>

              <section className={`${panel} flex flex-col gap-2.5 p-4`}>
                <h4 className="font-mono text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                  Offer Actions
                </h4>
                <button
                  type="button"
                  disabled
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4621A] px-4 py-2.5 text-sm font-semibold text-[#18181B] opacity-60 shadow-sm"
                >
                  <MailCheck aria-hidden="true" className="size-4" />
                  Awaiting Candidate Selection
                </button>
                <button
                  type="button"
                  disabled
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-500 opacity-60 dark:border-white/[0.08] dark:bg-[#171A1F] dark:text-zinc-400"
                >
                  <Download aria-hidden="true" className="size-4" />
                  Legal Pack Unavailable (No Offer Draft)
                </button>
                <button
                  type="button"
                  disabled
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs text-slate-500 opacity-60 dark:text-zinc-400"
                >
                  <PauseCircle aria-hidden="true" className="size-4" />
                  Place Alternate on Warm Hold (Unavailable)
                </button>
              </section>
            </aside>
          </div>
        </div>

        <footer className="mt-auto border-t border-slate-200 py-4 text-xs text-slate-600 dark:border-white/[0.08] dark:text-zinc-400">
          <div className="mx-auto flex max-w-[1360px] flex-col items-center justify-between gap-2 md:flex-row">
            <span className="font-semibold text-[#090D16] dark:text-white">
              TalentGraph Ground Truth Protocol
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                className="hover:text-[#090D16] dark:hover:text-white"
                href="/recruiter/settings"
              >
                Recruiter Settings
              </Link>
              <span aria-hidden="true">•</span>
              <span>
                © 2026 TalentGraph Inc. Ground truth recruitment. All rights
                reserved.
              </span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
