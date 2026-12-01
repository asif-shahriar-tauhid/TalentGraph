"use client";

import { useState, type ReactNode } from "react";

interface FormalOfferViewProps {
  jobId?: string;
}

function Icon({ children, className = "text-[18px]" }: { children: ReactNode; className?: string }) {
  return <span aria-hidden="true" className={`material-symbols-outlined ${className}`}>{children}</span>;
}

export default function FormalOfferView({ jobId }: FormalOfferViewProps) {
  const requisition = jobId ? `#${jobId}` : "#UNASSIGNED";
  const [feedback, setFeedback] = useState("");
  const panel =
    "rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]";
  const inset =
    "rounded-lg border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]";

  return (
    <div className="formal-offer-view min-w-0 w-full overflow-x-clip bg-[#F8FAFC] text-[#090D16] dark:bg-[#0B0C0E] dark:text-white">
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap" />
      <main className="flex min-w-0 flex-col bg-[#F8FAFC] font-[Inter,sans-serif] dark:bg-[#0B0C0E]">
        <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 py-2 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#0B0C0E]/95 sm:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-slate-600 dark:text-zinc-400">
            <span>Recruiter</span><span className="text-slate-400 dark:text-[#3F3F46]">/</span><span>Jobs</span><span className="text-slate-400 dark:text-[#3F3F46]">/</span>
            <span className="font-semibold text-[#D4621A]">{requisition}</span><span className="text-slate-400 dark:text-[#3F3F46]">/</span>
            <span className="text-[#090D16] dark:text-white">Hiring Pipeline • Final Decision &amp; Offer</span>
          </div>
          <button type="button" className="ml-2 flex shrink-0 items-center gap-1.5 rounded border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-[#090D16] hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#121417] dark:text-white dark:hover:bg-[#202025]" onClick={() => setFeedback("Timeline Log opened.")}>
            <Icon className="text-[16px]">history</Icon><span>Timeline Log</span>
          </button>
        </div>

        <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6 px-4 py-6 sm:px-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="min-w-0">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className="rounded border border-orange-200 bg-orange-50 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#D4621A] dark:border-[#522915] dark:bg-[#2E1810]">STAGE 4 / 4 • AWAITING CANDIDATE</span>
                <span className="flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400"><Icon className="text-[13px]">format_image_left</Icon>Protocol Standing: Unverified • Pending</span>
              </div>
              <h1 className="text-[28px] font-bold leading-[36px] tracking-[-0.015em] text-[#090D16] dark:text-white">Final Decision &amp; Formal Offer Protocol</h1>
              <p className="mt-0.5 break-words text-[14px] leading-5 text-slate-600 dark:text-zinc-400">Role: <span className="font-medium text-[#090D16] dark:text-white">No Active Role Selected</span> • Requisition: <span className="font-mono text-[#090D16] dark:text-white">{requisition}</span> • Awaiting Primary Candidate</p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button type="button" className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-medium text-[#090D16] hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#121417] dark:text-white dark:hover:bg-[#202025]" onClick={() => setFeedback("Audit Proofline opened.")}><Icon className="text-[16px]">visibility</Icon>Audit Proofline</button>
              <button type="button" disabled className="flex items-center gap-1.5 rounded-lg bg-[#D4621A] px-3.5 py-2 text-[13px] font-semibold text-[#18181B] shadow-sm hover:bg-[#BF5313]"><Icon className="text-[18px]">send</Icon>Awaiting Candidate Selection</button>
            </div>
          </div>
          {feedback && <div role="status" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12px] text-slate-600 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-400">{feedback}</div>}

          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/[0.08] dark:bg-[#121417] md:grid-cols-4">
            {[
              ["✓","1. Under Review","0 Screened","Pending"],
              ["✓","2. Shortlisted","0 Verified","Pending"],
              ["✓","3. Technical Stage","0 Evaluated","Pending"],
            ].map(([mark,title,detail,status]) => (
              <div key={title} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-3 dark:border-white/[0.08] dark:bg-[#121417]">
                <div className="flex items-center gap-2.5"><div className="flex size-6 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 font-mono text-[11px] font-bold text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400">{mark}</div><div><p className="text-[13px] font-semibold text-[#090D16] dark:text-white">{title}</p><p className="text-[11px] text-slate-600 dark:text-zinc-400">{detail}</p></div></div>
                <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400">{status}</span>
              </div>
            ))}
            <div className="flex items-center justify-between rounded-lg border border-orange-200 bg-orange-50 p-3 shadow-inner dark:border-[#642D11] dark:bg-[#24150D]"><div className="flex items-center gap-2.5"><div className="flex size-6 items-center justify-center rounded-full bg-[#D4621A] font-mono text-[11px] font-bold text-[#18181B]">4</div><div><p className="text-[13px] font-semibold text-[#B45309] dark:text-[#FFB691]">4. Decision &amp; Offer</p><p className="text-[11px] text-amber-700 dark:text-[#D88F68]">Awaiting Candidate</p></div></div><span className="rounded border border-orange-300 bg-orange-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#B45309] dark:border-[#7A3614] dark:bg-[#421D0A] dark:text-[#FFB691]">PENDING</span></div>
          </div>

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            <div className="flex min-w-0 flex-col gap-6 lg:col-span-8">
              <section className={`${panel} overflow-hidden p-6`}>
                <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 dark:border-white/[0.08] sm:flex-row sm:items-center">
                  <div className="flex items-start gap-3.5"><div className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-orange-200 bg-gradient-to-br from-orange-50 to-white text-lg font-bold text-[#D4621A] dark:border-[#44281A] dark:from-[#2D1B11] dark:to-[#161619] dark:text-[#E56218]">--</div><div><div className="flex flex-wrap items-center gap-2"><h2 className="text-[20px] font-bold leading-7 tracking-[-0.01em] text-[#090D16] dark:text-white">No Candidate Selected</h2><span className="flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400"><Icon className="text-[13px]">verified_user</Icon>Unranked</span></div><p className="mt-0.5 text-[13px] text-slate-600 dark:text-zinc-400">Status: Unranked • Awaiting candidate selection</p></div></div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5 px-3.5 dark:border-white/[0.08] dark:bg-[#121417] sm:text-right"><p className="font-mono text-[10px] uppercase text-slate-600 dark:text-zinc-400">Composite Score</p><div className="flex items-baseline gap-1.5 sm:justify-end"><span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[26px] font-bold leading-none tabular-nums text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400">0.00</span><span className="font-mono text-[11px] text-slate-600 dark:text-zinc-400">/ 100</span></div><p className="font-mono text-[10px] text-slate-600 dark:text-zinc-400">No Cohort Data</p></div>
                </div>
                <div className="border-b border-slate-200 py-4 dark:border-white/[0.08]">
                  <p className="mb-2.5 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-slate-600 dark:text-zinc-400"><Icon className="text-[14px] text-[#D4621A]">timeline</Icon>VERIFIED ARTIFACT TRAIL</p>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                    {[
                      ["code","Awaiting GitHub provenance","0","—","—"],
                      ["memory","Awaiting live assessment","0","—","—"],
                      ["badge","Awaiting CV validation","0","—","—"],
                    ].map(([icon,label,meta,detail,proof]) => (
                      <div key={label} className={`${inset} flex flex-col justify-between p-2.5`}><div className="mb-1 flex items-center justify-between"><span className="flex items-center gap-1 font-mono text-[11px] text-emerald-800 dark:text-emerald-400"><Icon className="text-[12px]">{icon}</Icon>{label}</span><span className="font-mono text-[10px] text-slate-600 dark:text-zinc-400">{meta}</span></div><p className="text-[12px] text-[#090D16] dark:text-white">{detail}</p><p className="mt-1 font-mono text-[10px] text-slate-600 dark:text-zinc-400">{proof}</p></div>
                    ))}
                  </div>
                </div>
                <div className="pt-4">
                  <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center"><div className="flex items-center gap-2"><Icon className="text-[18px] text-[#D4621A]">rate_review</Icon><h3 className="text-[16px] font-semibold text-[#090D16] dark:text-white">Technical Interview Consensus Scorecard</h3></div><div className="flex flex-wrap items-center gap-2 font-mono text-[11px]"><span className="text-slate-600 dark:text-zinc-400">Consensus Verdict:</span><span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-bold text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400">Awaiting Verdict (0.0/100)</span></div></div>
                  <div className={`${inset} mb-2.5 p-3 last:mb-0`}>
                    <p className="rounded border border-slate-200 bg-slate-50 p-2 text-[13px] italic text-slate-600 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-400">No panelist evaluations recorded yet</p>
                  </div>
                </div>
              </section>

              <section className={`${panel} p-6`}>
                <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-white/[0.08]"><div><h3 className="flex items-center gap-2 text-[16px] font-semibold text-[#090D16] dark:text-white"><Icon className="text-[18px] text-[#D4621A]">payments</Icon>Formal Compensation &amp; Term Configuration</h3><p className="mt-0.5 text-[12px] text-slate-600 dark:text-zinc-400">Awaiting compensation configuration</p></div><span className="rounded border border-orange-200 bg-orange-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#B45309] dark:border-[#642D11] dark:bg-[#24150D] dark:text-[#FFB691]">BDT Standard (৳)</span></div>
                <div className="grid grid-cols-1 gap-4 pt-4 md:grid-cols-2">
                  <div className={`${inset} flex flex-col justify-between p-3.5`}><div><span className="font-mono text-[11px] uppercase text-slate-600 dark:text-zinc-400">Proposed Base Salary (Monthly)</span><div className="mt-1 flex items-baseline gap-2"><span className="text-[24px] font-bold tabular-nums text-[#090D16] dark:text-white">৳0</span><span className="font-mono text-[12px] text-slate-600 dark:text-zinc-400">/ month</span></div></div><div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 font-mono text-[11px] dark:border-white/[0.08]"><span className="text-slate-600 dark:text-zinc-400">Annualized:</span><span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400">৳0 BDT</span></div></div>
                  <div className={`${inset} flex flex-col justify-between p-3.5`}><div><span className="font-mono text-[11px] uppercase text-slate-600 dark:text-zinc-400">Signing Bonus</span><div className="mt-1 flex items-baseline gap-2"><span className="text-[24px] font-bold tabular-nums text-[#090D16] dark:text-white">৳0</span><span className="font-mono text-[12px] text-slate-600 dark:text-zinc-400">BDT</span></div></div><div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 font-mono text-[11px] dark:border-white/[0.08]"><span className="text-slate-600 dark:text-zinc-400">Disbursement:</span><span className="font-medium text-[#090D16] dark:text-white">Unassigned</span></div></div>
                  <div className={`${inset} p-3.5`}><span className="font-mono text-[11px] uppercase text-slate-600 dark:text-zinc-400">Equity</span><p className="mt-1 font-semibold text-[#090D16] dark:text-white">0.00%</p><p className="mt-0.5 text-[12px] text-slate-600 dark:text-zinc-400">Unassigned</p></div>
                  <div className={`${inset} p-3.5`}><span className="font-mono text-[11px] uppercase text-slate-600 dark:text-zinc-400">Work Arrangement</span><p className="mt-1 flex items-center gap-1.5 font-semibold text-[#090D16] dark:text-white"><Icon className="text-[16px] text-emerald-800 dark:text-emerald-400">apartment</Icon>Unassigned</p><p className="mt-0.5 text-[12px] text-slate-600 dark:text-zinc-400">Unassigned</p></div>
                  <div className={`${inset} p-3.5`}><span className="font-mono text-[11px] uppercase text-slate-600 dark:text-zinc-400">Equipment Grant</span><p className="mt-1 font-semibold text-[#090D16] dark:text-white">৳0 BDT</p><p className="mt-0.5 text-[12px] text-slate-600 dark:text-zinc-400">Unassigned</p></div>
                  <div className={`${inset} p-3.5`}><span className="font-mono text-[11px] uppercase text-slate-600 dark:text-zinc-400">Offer Lifecycle &amp; Target Start</span><div className="mt-1 flex items-center justify-between"><div><p className="text-[13px] font-semibold text-[#090D16] dark:text-white">Target Start Date</p><p className="font-mono text-[12px] text-emerald-800 dark:text-emerald-400">Not Set</p></div><div className="text-right"><p className="text-[13px] font-semibold text-[#090D16] dark:text-white">Validity Window</p><p className="font-mono text-[12px] text-amber-700 dark:text-[#F59E0B]">Not Configured</p></div></div></div>
                </div>
              </section>

              <section className={`${panel} p-6`}>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-white/[0.08]"><div className="flex items-center gap-2"><Icon className="text-[18px] text-[#D4621A]">description</Icon><h3 className="text-[16px] font-semibold text-[#090D16] dark:text-white">Formal Letterhead Dispatch Preview</h3></div><span className="flex items-center gap-1 font-mono text-[11px] text-slate-600 dark:text-zinc-400"><Icon className="text-[14px]">lock</Icon>Proofline SHA-256 Embedded</span></div>
                <div className="relative mt-4 overflow-hidden rounded-lg border border-slate-200 bg-white p-4 font-mono text-[12px] leading-relaxed text-slate-600 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-400"><div className="pointer-events-none absolute -bottom-8 -right-8 select-none opacity-5"><Icon className="text-[180px]">verified</Icon></div><div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2 dark:border-white/[0.08]"><span className="font-semibold text-[#090D16] dark:text-white">TIGERIT BANGLADESH LTD. // TALENT ACQUISITION PROTOCOL</span><span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400">PENDING</span></div><p className="mb-2">Dear <span className="font-semibold text-[#090D16] dark:text-white">[Candidate Name]</span>,</p><p className="mb-2">Formal offer draft for <span className="font-medium text-[#090D16] dark:text-white">[Selected Role] ({requisition})</span> is awaiting candidate selection and configuration. Score: <span className="rounded border border-emerald-200 bg-emerald-50 px-1 py-0.5 font-semibold text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400">0.00/100</span></p><div className="my-2 grid grid-cols-1 gap-2 rounded border border-slate-200 bg-white p-2.5 text-[11px] text-slate-600 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-400 sm:grid-cols-2"><div>• Role Band: <span className="text-[#090D16] dark:text-white">Unassigned</span></div><div>• Monthly Base: <span className="text-emerald-800 dark:text-emerald-400">৳0 BDT</span></div><div>• Workstation Grant: <span className="text-[#090D16] dark:text-white">৳0 BDT</span></div><div>• Protocol Ledger Hash: <span className="text-[#090D16] dark:text-white">0x000000...0000</span></div></div><p className="mt-2 text-[11px] text-slate-600 dark:text-zinc-400">This offer is awaiting candidate selection and configuration.</p></div>
              </section>

              <section className={`${panel} p-4`}>
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><div className="flex items-center gap-3"><div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs font-bold text-slate-600 dark:border-white/[0.08] dark:bg-[#202025] dark:text-zinc-400">--</div><div><div className="flex flex-wrap items-center gap-2"><h4 className="text-[14px] font-semibold text-[#090D16] dark:text-white">No Alternate Selected</h4><span className="font-mono text-[11px] text-slate-600 dark:text-zinc-400">—</span><span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-[#E5933A]">Unassigned</span></div><p className="mt-0.5 text-[12px] text-slate-600 dark:text-zinc-400">Contingency Standby • Unassigned</p></div></div><div className="flex items-center gap-2"><span className="hidden font-mono text-[11px] text-slate-600 dark:text-zinc-400 sm:inline">Contingency Standby</span><button type="button" className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[12px] text-[#090D16] hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#121417] dark:text-white dark:hover:bg-[#202025]" onClick={() => setFeedback("Alternate placed on warm hold with auto-notify.")}>Keep in Warm Pool</button></div></div>
              </section>
            </div>
            <aside className="flex min-w-0 flex-col gap-6 lg:col-span-4">
              <section className={`${panel} p-4`}>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-white/[0.08]"><div><h3 className="flex items-center gap-1.5 text-[16px] font-semibold text-[#090D16] dark:text-white"><Icon className="text-[18px] text-emerald-800 dark:text-emerald-400">task_alt</Icon>Stage Transition Audit</h3><p className="text-[11px] text-slate-600 dark:text-zinc-400">Awaiting candidate and offer verification</p></div><span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400">0 / 5 Pending</span></div>
                <div className="mt-2 divide-y divide-slate-200 dark:divide-white/[0.08]">
                  {[
                    ["Deterministic Score Cutoff","Pending","Awaiting candidate score."],
                    ["Panelist Verdict Consensus","Pending","Awaiting panelist evaluations."],
                    ["Identity & Biometric Check","Pending","Awaiting candidate verification."],
                    ["Compensation Band Check","Pending","Awaiting compensation configuration."],
                    ["VP Engineering Sign-off","Pending","Awaiting approval."],
                  ].map(([title,meta,detail]) => (
                    <div key={title} className="flex items-start gap-2.5 py-2.5"><Icon className="mt-0.5 shrink-0 text-[18px] text-emerald-800 dark:text-emerald-400">check_circle</Icon><div className="min-w-0 flex-1"><div className="flex items-center justify-between"><p className="text-[13px] font-medium text-[#090D16] dark:text-white">{title}</p><span className="font-mono text-[11px] text-emerald-800 dark:text-emerald-400">{meta}</span></div><p className="text-[11px] text-slate-600 dark:text-zinc-400">{detail}</p></div></div>
                  ))}
                </div>
              </section>
              <section className={`${panel} p-4`}>
                <h3 className="mb-3 flex items-center gap-1.5 text-[16px] font-semibold text-[#090D16] dark:text-white"><Icon className="text-[18px] text-[#D4621A]">security</Icon>Security &amp; Legal Controls</h3>
                <div className="space-y-2.5 font-mono text-[11px]"><div className={`${inset} p-2.5`}><p className="text-slate-600 dark:text-zinc-400">Signing Ledger Token:</p><p className="mt-0.5 break-all text-[#090D16] dark:text-white">sha256-pending...</p></div><div className={`${inset} flex items-center justify-between p-2.5`}><span className="text-slate-600 dark:text-zinc-400">NDA &amp; IP Annex 4.1:</span><span className="font-semibold text-emerald-800 dark:text-emerald-400">Pending</span></div><div className={`${inset} flex items-center justify-between p-2.5`}><span className="text-slate-600 dark:text-zinc-400">Offer Acceptance Route:</span><span className="font-medium text-[#090D16] dark:text-white">Awaiting</span></div></div>
                <div className={`${inset} mt-4 p-3`}><div className="mb-1 flex items-center gap-1.5 text-[12px] font-semibold text-[#090D16] dark:text-white"><Icon className="text-[15px] text-emerald-800 dark:text-emerald-400">gavel</Icon>Strict Meritocracy Standard</div><p className="text-[11px] leading-relaxed text-slate-600 dark:text-zinc-400">TalentGraph guarantees candidate selection and rank are 100% immune to sponsored promotion. Placement is mathematically bounded to proven competence.</p></div>
              </section>
              <section className={`${panel} flex flex-col gap-2.5 p-4`}>
                <h4 className="font-mono text-[11px] uppercase tracking-wider text-slate-600 dark:text-zinc-400">Offer Actions</h4>
                <button type="button" disabled className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4621A] px-4 py-2.5 text-[14px] font-semibold text-[#18181B] shadow-sm hover:bg-[#BF5313]"><Icon className="text-[19px]">mark_email_read</Icon>Awaiting Candidate Selection</button>
                <button type="button" className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[14px] font-medium text-[#090D16] hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#121417] dark:text-white dark:hover:bg-[#202025]" onClick={() => setFeedback("Download Legal Pack (PDF/Spec) initiated.")}><Icon className="text-[18px]">download</Icon>Download Legal Pack (PDF/Spec)</button>
                <button type="button" className="flex w-full items-center justify-center gap-1.5 rounded px-3 py-2 text-[12px] text-slate-600 hover:text-[#090D16] dark:text-zinc-400 dark:hover:text-white" onClick={() => setFeedback("Alternate placed on warm hold with auto-notify.")}><Icon className="text-[16px]">pause_circle</Icon>Place Alternate on Warm Hold (Auto-Notify)</button>
              </section>
            </aside>
          </div>
        </div>
        <footer className="mt-auto border-t border-slate-200 bg-[#F8FAFC] px-4 py-4 dark:border-white/[0.08] dark:bg-[#121417] sm:px-6">
          <div className="mx-auto flex max-w-[1360px] flex-col items-center justify-between gap-2 text-[12px] text-slate-600 dark:text-zinc-400 md:flex-row"><div className="flex flex-wrap items-center gap-2.5"><span className="font-semibold text-[#090D16] dark:text-white">TalentGraph Ground Truth Protocol</span><span className="text-slate-400 dark:text-[#3F3F46]">•</span><span className="text-slate-400 dark:text-[#3F3F46]">•</span></div><div className="flex items-center gap-4"><a className="hover:text-[#090D16] dark:hover:text-white" href="#">Recruiter SLA Support</a><span className="text-slate-400 dark:text-[#3F3F46]">•</span><span>© 2026 TalentGraph Inc. Ground truth recruitment. All rights reserved.</span></div></div>
        </footer>
      </main>
    </div>
  );
}
