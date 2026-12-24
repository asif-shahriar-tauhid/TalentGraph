"use client";

import {
  AlertTriangle,
  BadgeCheck,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  Gavel,
  GitBranch,
  Landmark,
  Loader2,
  LockKeyhole,
  Mail,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  useCandidateApplications,
  useCandidateProfile,
  useCreateBkashCheckout,
  useDownloadTransactionReceipt,
  useMyTransactions,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import {
  parseTransactionPlanLabel,
  type PaymentGateway,
  type PaymentStatus,
  type PaymentTransaction,
} from "@/types";

const cardClassName =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#141414] sm:p-5";

const freeEntitlements = [
  {
    title: "Standard AST Code Parsing",
    description:
      "Up to 3 GitHub repository synchronizations per calendar month.",
  },
  {
    title: "Reusable Proofline Profile & Dossier",
    description:
      "SHA-256 anchored candidate profile linkable across any employer.",
  },
  {
    title: "Unlimited Job Discovery & Applications",
    description:
      "Zero monthly quota drain for job discovery, match scans, or submissions.",
  },
  {
    title: "Proctored Assessments (Always Free)",
    description: "Official employer-required exams are 100% employer-sponsored.",
  },
  {
    title: "Basic SkillGraph Radar",
    description: "Top 5 demonstrated competencies extracted from AST ground truth.",
  },
  {
    title: "Standard Cohort Percentiles",
    description: "View unweighted percentile rank against applicant pools.",
  },
];

const premiumFeatures = [
  {
    title: "Unlimited On-Demand Practice Sandboxes",
    description:
      "Timed engineering katas (eBPF telemetry, Raft consensus, Kafka partition lags).",
  },
  {
    title: "Deep AST Syntax Tree Breakdown",
    description:
      "Interactive syntax node offsets, cyclomatic complexity heatmaps & memory allocations.",
  },
  {
    title: "Personalized Refactor Roadmap",
    description:
      "Concrete, line-by-line commit suggestions to systematically boost architecture quality.",
  },
  {
    title: "Enhanced Career & Hub Analytics",
    description:
      "Multi-requisition percentile benchmarking across regional and global remote hubs.",
  },
  {
    title: "Historical Code Lineage Replay",
    description:
      "Full visual provenance of AST node evolution across historical commit histories.",
  },
];

function formatDate(iso?: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatAmount(amount: number, currency = "BDT"): string {
  const formatted = amount.toLocaleString("en-BD", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency.toUpperCase() === "BDT" ? `৳${formatted}` : `${currency} ${formatted}`;
}

function formatGateway(gateway: PaymentGateway): string {
  switch (gateway) {
    case "BKASH":
      return "bKash";
    case "SSLCOMMERZ":
      return "SSLCommerz";
    case "STRIPE":
      return "Stripe";
  }
}

function getStatusBadge(status: PaymentStatus): {
  label: string;
  className: string;
  dotClassName: string;
} {
  switch (status) {
    case "SUCCESS":
      return {
        label: "Success",
        className:
          "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300",
        dotClassName: "bg-emerald-500",
      };
    case "PENDING":
      return {
        label: "Pending",
        className:
          "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
        dotClassName: "bg-amber-500",
      };
    case "FAILED":
      return {
        label: "Failed",
        className:
          "bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300",
        dotClassName: "bg-rose-500",
      };
    case "REFUNDED":
      return {
        label: "Refunded",
        className:
          "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300",
        dotClassName: "bg-slate-400",
      };
  }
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
    <div className="flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#141414]">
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
  const { user, refetch: refetchAuth } = useAuth();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const paymentParam = searchParams.get("payment");
  const txParam = searchParams.get("tx");

  const {
    data: profileRes,
    isLoading: profileLoading,
    isFetching: profileFetching,
  } = useCandidateProfile(Boolean(user));
  const { data: appsRes } = useCandidateApplications(
    { limit: 50 },
    Boolean(user),
  );
  const {
    data: transactionsRes,
    isLoading: transactionsLoading,
    isFetching: transactionsFetching,
    isError: transactionsError,
    refetch: refetchTransactions,
  } = useMyTransactions({ limit: 50 }, Boolean(user));

  const createCheckout = useCreateBkashCheckout();
  const downloadReceipt = useDownloadTransactionReceipt();

  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [dismissedBannerKey, setDismissedBannerKey] = useState<string | null>(
    null,
  );
  const bannerKey = paymentParam ? `${paymentParam}:${txParam ?? ""}` : null;
  const bannerDismissed = bannerKey !== null && dismissedBannerKey === bannerKey;

  const profile = profileRes?.data;
  const tier = profile?.subscriptionTier ?? user?.candidateProfile?.subscriptionTier ?? "FREE";
  const isPremium = tier === "PREMIUM";
  const subscription = transactionsRes?.data?.subscription ?? null;
  const transactions: PaymentTransaction[] = transactionsRes?.data?.transactions ?? [];
  const periodEndFormatted = formatDate(subscription?.currentPeriodEnd);

  const syncUsed = profile?.syncQuota?.used ?? 0;
  const syncTotal = profile?.syncQuota?.total ?? 3;
  const syncPct = syncTotal > 0 ? Math.min(100, Math.round((syncUsed / syncTotal) * 100)) : 0;
  const apps = appsRes?.data ?? [];
  const activeAppsCount = apps.filter((a) => a.status !== "REJECTED").length;
  const pendingExamsCount = apps.filter((a) => a.status === "ASSESSMENT_PENDING").length;
  const completedExamsCount = apps
    .flatMap((a) => a.assessmentAttempts)
    .filter((t) => t.status === "COMPLETED" || t.status === "REVIEWED").length;

  useEffect(() => {
    if (!paymentParam || !user) return;
    void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
    void queryClient.invalidateQueries({ queryKey: ["my-transactions"] });
    void queryClient.invalidateQueries({ queryKey: ["user"] });
    refetchAuth();
  }, [paymentParam, txParam, user, queryClient, refetchAuth]);

  useEffect(() => {
    if (!isCheckoutOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !createCheckout.isPending) {
        setIsCheckoutOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCheckoutOpen, createCheckout.isPending]);

  const dismissBanner = () => {
    if (bannerKey) setDismissedBannerKey(bannerKey);
    router.replace(pathname, { scroll: false });
  };

  const handleStartBkashCheckout = async () => {
    setCheckoutError(null);
    try {
      const response = await createCheckout.mutateAsync({
        plan: "CANDIDATE_PREMIUM",
        platform: "web",
      });
      const bkashURL = response?.data?.bkashURL;
      if (!bkashURL) {
        setCheckoutError("Payment gateway did not return a checkout URL.");
        return;
      }
      window.location.href = bkashURL;
    } catch (error: unknown) {
      const err = error as { data?: { message?: string }; message?: string };
      setCheckoutError(
        err?.data?.message ||
          err?.message ||
          "Could not start bKash checkout. Please try again.",
      );
    }
  };

  const downloadLedger = () => {
    if (transactions.length === 0) return;
    const values = [
      ["Invoice ID", "Date", "Description", "bKash TrxID", "Amount", "Method", "Status"],
      ...transactions.map((tx) => [
        tx.invoiceNumber,
        formatDate(tx.createdAt),
        parseTransactionPlanLabel(tx.description),
        tx.gatewayTransactionId,
        formatAmount(tx.amount, tx.currency),
        formatGateway(tx.gateway),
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

  const confirmedTx = txParam
    ? transactions.find((tx) => tx.id === txParam && tx.status === "SUCCESS")
    : transactions.find((tx) => tx.status === "SUCCESS");

  const isVerifyingReturn =
    paymentParam === "success" &&
    !confirmedTx &&
    !isPremium &&
    (profileLoading ||
      profileFetching ||
      transactionsLoading ||
      transactionsFetching);

  const renderPaymentBanner = () => {
    if (!paymentParam || bannerDismissed) return null;

    if (paymentParam === "success") {
      if (isVerifyingReturn) {
        return (
          <div
            className="flex min-w-0 items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200"
            role="status"
          >
            <Loader2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 animate-spin" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">Verifying payment status with server…</p>
              <p className="mt-1 text-xs leading-relaxed">
                Checking your authoritative subscription status and bKash settlement record.
              </p>
            </div>
          </div>
        );
      }

      if (confirmedTx || isPremium) {
        return (
          <div
            className="flex min-w-0 flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200 sm:flex-row sm:items-center sm:justify-between"
            role="status"
          >
            <div className="flex min-w-0 items-start gap-3">
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="min-w-0">
                <p className="text-sm font-bold">Candidate Premium payment confirmed</p>
                <p className="mt-1 break-words text-xs leading-relaxed">
                  {confirmedTx
                    ? `Invoice ${confirmedTx.invoiceNumber} · bKash TrxID: ${confirmedTx.gatewayTransactionId} · ${formatAmount(confirmedTx.amount, confirmedTx.currency)}`
                    : "Your Candidate Premium subscription is active on your account."}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {confirmedTx && (
                <button
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-emerald-500 dark:text-[#090D16] dark:hover:bg-emerald-400"
                  disabled={
                    downloadReceipt.isPending &&
                    downloadReceipt.variables === confirmedTx.id
                  }
                  onClick={() => downloadReceipt.mutate(confirmedTx.id)}
                  type="button"
                >
                  {downloadReceipt.isPending &&
                  downloadReceipt.variables === confirmedTx.id ? (
                    <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                  ) : (
                    <Download aria-hidden="true" className="size-3.5" />
                  )}
                  Download Receipt PDF
                </button>
              )}
              <button
                aria-label="Dismiss payment confirmation"
                className="flex size-8 items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                onClick={dismissBanner}
                type="button"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
          </div>
        );
      }

      return (
        <div
          className="flex min-w-0 items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          role="alert"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">Payment not yet confirmed</p>
            <p className="mt-1 text-xs leading-relaxed">
              We could not confirm this payment yet. Check your transaction history below or refresh in a moment.
            </p>
          </div>
          <button
            aria-label="Dismiss payment warning"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-500/20"
            onClick={dismissBanner}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      );
    }

    if (paymentParam === "cancelled") {
      return (
        <div
          className="flex min-w-0 items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          role="status"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">Checkout cancelled</p>
            <p className="mt-1 text-xs leading-relaxed">
              bKash checkout was cancelled. No charge was made and your current plan has not changed.
            </p>
          </div>
          <button
            aria-label="Dismiss cancellation notice"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-500/20"
            onClick={dismissBanner}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      );
    }

    return (
      <div
        className="flex min-w-0 items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
        role="alert"
      >
        <XCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-rose-600 dark:text-rose-400" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">Payment failed</p>
          <p className="mt-1 text-xs leading-relaxed">
            bKash payment failed. No charge was completed. Please try again when you are ready.
          </p>
        </div>
        <button
          aria-label="Dismiss failure notice"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-rose-700 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-500/20"
          onClick={dismissBanner}
          type="button"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
    );
  };

  return (
    <div className="min-w-0 overflow-x-clip bg-[#F8FAFC] text-slate-900 dark:bg-[#0B0C0E] dark:text-slate-100">
      <div className="mx-auto flex min-w-0 w-full max-w-[1440px] flex-col gap-6 py-2 sm:gap-8">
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
            {isPremium && (
              <StatusPill
                icon={ShieldCheck}
                label="Payment Gateway"
                tone="sky"
                value={`${formatGateway(subscription?.gateway ?? "BKASH")} Verified`}
              />
            )}
            {isPremium && subscription?.currentPeriodEnd && (
              <StatusPill
                icon={CalendarDays}
                label="Current Period Ends"
                tone="slate"
                value={periodEndFormatted}
              />
            )}
          </div>
        </header>

        {renderPaymentBanner()}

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
                Premium unlocks personalized deep-dive katas, advanced AST
                diagnostics, and architectural roadmaps.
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
                {!isPremium ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                    Current Active Tier
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-300">
                    Included in Premium
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  ৳0
                </span>
                <span className="text-sm text-slate-600 dark:text-slate-400">
                  / forever (no credit card needed)
                </span>
              </div>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Essential AST verification, unlimited job applications, and
                official ground-truth technical credentials without financial
                barriers.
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
                {isPremium ? "Included with Premium" : "Current Active Plan"}
              </button>
              <span className="text-center text-xs text-slate-600 dark:text-slate-400">
                Zero renewal charge • Permanent entitlement
              </span>
            </div>
          </article>

          <article
            className={`${cardClassName} relative flex flex-col justify-between overflow-hidden border-t-4 ${
              isPremium
                ? "border-t-emerald-500"
                : "border-t-orange-500"
            }`}
          >
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute -bottom-16 -right-16 size-48 rounded-full blur-3xl ${
                isPremium ? "bg-emerald-500/10" : "bg-orange-500/10"
              }`}
            />
            <div className="relative flex min-w-0 flex-col gap-5">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                    Diagnostic Powerhouse
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
                    Candidate Premium
                  </h2>
                </div>
                {isPremium ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                    Current Active Tier
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-2.5 py-1 text-xs font-bold text-orange-900 dark:bg-orange-500/20 dark:text-orange-200">
                    <Zap aria-hidden="true" className="size-3.5" />
                    Advanced Diagnostics
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  ৳299
                </span>
                <span className="text-sm text-slate-600 dark:text-slate-400">
                  / month (BDT via bKash)
                </span>
              </div>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Deep-dive AST breakdown, on-demand performance sandboxes, and
                repo refactoring paths for serious engineering progression.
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
              {isPremium ? (
                <>
                  <button
                    className="inline-flex min-h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                    disabled
                    type="button"
                  >
                    <CheckCircle2 aria-hidden="true" className="size-4" />
                    Candidate Premium Active
                  </button>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-xs text-slate-600 dark:text-slate-400">
                    <span>
                      {subscription?.currentPeriodEnd
                        ? `Active until ${periodEndFormatted}`
                        : "Active server-verified entitlement"}
                    </span>
                    <span>Paid via {formatGateway(subscription?.gateway ?? "BKASH")}</span>
                  </div>
                </>
              ) : (
                <>
                  <button
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-[#090D16] transition-colors hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#141414]"
                    onClick={() => {
                      setCheckoutError(null);
                      setIsCheckoutOpen(true);
                    }}
                    type="button"
                  >
                    <Zap aria-hidden="true" className="size-4" />
                    <span>Upgrade to Candidate Premium — ৳299/mo</span>
                  </button>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-xs text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <LockKeyhole
                        aria-hidden="true"
                        className="size-3.5 text-emerald-600 dark:text-emerald-400"
                      />
                      Official bKash Hosted Checkout
                    </span>
                    <span>30-day access period</span>
                  </div>
                </>
              )}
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
          <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-3">
            <QuotaCard
              color="orange"
              detail={`${syncPct}% used`}
              footnote="Resets monthly"
              icon={GitBranch}
              label="GitHub AST Parsing"
              percent={syncPct}
              value={`${syncUsed} / ${syncTotal} Syncs`}
            />
            <QuotaCard
              color="sky"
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
                Server-verified bKash payments and downloadable PDF receipts
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-white/10 dark:bg-[#141414] dark:text-slate-300">
                Currency:{" "}
                <strong className="text-slate-900 dark:text-slate-100">
                  BDT (৳)
                </strong>
              </span>
              <button
                aria-label="Refresh transaction history"
                className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-[#141414] dark:text-slate-300 dark:hover:bg-white/10"
                disabled={transactionsFetching}
                onClick={() => void refetchTransactions()}
                title="Refresh transactions"
                type="button"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`size-4 ${transactionsFetching ? "animate-spin" : ""}`}
                />
              </button>
              <button
                aria-label="Download transaction ledger as CSV"
                className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-[#141414] dark:text-slate-300 dark:hover:bg-white/10"
                disabled={transactions.length === 0}
                onClick={downloadLedger}
                title={
                  transactions.length === 0
                    ? "No transactions to export"
                    : "Download ledger CSV"
                }
                type="button"
              >
                <Download aria-hidden="true" className="size-4" />
              </button>
            </div>
          </div>
          <div className="min-w-0 overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#141414]">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead className="bg-slate-100 text-xs uppercase tracking-wider text-slate-600 dark:bg-white/5 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Invoice ID</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Description</th>
                  <th className="px-4 py-3 text-right font-semibold">Amount</th>
                  <th className="px-4 py-3 font-semibold">Method</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                {transactionsLoading ? (
                  <tr>
                    <td className="px-4 py-12 text-center text-slate-600 dark:text-slate-400" colSpan={7}>
                      <span className="inline-flex items-center gap-2">
                        <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                        Loading transaction history…
                      </span>
                    </td>
                  </tr>
                ) : transactionsError ? (
                  <tr>
                    <td className="px-4 py-12 text-center" colSpan={7}>
                      <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                        Failed to load payment transactions
                      </p>
                      <button
                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                        onClick={() => void refetchTransactions()}
                        type="button"
                      >
                        <RefreshCw aria-hidden="true" className="size-3.5" />
                        Retry
                      </button>
                    </td>
                  </tr>
                ) : transactions.length === 0 ? (
                  <tr>
                    <td className="px-4 py-12 text-center text-slate-600 dark:text-slate-400" colSpan={7}>
                      No payment transactions recorded yet.
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx) => {
                    const badge = getStatusBadge(tx.status);
                    const isDownloading =
                      downloadReceipt.isPending &&
                      downloadReceipt.variables === tx.id;
                    return (
                      <tr key={tx.id}>
                        <td className="whitespace-nowrap px-4 py-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {tx.invoiceNumber}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-slate-600 dark:text-slate-400">
                          {formatDate(tx.createdAt)}
                        </td>
                        <td className="px-4 py-4">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {parseTransactionPlanLabel(tx.description)}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            TrxID: {tx.gatewayTransactionId}
                            {tx.payerAccount ? ` · ${tx.payerAccount}` : ""}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-right font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {formatAmount(tx.amount, tx.currency)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-slate-600 dark:text-slate-400">
                          {formatGateway(tx.gateway)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold ${badge.className}`}
                          >
                            <span
                              className={`size-1.5 rounded-full ${badge.dotClassName}`}
                            />
                            {badge.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-right">
                          {tx.status === "SUCCESS" ? (
                            <button
                              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                              disabled={isDownloading}
                              onClick={() => downloadReceipt.mutate(tx.id)}
                              type="button"
                            >
                              {isDownloading ? (
                                <Loader2
                                  aria-hidden="true"
                                  className="size-3.5 animate-spin"
                                />
                              ) : (
                                <FileText
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                              )}
                              {isDownloading ? "Downloading…" : "Download PDF"}
                            </button>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-600">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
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
                Server-Verified Payment Reconciliation
              </h2>
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Redirects alone never activate entitlements. Every bKash
                transaction is executed and verified server-side before your
                Candidate Premium tier is unlocked and your PDF receipt is
                issued.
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

      {isCheckoutOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4 backdrop-blur-sm dark:bg-black/75"
          onClick={(event) => {
            if (event.target === event.currentTarget && !createCheckout.isPending) {
              setIsCheckoutOpen(false);
            }
          }}
        >
          <section
            aria-labelledby="checkout-dialog-heading"
            aria-modal="true"
            className="my-auto w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#141414] sm:p-6"
            role="dialog"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-white/10">
              <div className="flex min-w-0 items-center gap-2">
                <Landmark
                  aria-hidden="true"
                  className="size-5 shrink-0 text-[#E2136E]"
                />
                <h2
                  className="text-lg font-bold text-slate-900 dark:text-slate-100"
                  id="checkout-dialog-heading"
                >
                  Pay with bKash — Candidate Premium
                </h2>
              </div>
              <button
                aria-label="Close checkout dialog"
                className="flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                disabled={createCheckout.isPending}
                onClick={() => setIsCheckoutOpen(false)}
                type="button"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 dark:bg-[#0B0C0E]">
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  Target Tier
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Candidate Premium
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 dark:bg-[#0B0C0E]">
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  Subscription Fee
                </span>
                <span className="text-sm font-bold text-orange-700 dark:text-orange-300">
                  ৳299.00 / 30 days
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 dark:bg-[#0B0C0E]">
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  Settlement Rail
                </span>
                <span className="text-right text-xs font-semibold text-[#C0115E] dark:text-[#FF5CA8]">
                  bKash Hosted Checkout
                </span>
              </div>
            </div>
            <div className="mt-4 flex items-start gap-2.5 rounded-lg bg-sky-50 p-3 text-sky-900 dark:bg-sky-500/10 dark:text-sky-200">
              <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <p className="text-xs leading-relaxed">
                You will be redirected to bKash&apos;s official hosted checkout
                page. TalentGraph never collects your bKash PIN. Your plan
                activates only after server-side confirmation.
              </p>
            </div>
            {checkoutError && (
              <div
                className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
                role="alert"
              >
                {checkoutError}
              </div>
            )}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                disabled={createCheckout.isPending}
                onClick={() => setIsCheckoutOpen(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#E2136E] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#C0115E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2136E] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:ring-offset-[#141414]"
                disabled={createCheckout.isPending}
                onClick={() => void handleStartBkashCheckout()}
                type="button"
              >
                {createCheckout.isPending ? (
                  <>
                    <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                    Redirecting to bKash…
                  </>
                ) : (
                  <>
                    <Landmark aria-hidden="true" className="size-4" />
                    Pay ৳299 with bKash
                  </>
                )}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
