"use client";

import {
  BadgeCheck,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  Gavel,
  GitBranch,
  Loader2,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  useCandidateApplications,
  useCandidateProfile,
  useCvBuilderBootstrap,
  useInitiatePayment,
  useMyPayments,
  useOpenPaymentInvoice,
  usePaymentEntitlements,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import type { PaymentStatus } from "@/types";

const cardClassName =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#121417] sm:p-5";

const freeEntitlements = [
  {
    title: "GitHub Code Verification (3 syncs / month)",
    description:
      "Sync up to 6 selected public repositories up to 3 times per calendar month using git-blame authorship isolation.",
  },
  {
    title: "ATS CV Builder (3 AI generations / month)",
    description:
      "Generate score-free ATS CVs from your profile and synced repos, with unlimited free edits, PDF/DOCX exports, and profile saves.",
  },
  {
    title: "Verified SkillGraph & Evidence Dossier",
    description:
      "Full SkillGraph radar, 75/25 rubric + Git metrics breakdown, clickable GitHub prooflines, and job skill-gap percentiles.",
  },
  {
    title: "Unlimited Job Discovery & Applications",
    description:
      "Zero monthly quota drain for browsing verified jobs, checking match scores, or submitting applications.",
  },
  {
    title: "Proctored Assessments (Always Free)",
    description:
      "Official employer-required mobile assessments are 100% employer-sponsored at zero candidate cost.",
  },
];

const premiumFeatures = [
  {
    title: "Expanded GitHub Sync Quota (20 / month)",
    description:
      "Run up to 20 monthly repository synchronizations compared to 3 on Free (resets on the 1st of each month, Asia/Dhaka).",
  },
  {
    title: "Expanded ATS CV Builder Quota (6 AI generations / month)",
    description:
      "Generate up to 6 tailored AI ATS CV drafts per month compared to 3 on Free, plus unlimited edits, PDF/DOCX downloads, and profile saves.",
  },
];

const PLAN_LABELS: Record<string, string> = {
  CANDIDATE_PREMIUM: "Candidate Premium",
};

function statusBadgeClasses(status: PaymentStatus) {
  switch (status) {
    case "COMPLETED":
      return "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300";
    case "PENDING":
    case "UNPAID":
    case "REFUNDED":
      return "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300";
    default:
      return "bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300";
  }
}

function statusDotColor(status: PaymentStatus) {
  switch (status) {
    case "COMPLETED":
      return "bg-emerald-500";
    case "PENDING":
    case "UNPAID":
    case "REFUNDED":
      return "bg-amber-500";
    default:
      return "bg-rose-500";
  }
}

function formatBdt(amount: string) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return `৳${amount}`;
  return `৳${num.toLocaleString("en-BD", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function FeatureRow({
  title,
  description,
  premium = false,
}: {
  title: string;
  description: string;
  premium?: boolean;
}) {
  return (
    <li className="flex min-w-0 items-start gap-2.5">
      <CheckCircle2
        aria-hidden="true"
        className={`mt-0.5 size-4 shrink-0 ${
          premium
            ? "text-orange-600 dark:text-orange-400"
            : "text-emerald-600 dark:text-emerald-400"
        }`}
      />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {title}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {description}
        </p>
      </div>
    </li>
  );
}

function QuotaCard({
  icon: Icon,
  label,
  value,
  detail,
  footnote,
  percent,
  color,
  detailClassName,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
  footnote: string;
  percent: number;
  color: "orange" | "sky" | "emerald";
  detailClassName?: string;
}) {
  const colors = {
    orange: {
      icon: "text-orange-700 dark:text-orange-300",
      bar: "bg-orange-500",
    },
    sky: { icon: "text-sky-700 dark:text-sky-300", bar: "bg-sky-500" },
    emerald: {
      icon: "text-emerald-700 dark:text-emerald-300",
      bar: "bg-emerald-500",
    },
  }[color];

  return (
    <article className={`${cardClassName} flex flex-col justify-between gap-5`}>
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            {label}
          </p>
          <p className="mt-1 break-words text-lg font-bold text-slate-900 dark:text-slate-100">
            {value}
          </p>
        </div>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-white/10">
          <Icon aria-hidden="true" className={`size-4 ${colors.icon}`} />
        </span>
      </div>
      <div className="space-y-2">
        <div
          aria-label={`${label} quota used: ${percent}%`}
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={percent}
          className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"
          role="progressbar"
        >
          <div
            className={`h-full rounded-full ${colors.bar}`}
            style={{ width: `${percent}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span className={detailClassName}>{detail}</span>
          <span>{footnote}</span>
        </div>
      </div>
    </article>
  );
}

