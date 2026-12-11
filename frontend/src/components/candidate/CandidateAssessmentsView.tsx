"use client";

import {
  Apple,
  ArrowRight,
  BadgeCheck,
  Camera,
  Check,
  CircleDollarSign,
  ClipboardList,
  Code2,
  ExternalLink,
  LockKeyhole,
  QrCode,
  Send,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { useCandidateApplications } from "@/hooks";
import { useAuth } from "@/providers/authProvider";

const pairingUri = "TG://ASSESSMENTS/PAIR-INIT";
const cardClassName =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#121417] sm:p-5";
const primaryButtonClassName =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#090D16] transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:text-[#0B0C0E] dark:focus-visible:ring-offset-[#121417]";
const secondaryButtonClassName =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-200 dark:hover:bg-[#202124]";

const evaluationDomains = [
  "Go Mutex Contention",
  "Raft Heartbeat & Election Leases",
  "Kafka Partition Rebalance Lag",
  "eBPF TC Socket Filter Drops",
  "Distributed Idempotency Keys",
];

interface MetricCardProps {
  label: string;
  value: string;
  status: string;
  detail: string;
  icon: LucideIcon;
  iconClassName: string;
  valueClassName?: string;
}

function MetricCard({
  label,
  value,
  status,
  detail,
  icon: Icon,
  iconClassName,
  valueClassName = "text-slate-900 dark:text-slate-100",
}: MetricCardProps) {
  return (
    <article className="flex min-h-32 min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#121417]">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h2 className="min-w-0 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
          {label}
        </h2>
        <span
          className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${iconClassName}`}
        >
          <Icon aria-hidden="true" className="size-4" />
        </span>
      </div>
      <div className="mt-3 min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <p className={`text-2xl font-bold leading-none ${valueClassName}`}>
            {value}
          </p>
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            {status}
          </span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {detail}
        </p>
      </div>
    </article>
  );
}

function HardwareRow({
  label,
  value,
  positive = false,
}: {
  label: string;
  value: string;
  positive?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-b border-slate-200 py-2 last:border-b-0 dark:border-white/10">
      <span className="text-xs text-slate-600 dark:text-slate-400">{label}</span>
      <span
        className={`text-right text-xs font-semibold ${
          positive
            ? "text-emerald-700 dark:text-emerald-400"
            : "text-slate-800 dark:text-slate-200"
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function CharterBlock({
  icon: Icon,
  title,
  children,
  iconClassName,
}: {
  icon: LucideIcon;
  title: string;
  children: string;
  iconClassName: string;
}) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E]">
      <Icon
        aria-hidden="true"
        className={`mt-0.5 size-4 shrink-0 ${iconClassName}`}
      />
      <div className="min-w-0">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          {title}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {children}
        </p>
      </div>
    </div>
  );
}

export function CandidateAssessmentsView() {
  const { user } = useAuth();
  const { data: appsRes } = useCandidateApplications(
    { limit: 50 },
    Boolean(user),
  );
  const [actionMessage, setActionMessage] = useState("");
  const [isPairingQrOpen, setIsPairingQrOpen] = useState(false);

  const applications = appsRes?.data ?? [];
  const pendingAssessments = applications.filter(
    (app) => app.status === "ASSESSMENT_PENDING" || Boolean(app.job.assessment),
  );
  const completedAttempts = applications.flatMap((app) =>
    app.assessmentAttempts
      .filter((attempt) => attempt.isScorePublished || attempt.status === "REVIEWED")
      .map((attempt) => ({
        ...attempt,
        jobTitle: app.job.title,
        companyName: app.job.company.name,
      })),
  );

  const showActionMessage = (message: string) => {
    setActionMessage(message);
  };

  return (
    <div className="mx-auto min-w-0 max-w-[1440px] overflow-x-clip">
      <div className="flex min-w-0 flex-col gap-4 pb-8 sm:gap-5">
        <header className="flex min-w-0 flex-col justify-between gap-4 xl:flex-row xl:items-end">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-amber-600 dark:bg-amber-400"
                />
                {pendingAssessments.length} Required Assessments Pending
              </span>
              <span className="font-mono text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-400">
                CLIENT_ENFORCED_SANDBOX
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
              Assessment Center
            </h1>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-400 sm:text-sm">
              Proctored multi-modal technical evaluations &amp; mobile sandbox
              integrity audit. Timed tests are executed exclusively on the
              TalentGraph Mobile App to ensure non-tampered biometric
              verification.
            </p>
          </div>

          <section
            aria-label="Paired node status"
            className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-[#121417] sm:justify-start"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-label="No device paired"
                className="size-2.5 shrink-0 rounded-full bg-slate-400 dark:bg-slate-600"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Paired Node
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  No Device Paired
                </p>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Unlinked
                </p>
              </div>
            </div>
            <button
              className={secondaryButtonClassName}
              onClick={() =>
                showActionMessage(
                  "No device is paired yet. Scan the pairing code in Mobile Station Bridge to begin.",
                )
              }
              type="button"
            >
              <Smartphone aria-hidden="true" className="size-4 text-sky-600 dark:text-sky-400" />
              Pair / Ping Device
            </button>
          </section>
        </header>

        <section
          aria-label="Assessment overview"
          className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          <MetricCard
            detail="Employer invites appear here"
            icon={ClipboardList}
            iconClassName="bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
            label="Active Invitation"
            status={pendingAssessments.length > 0 ? "Pending Mobile" : "None Pending"}
            value={String(pendingAssessments.length).padStart(2, "0")}
          />
          <MetricCard
            detail="Published assessment scores"
            icon={BadgeCheck}
            iconClassName="bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300"
            label="Completed Evals"
            status={`${completedAttempts.length} Released`}
            value={String(completedAttempts.length).padStart(2, "0")}
          />
          <MetricCard
            detail="0/0 Snapshots Verified"
            icon={ShieldCheck}
            iconClassName="bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
            label="Biometric Integrity"
            status="0 Flags"
            value="--"
            valueClassName="text-emerald-700 dark:text-emerald-400"
          />
          <MetricCard
            detail="Employer-mandated · 0 Quota used"
            icon={Wallet}
            iconClassName="bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300"
            label="Execution Cost"
            status="Free Tier"
            value="৳0.00"
          />
        </section>

        {actionMessage && (
          <p
            aria-live="polite"
            className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-900 dark:border-orange-400/20 dark:bg-orange-500/10 dark:text-orange-200"
            role="status"
          >
            {actionMessage}
          </p>
        )}

        <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-12 xl:gap-5">
          <section
            aria-label="Assessments and transcripts"
            className="flex min-w-0 flex-col gap-4 xl:col-span-8 xl:gap-5"
          >
            <section
              aria-labelledby="mobile-assessment-heading"
              className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#121417]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#F8FAFC] px-4 py-3 dark:border-white/10 dark:bg-[#191C20] sm:px-5">
                <span className="inline-flex items-center gap-1.5 rounded bg-amber-100 px-2 py-1 text-xs font-bold uppercase tracking-wide text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                  <ClipboardList aria-hidden="true" className="size-3.5" />
                  {pendingAssessments.length > 0
                    ? `${pendingAssessments.length} active invitation(s)`
                    : "No active invitation"}
                </span>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {pendingAssessments.length} required assessments
                </span>
              </div>

              <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-5">
                <div>
                  <h2
                    className="text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg"
                    id="mobile-assessment-heading"
                  >
                    {pendingAssessments.length > 0
                      ? "Employer-Mandated Mobile Assessments"
                      : "No active mobile assessment invitations"}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400 sm:text-sm">
                    {pendingAssessments.length > 0
                      ? "Complete these required assessments in the TalentGraph Mobile App."
                      : "Employer-mandated evaluations will appear here when an invitation is issued. Your assessment remains unassigned until then."}
                  </p>
                </div>

                {pendingAssessments.length > 0 && (
                  <ul className="space-y-2">
                    {pendingAssessments.map((app) => (
                      <li
                        key={app.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-xs dark:border-white/10 dark:bg-[#0B0C0E]"
                      >
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">
                            {app.job.assessment?.title || app.job.title}
                          </p>
                          <p className="text-slate-600 dark:text-zinc-400">
                            {app.job.company.name} · {app.job.title}
                            {app.job.assessment
                              ? ` · ${Math.round(app.job.assessment.overallDurationSecs / 60)} min (${app.job.assessment.questionCount} questions)`
                              : ""}
                          </p>
                        </div>
                        <span className="rounded bg-amber-500/15 px-2 py-1 font-semibold text-amber-800 dark:text-amber-300">
                          {app.status.replaceAll("_", " ")}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="rounded-xl bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E] sm:p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                    Evaluation domain scope preview
                  </h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {evaluationDomains.map((domain) => (
                      <span
                        key={domain}
                        className="inline-flex max-w-full items-start gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium leading-snug text-slate-800 dark:border-white/10 dark:bg-[#14171B] dark:text-slate-200"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-1 size-1.5 shrink-0 rounded-full bg-orange-500"
                        />
                        {domain}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-orange-200 bg-orange-50/70 p-3 dark:border-orange-400/20 dark:bg-orange-500/5 sm:flex-row sm:items-center sm:justify-between sm:p-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <LockKeyhole
                      aria-hidden="true"
                      className="mt-0.5 size-5 shrink-0 text-orange-700 dark:text-orange-400"
                    />
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Live Examination Locked to Mobile Client
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        Browser testing is disabled. Timed evaluations run in
                        the TalentGraph Mobile Sandbox with randomized optical
                        checks.
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 self-start rounded bg-white px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-wide text-slate-700 dark:bg-[#141414] dark:text-slate-300 sm:self-center">
                    Strict Mobile Only
                  </span>
                </div>

                <div className="flex min-w-0 flex-col gap-2 border-t border-slate-200 pt-4 dark:border-white/10 sm:flex-row sm:flex-wrap sm:items-center">
                  <button
                    className={`${primaryButtonClassName} w-full sm:w-auto`}
                    onClick={() =>
                      showActionMessage(
                        "No assessment invitation is active and no device is paired, so no deep link was sent.",
                      )
                    }
                    type="button"
                  >
                    <Send aria-hidden="true" className="size-4" />
                    Send Deep Link to Mobile App
                  </button>
                  <button
                    className={`${secondaryButtonClassName} w-full sm:w-auto`}
                    onClick={() => setIsPairingQrOpen(true)}
                    type="button"
                  >
                    <QrCode aria-hidden="true" className="size-4" />
                    Show Pairing QR
                  </button>
                  <a
                    className="inline-flex min-h-10 items-center justify-center gap-1 px-2 text-xs font-semibold text-sky-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-sky-300 sm:ml-auto"
                    href="#preflight-checklist"
                  >
                    View Biometric Preflight Checklist
                    <ArrowRight aria-hidden="true" className="size-3.5" />
                  </a>
                </div>
              </div>
            </section>

            <section
              aria-labelledby="audited-transcripts-heading"
              className="flex min-w-0 flex-col gap-3"
            >
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h2
                    className="text-base font-bold text-slate-900 dark:text-slate-100"
                    id="audited-transcripts-heading"
                  >
                    Audited Assessment Transcripts
                  </h2>
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-300">
                    {completedAttempts.length} Released
                  </span>
                </div>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Employer Decoupled Provenance
                </span>
              </div>

              {completedAttempts.length > 0 ? (
                <ul className="space-y-2.5">
                  {completedAttempts.map((attempt) => (
                    <li
                      key={attempt.id}
                      className={`${cardClassName} flex flex-wrap items-center justify-between gap-3`}
                    >
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {attempt.jobTitle}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-zinc-400">
                          {attempt.companyName} · Completed{" "}
                          {attempt.completedAt
                            ? new Date(attempt.completedAt).toLocaleDateString()
                            : "In progress"}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#E85D04] dark:text-[#F97316]">
                        {attempt.totalScore !== null
                          ? `${attempt.totalScore} pts`
                          : "Score Pending"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className={`${cardClassName} flex flex-col items-center gap-2 py-8 text-center sm:py-10`}>
                  <span className="flex size-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-[#0B0C0E] dark:text-slate-400">
                    <BadgeCheck aria-hidden="true" className="size-5" />
                  </span>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    No audited transcripts recorded yet
                  </h3>
                  <p className="max-w-xl text-xs leading-relaxed text-slate-600 dark:text-slate-400 sm:text-sm">
                    Completed mobile evaluations and Proofline AST node signatures
                    will appear here once ratified.
                  </p>
                </div>
              )}
            </section>
          </section>

          <aside
            aria-label="Assessment device and policy information"
            className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-5 xl:col-span-4 xl:gap-5"
          >
            <section className={`${cardClassName} flex flex-col gap-4`}>
              <div className="flex min-w-0 items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Smartphone
                    aria-hidden="true"
                    className="size-5 shrink-0 text-orange-600 dark:text-orange-400"
                  />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Mobile Station Bridge
                  </h2>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-300">
                    Unpaired
                  </span>
                  <span className="rounded bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                    Ready
                  </span>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Scan the pairing code with the TalentGraph Mobile App to
                initialize the device pairing flow.
              </p>

              <div className="flex min-w-0 flex-col items-center gap-3 rounded-xl bg-[#F8FAFC] p-4 dark:bg-[#0B0C0E]">
                <div className="rounded-lg bg-white p-3 shadow-sm ring-1 ring-slate-200 dark:ring-white/10">
                  <QRCodeSVG
                    bgColor="#FFFFFF"
                    className="size-36"
                    fgColor="#090D16"
                    includeMargin
                    level="M"
                    title="Pairing QR code"
                    value={pairingUri}
                  />
                </div>
                <div className="min-w-0 text-center">
                  <p className="break-all font-mono text-xs font-bold tracking-wide text-orange-700 dark:text-orange-400">
                    {pairingUri}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Session Token • Cryptographically Locked
                  </p>
                </div>
              </div>

              <div className="flex flex-col">
                <HardwareRow
                  label="Hardware Binding"
                  value="Awaiting Device"
                />
                <HardwareRow
                  label="OS Kernel / App"
                  value="Not Connected"
                />
                <HardwareRow
                  label="Optical Biometrics"
                  positive
                  value="Ready for Calibration"
                />
                <HardwareRow
                  label="Integrity Attestation"
                  positive
                  value="Pending Play Integrity"
                />
              </div>

              <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
                <button
                  className={secondaryButtonClassName}
                  onClick={() =>
                    showActionMessage(
                      "The Google Play download destination is not configured in this preview.",
                    )
                  }
                  type="button"
                >
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                  Google Play
                </button>
                <button
                  className={secondaryButtonClassName}
                  onClick={() =>
                    showActionMessage(
                      "The App Store TestFlight destination is not configured in this preview.",
                    )
                  }
                  type="button"
                >
                  <Apple aria-hidden="true" className="size-3.5" />
                  App Store (TestFlight)
                </button>
              </div>
            </section>

            <section
              className={`${cardClassName} flex flex-col gap-4`}
              id="preflight-checklist"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck
                  aria-hidden="true"
                  className="size-5 shrink-0 text-emerald-700 dark:text-emerald-400"
                />
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Platform Proctoring Charter
                </h2>
              </div>

              <div className="flex flex-col gap-2">
                <CharterBlock
                  icon={BadgeCheck}
                  iconClassName="text-orange-700 dark:text-orange-400"
                  title="Human-in-the-Loop Guarantee"
                >
                  AI and computer vision models are investigative aids, never
                  auto-bans. Any integrity anomaly requires manual ratification
                  by the employer&apos;s Engineering Lead.
                </CharterBlock>
                <CharterBlock
                  icon={Camera}
                  iconClassName="text-sky-700 dark:text-sky-400"
                  title="The 5 Snapshot Fixed Rule"
                >
                  Exactly 5 random front-camera frames are recorded during
                  mobile execution. Video streaming is never performed,
                  conserving candidate cellular bandwidth.
                </CharterBlock>
                <CharterBlock
                  icon={CircleDollarSign}
                  iconClassName="text-emerald-700 dark:text-emerald-400"
                  title="Zero Candidate Fee (৳0)"
                >
                  Employer-mandated assessments are free and do not deduct from
                  your monthly repository sync quota.
                </CharterBlock>
              </div>

              <div className="flex flex-col gap-2 rounded-lg bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E]">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Biometric Preflight Readiness
                </h3>
                {[
                  "Room ambient lighting > 150 lux",
                  "Foreground single-user facial plane centered",
                  "Single device screen lock permissions granted",
                ].map((checklistItem) => (
                  <p
                    className="flex items-start gap-2 text-xs leading-relaxed text-emerald-700 dark:text-emerald-400"
                    key={checklistItem}
                  >
                    <Check
                      aria-hidden="true"
                      className="mt-0.5 size-3.5 shrink-0"
                    />
                    {checklistItem}
                  </p>
                ))}
              </div>
            </section>

            <section className={`${cardClassName} flex flex-col gap-4`}>
              <div className="flex min-w-0 items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Code2
                    aria-hidden="true"
                    className="size-5 shrink-0 text-orange-600 dark:text-orange-400"
                  />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Practice &amp; Calibration
                  </h2>
                </div>
                <span className="shrink-0 rounded bg-orange-100 px-2 py-1 text-xs font-bold text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">
                  ৳299/mo
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Employer assessments are always free. Upgrade to Candidate
                Premium to unlock on-demand mobile practice sandbox katas,
                system design mock runs, and raw AST lineage replays.
              </p>
              <div className="flex min-w-0 flex-col gap-3 rounded-lg bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E] min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Practice Go &amp; Distributed Katas
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    Unlimited sandbox simulations
                  </p>
                </div>
                <Link
                  className={`${secondaryButtonClassName} w-full min-[420px]:w-auto`}
                  href="/candidate/subscription"
                >
                  Upgrade
                </Link>
              </div>
            </section>
          </aside>
        </div>
      </div>

      {isPairingQrOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setIsPairingQrOpen(false);
            }
          }}
        >
          <section
            aria-labelledby="pairing-qr-title"
            aria-modal="true"
            className="relative flex w-full max-w-sm flex-col items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 text-center shadow-2xl dark:border-white/10 dark:bg-[#121417] sm:p-6"
            role="dialog"
          >
            <button
              aria-label="Close pairing QR"
              className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              onClick={() => setIsPairingQrOpen(false)}
              type="button"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
            <span className="flex size-10 items-center justify-center rounded-full bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">
              <QrCode aria-hidden="true" className="size-5" />
            </span>
            <div>
              <h2
                className="text-lg font-bold text-slate-900 dark:text-slate-100"
                id="pairing-qr-title"
              >
                Pair a Mobile Device
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Scan this unassigned pairing code with the TalentGraph Mobile
                App.
              </p>
            </div>
            <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200 dark:ring-white/10">
              <QRCodeSVG
                bgColor="#FFFFFF"
                className="size-56 max-w-full"
                fgColor="#090D16"
                includeMargin
                level="M"
                title="Pairing QR code"
                value={pairingUri}
              />
            </div>
            <p className="break-all font-mono text-xs font-semibold text-orange-700 dark:text-orange-400">
              {pairingUri}
            </p>
            <button
              className={`${secondaryButtonClassName} w-full`}
              onClick={() => setIsPairingQrOpen(false)}
              type="button"
            >
              Close
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
