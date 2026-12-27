"use client";

import { AlertTriangle, ArrowRight, X } from "lucide-react";
import Link from "next/link";
import { RECRUITER_BILLING_PATH } from "@/lib/jobQuota";

export interface JobQuotaAlertProps {
  variant?: "error" | "warning";
  title?: string;
  message: string;
  showDraftHint?: boolean;
  onDismiss?: () => void;
  className?: string;
}

export default function JobQuotaAlert({
  variant = "error",
  title,
  message,
  showDraftHint = false,
  onDismiss,
  className = "",
}: JobQuotaAlertProps) {
  const isError = variant === "error";
  const resolvedTitle =
    title ??
    (isError ? "Job posting quota reached" : "Active job quota reached");

  const containerTone = isError
    ? "border-red-300 bg-red-50 text-red-950 dark:border-red-500/40 dark:bg-red-950/35 dark:text-red-100"
    : "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-100";

  const iconTone = isError
    ? "text-red-600 dark:text-red-400"
    : "text-amber-600 dark:text-amber-400";

  const subtextTone = isError
    ? "text-red-800 dark:text-red-200"
    : "text-amber-800 dark:text-amber-200";

  const dismissTone = isError
    ? "text-red-700 hover:bg-red-100 hover:text-red-950 dark:text-red-300 dark:hover:bg-red-900/40 dark:hover:text-white"
    : "text-amber-700 hover:bg-amber-100 hover:text-amber-950 dark:text-amber-300 dark:hover:bg-amber-900/40 dark:hover:text-white";

  return (
    <div
      role="alert"
      className={`min-w-0 overflow-x-clip rounded-xl border p-4 shadow-sm ${containerTone} ${className}`}
    >
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-2.5">
          <AlertTriangle
            aria-hidden="true"
            className={`mt-0.5 size-4 shrink-0 ${iconTone}`}
          />
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-semibold leading-snug">{resolvedTitle}</p>
            <p className={`text-xs leading-relaxed ${subtextTone}`}>{message}</p>
            {showDraftHint && (
              <p className={`text-xs font-medium ${subtextTone}`}>
                You can still edit and save this opening as a draft.
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pl-3">
          <Link
            href={RECRUITER_BILLING_PATH}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 py-2 text-xs font-bold text-[#18181B] transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
          >
            <span>Upgrade in Billing &amp; Plans</span>
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss quota notice"
              className={`inline-flex size-9 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current ${dismissTone}`}
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