function StatusPill({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon?: LucideIcon;
  label: string;
  value: string;
  tone: "emerald" | "sky" | "slate";
}) {
  const toneClasses = {
    emerald: "text-emerald-700 dark:text-emerald-300",
    sky: "text-sky-700 dark:text-sky-300",
    slate: "text-slate-800 dark:text-slate-200",
  }[tone];

  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#121417]">
      {Icon ? (
        <Icon aria-hidden="true" className={`size-4 shrink-0 ${toneClasses}`} />
      ) : (
        <span
          aria-hidden="true"
          className="size-2 shrink-0 rounded-full bg-emerald-500 ring-4 ring-emerald-500/10"
        />
      )}
      <div className="min-w-0">
        <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </p>
        <p className={`break-words text-xs font-semibold ${toneClasses}`}>
          {value}
        </p>
      </div>
    </div>
  );
}

export function CandidateSubscriptionView() {
  const { user } = useAuth();
  const { data: profileRes } = useCandidateProfile(Boolean(user));
  const { data: entitlementsRes } = usePaymentEntitlements(Boolean(user));
  const { data: paymentsRes, isLoading: paymentsLoading } = useMyPayments(
    { limit: 50 },
    Boolean(user),
  );
  const { data: appsRes } = useCandidateApplications(
    { limit: 50 },
    Boolean(user),
  );
  const { data: cvBootstrapRes } = useCvBuilderBootstrap(Boolean(user));
  const initiateMutation = useInitiatePayment();
  const invoiceMutation = useOpenPaymentInvoice();

  const profile = profileRes?.data;
  const entitlements =
    entitlementsRes?.data?.ownerType === "CANDIDATE"
      ? entitlementsRes.data
      : null;

  const tier = entitlements?.tier ?? profile?.subscriptionTier ?? "FREE";
  const isPremium = tier === "PREMIUM" || tier === "PRO" || tier === "TEAM";
  const periodEnd = entitlements?.activeSubscription?.currentPeriodEnd;
  const syncUsed = entitlements?.syncQuota.used ?? profile?.syncQuota?.used ?? 0;
  const syncTotal =
    entitlements?.syncQuota.total ??
    profile?.syncQuota?.total ??
    (isPremium ? 20 : 3);
  const syncPct =
    syncTotal > 0 ? Math.min(100, Math.round((syncUsed / syncTotal) * 100)) : 0;

  const cvQuota = cvBootstrapRes?.data?.quota;
  const cvUsed = cvQuota?.used ?? 0;
  const cvTotal = cvQuota?.limit ?? (isPremium ? 6 : 3);
  const cvPct =
    cvTotal > 0 ? Math.min(100, Math.round((cvUsed / cvTotal) * 100)) : 0;

  const apps = appsRes?.data ?? [];
  const activeAppsCount = apps.filter((a) => a.status !== "REJECTED").length;
  const pendingExamsCount = apps.filter(
    (a) => a.status === "ASSESSMENT_PENDING",
  ).length;
  const completedExamsCount = apps
    .flatMap((a) => a.assessmentAttempts)
    .filter((t) => t.status === "COMPLETED" || t.status === "REVIEWED").length;

  const payments = paymentsRes?.data ?? [];

  const downloadLedger = () => {
    const values = [
      ["Invoice ID", "Date (BST)", "Plan", "Amount", "Gateway & TrxID", "Status"],
      ...payments.map((tx) => [
        tx.merchantInvoiceNumber,
        new Date(tx.createdAt).toLocaleString("en-BD", {
          timeZone: "Asia/Dhaka",
        }),
        PLAN_LABELS[tx.planCode] ?? tx.planCode,
        `${tx.currency} ${tx.amount}`,
        `${tx.gateway}${tx.gatewayTransactionId ? ` (${tx.gatewayTransactionId})` : ""}`,
        tx.status,
      ]),
    ];
    const csv = values
      .map((row) =>
        row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "candidate-subscription-ledger.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="min-w-0 overflow-x-clip bg-[#F8FAFC] text-slate-900 dark:bg-[#0B0C0E] dark:text-slate-100">
      <div className="mx-auto flex w-full min-w-0 max-w-[1440px] flex-col gap-6 py-2 sm:gap-8">
        <header className="flex min-w-0 flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <h1 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            Subscription &amp; Entitlements
          </h1>
          <div className="grid min-w-0 gap-2 sm:grid-cols-2 xl:flex xl:flex-wrap xl:justify-end">
            <StatusPill
              label="Active Tier"
              tone="emerald"
              value={`Candidate ${tier} (Active)`}
            />
            <StatusPill
              icon={ShieldCheck}
              label="Reconciliation"
              tone="sky"
              value="bKash Server-Verified"
            />
            <StatusPill
              icon={CalendarDays}
              label="Cycle Expiry"
              tone="slate"
              value={
                periodEnd
                  ? new Date(periodEnd).toLocaleDateString("en-BD", {
                      timeZone: "Asia/Dhaka",
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })
                  : "No active paid period"
              }
            />
          </div>
        </header>

        <section
          aria-labelledby="merit-guarantee-heading"
          className={`${cardClassName} relative overflow-hidden`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 size-48 rounded-full bg-amber-400/10 blur-3xl"
          />
          <div className="relative flex min-w-0 flex-col items-start gap-4 md:flex-row md:items-center">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
              <Gavel aria-hidden="true" className="size-6" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                  id="merit-guarantee-heading"
                >
                  Merit-First Integrity Guarantee
                </h2>
                <span className="rounded bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-400/15 dark:text-amber-300">
                  Strict Section 14 Mandate
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                Payment never boosts your candidate SkillGraph, match score,
                percentile rank, or recruiter visibility. Upgrading to Candidate
                Premium unlocks higher monthly quotas for GitHub repository
                syncs (20/month) and AI ATS CV generations (6/month).
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
              <LockKeyhole aria-hidden="true" className="size-4" />
              Zero Pay-to-Win Factor
            </span>
          </div>
        </section>

        <section
          aria-label="Compare candidate subscription plans"
          className="grid min-w-0 grid-cols-1 items-stretch gap-4 lg:grid-cols-2 lg:gap-6"
          data-tour="candidate-subscription-plans"
        >
          <article className={`${cardClassName} flex flex-col justify-between`}>
            <div className="flex min-w-0 flex-col gap-5">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Free Engineering Tier
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
                    Candidate Free
                  </h2>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    !isPremium
                      ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300"
                      : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300"
                  }`}
                >
                  {!isPremium && (
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                  )}
                  {!isPremium ? "Current Active Tier" : "Included Base Tier"}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  ৳0
                </span>
                <span className="text-sm text-slate-600 dark:text-slate-400">
                  / forever (no payment needed)
                </span>
              </div>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Verified GitHub SkillGraph evidence, ATS CV Builder access,
                unlimited job applications, and employer-sponsored assessments
                without financial barriers.
              </p>
              <div className="h-px bg-slate-200 dark:bg-white/10" />
              <div>
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Included Entitlements
                </p>
                <ul className="space-y-3">
                  {freeEntitlements.map((feature) => (
                    <FeatureRow
                      description={feature.description}
                      key={feature.title}
                      title={feature.title}
                    />
                  ))}
                </ul>
              </div>
            </div>
            <div className="mt-6 flex flex-col gap-2 border-t border-slate-200 pt-4 dark:border-white/10">
              <button
                className="inline-flex min-h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300"
                disabled
                type="button"
              >
                <BadgeCheck aria-hidden="true" className="size-4" />
                {!isPremium ? "Current Active Plan" : "Base Entitlement Active"}
              </button>
              <span className="text-center text-xs text-slate-600 dark:text-slate-400">
                Zero renewal charge • Permanent entitlement
              </span>
            </div>
          </article>

          <article
            className={`${cardClassName} relative flex flex-col justify-between overflow-hidden border-t-4 border-t-orange-500`}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-16 -right-16 size-48 rounded-full bg-orange-500/10 blur-3xl"
            />
            <div className="relative flex min-w-0 flex-col gap-5">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                    Higher Monthly Quotas
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
                    Candidate Premium
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-2.5 py-1 text-xs font-bold text-orange-900 dark:bg-orange-500/20 dark:text-orange-200">
                  <Zap aria-hidden="true" className="size-3.5" />
                  {isPremium ? "Active Plan" : "Expanded Quotas"}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  ৳299
                </span>
                <span className="text-sm text-slate-600 dark:text-slate-400">
                  / 30 days (BDT via bKash Tokenized Checkout)
                </span>
              </div>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Higher monthly quotas for GitHub repository syncs (20/month) and
                AI ATS CV generations (6/month). Manual prepaid renewal extends
                your current period by 30 days.
              </p>
              <div className="h-px bg-slate-200 dark:bg-white/10" />
              <div>
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                  All Free Tier Features, plus:
                </p>
                <ul className="space-y-3">
                  {premiumFeatures.map((feature) => (
                    <FeatureRow
                      description={feature.description}
                      key={feature.title}
                      premium
                      title={feature.title}
                    />
                  ))}
                </ul>
              </div>
            </div>
            <div className="relative mt-6 flex flex-col gap-2 border-t border-slate-200 pt-4 dark:border-white/10">
              <button
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#F97316] px-4 py-2 text-sm font-bold text-[#090D16] transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:ring-offset-[#121417]"
                disabled={initiateMutation.isPending || !user}
                onClick={() => initiateMutation.mutate("CANDIDATE_PREMIUM")}
                type="button"
              >
                {initiateMutation.isPending ? (
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                ) : (
                  <Zap aria-hidden="true" className="size-4" />
                )}
                <span>
                  {initiateMutation.isPending
                    ? "Redirecting to bKash…"
                    : isPremium
                      ? "Renew / Extend 30 Days — ৳299"
                      : "Upgrade to Candidate Premium — ৳299/mo"}
                </span>
              </button>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <LockKeyhole
                    aria-hidden="true"
                    className="size-3.5 text-emerald-600 dark:text-emerald-400"
                  />
                  bKash Hosted Checkout (Redirect)
                </span>
                <span>Prepaid 30-day cycle · No auto-debit</span>
              </div>
            </div>
          </article>
        </section>

        <section
          aria-labelledby="quota-heading"
          className="flex min-w-0 flex-col gap-4"
        >
          <div className="flex min-w-0 flex-wrap items-end justify-between gap-2">
            <div>
              <h2
                className="text-lg font-bold text-slate-900 dark:text-slate-100"
                id="quota-heading"
              >
                Monthly Quota &amp; Entitlement Ledger
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Current cycle • Asia/Dhaka
              </p>
            </div>
            <p className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              Engine Sync:
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                Active
              </span>
            </p>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <QuotaCard
              color="orange"
              detail={`${syncPct}% used`}
              footnote="Resets monthly"
              icon={GitBranch}
              label="GitHub Repository Syncs"
              percent={syncPct}
              value={`${syncUsed} / ${syncTotal} Syncs`}
            />
            <QuotaCard
              color="sky"
              detail={`${cvPct}% used`}
              footnote="Unlimited edits & exports"
              icon={FileText}
              label="ATS CV AI Generations"
              percent={cvPct}
              value={`${cvUsed} / ${cvTotal} Drafts`}
            />
            <QuotaCard
              color="emerald"
              detail="Unlimited Quota"
              detailClassName="font-semibold text-emerald-700 dark:text-emerald-400"
              footnote="0% quota drain"
              icon={Briefcase}
              label="Active Applications"
              percent={0}
              value={`${activeAppsCount} Active`}
            />
            <QuotaCard
              color="emerald"
              detail="Employer Sponsored"
              footnote="৳0.00 Candidate Cost"
              icon={ClipboardCheck}
              label="Proctored Assessments"
              percent={0}
              value={`${pendingExamsCount} Pending / ${completedExamsCount} Completed`}
            />
          </div>
        </section>

        <section
          aria-labelledby="invoice-heading"
          className="flex min-w-0 flex-col gap-4"
        >
          <div className="flex min-w-0 flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <h2
                className="text-lg font-bold text-slate-900 dark:text-slate-100"
                id="invoice-heading"
              >
                Transaction &amp; Invoicing History
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Server-reconciled bKash settlement records and PDF invoices
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-white/10 dark:bg-[#121417] dark:text-slate-300">
                Currency:{" "}
                <strong className="text-slate-900 dark:text-slate-100">
                  BDT (৳)
                </strong>
              </span>
              <button
                aria-label="Download transaction ledger as CSV"
                className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-[#121417] dark:text-slate-300 dark:hover:bg-white/10"
                disabled={payments.length === 0}
                onClick={downloadLedger}
                title="Download ledger CSV"
                type="button"
              >
                <Download aria-hidden="true" className="size-4" />
              </button>
            </div>
          </div>
          <div className="min-w-0 overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#121417]">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead className="bg-slate-100 text-xs uppercase tracking-wider text-slate-600 dark:bg-white/5 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Invoice ID</th>
                  <th className="px-4 py-3 font-semibold">Date (BST)</th>
                  <th className="px-4 py-3 font-semibold">Plan</th>
                  <th className="px-4 py-3 text-right font-semibold">Amount</th>
                  <th className="px-4 py-3 font-semibold">Method &amp; TrxID</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Receipt
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                {paymentsLoading ? (
                  <tr>
                    <td className="px-4 py-8 text-center" colSpan={7}>
                      <Loader2
                        aria-hidden="true"
                        className="mx-auto size-5 animate-spin text-[#F97316]"
                      />
                    </td>
                  </tr>
                ) : payments.length === 0 ? (
                  <tr>
                    <td className="px-4 py-10 text-center" colSpan={7}>
                      <div className="mx-auto flex max-w-md flex-col items-center gap-2">
                        <FileText
                          aria-hidden="true"
                          className="size-5 text-slate-500 dark:text-slate-400"
                        />
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          No bKash transactions recorded yet
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          Verified payments and downloadable PDF receipts will
                          appear here once you upgrade.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  payments.map((tx) => (
                    <tr key={tx.paymentId}>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {tx.merchantInvoiceNumber}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-slate-600 dark:text-slate-400">
                        {new Date(tx.createdAt).toLocaleString("en-BD", {
                          timeZone: "Asia/Dhaka",
                        })}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {PLAN_LABELS[tx.planCode] ?? tx.planCode}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {formatBdt(tx.amount)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-slate-600 dark:text-slate-400">
                        {tx.gateway}
                        {tx.gatewayTransactionId
                          ? ` · ${tx.gatewayTransactionId}`
                          : ""}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold ${statusBadgeClasses(tx.status)}`}
                        >
                          <span
                            className={`size-1.5 rounded-full ${statusDotColor(tx.status)}`}
                          />
                          {tx.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        {tx.status === "COMPLETED" ? (
                          <button
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 hover:bg-slate-100 disabled:opacity-50 dark:border-white/15 dark:bg-[#1A1E24] dark:text-slate-100 dark:hover:bg-[#242A33]"
                            disabled={invoiceMutation.isPending}
                            onClick={() => invoiceMutation.mutate(tx.paymentId)}
                            type="button"
                          >
                            <Download aria-hidden="true" className="size-3.5" />
                            PDF
                          </button>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">
                            —
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <footer
          className={`${cardClassName} flex flex-col justify-between gap-4 md:flex-row md:items-center`}
        >
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300">
              <ShieldCheck aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Server-Verified bKash Reconciliation
              </h2>
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Payments are verified directly against bKash Tokenized Checkout
                APIs using exact amount and currency checks. Browser return URLs
                alone never activate a plan or confirm settlement.
              </p>
            </div>
          </div>
          <a
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/15"
            href="mailto:billing-support@talentgraph.io"
          >
            <Mail aria-hidden="true" className="size-4" />
            Billing Support
          </a>
        </footer>
      </div>
    </div>
  );
}
