"use client";

import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  BriefcaseBusiness,
  CalendarClock,
  CheckCircle2,
  Clock,
  LoaderCircle,
  Rocket,
  Save,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { gooeyToast } from "@/components/ui/goey-toaster";
import {
  useAssessmentTemplateById,
  useCreateJob,
  useMyCompany,
  usePaymentEntitlements,
} from "@/hooks";
import { getApiErrorMessage } from "@/hooks/hookUtils";
import {
  formatJobQuotaErrorMessage,
  getCompanyQuotaState,
  isJobQuotaExceededError,
} from "@/lib/jobQuota";
import { useAuth } from "@/providers/authProvider";
import JobQuotaAlert from "./JobQuotaAlert";
import {
  clearJobWizardDraft,
  EMPTY_JOB_WIZARD_DRAFT,
  formatAssessmentDuration,
  formatAssessmentWindow,
  isClosingDateExpired,
  loadJobWizardDraft,
  serializeClosingDateEndOfDay,
  validateClosingDateForStatus,
  type JobWizardDraft,
} from "./jobWizardDraft";

const panelClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white text-slate-900 dark:border-[#1F242D] dark:bg-[#121417] dark:text-white p-4 shadow-sm sm:p-6";

function formatPreviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export default function JobPreviewView() {
  const router = useRouter();
  const { user } = useAuth();
  const { data: companyRes } = useMyCompany(Boolean(user));
  const { data: entitlementsRes } = usePaymentEntitlements(Boolean(user));
  const { mutate: createJob, isPending: isCreating } = useCreateJob();
  const [submitError, setSubmitError] = useState<{
    isQuota: boolean;
    message: string;
  } | null>(null);
  const submitLockRef = useRef(false);
  const [draft] = useState<JobWizardDraft>(
    () => loadJobWizardDraft() ?? EMPTY_JOB_WIZARD_DRAFT,
  );
  const { data: templateRes } = useAssessmentTemplateById(
    draft.assessmentId,
    Boolean(draft.assessmentId) && !draft.assessmentTitle,
  );
  const resolvedTemplate = templateRes?.data;

  const assessmentTitle =
    draft.assessmentTitle ?? resolvedTemplate?.title ?? null;
  const assessmentQuestionCount =
    draft.assessmentQuestionCount ??
    resolvedTemplate?.questions?.length ??
    resolvedTemplate?.questionCount ??
    resolvedTemplate?._count?.questions ??
    null;
  const assessmentDurationSecs =
    draft.assessmentDurationSecs ??
    resolvedTemplate?.overallDurationSecs ??
    null;
  const assessmentStartsAt =
    draft.assessmentStartsAt ?? resolvedTemplate?.startsAt ?? null;
  const assessmentEndsAt =
    draft.assessmentEndsAt ?? resolvedTemplate?.endsAt ?? null;
  const assessmentWindowLabel = formatAssessmentWindow(
    assessmentStartsAt,
    assessmentEndsAt,
  );

  const company = companyRes?.data ?? user?.recruiterProfile?.company;
  const isVerified = company?.verificationStatus === "VERIFIED";
  const quotaState = getCompanyQuotaState(entitlementsRes?.data);
  const hasBasics =
    draft.title.trim().length >= 3 && draft.description.trim().length >= 20;
  const hasSkills = draft.skills.length > 0;
  const serializedClosesAt = serializeClosingDateEndOfDay(draft.closesAt);
  const isClosingDateInvalid =
    draft.closesAt.trim() !== "" && serializedClosesAt === null;
  const isExpiredClosingDate = isClosingDateExpired(serializedClosesAt);

  const submitJob = (status: "DRAFT" | "ACTIVE") => {
    if (isCreating || submitLockRef.current) return;
    setSubmitError(null);

    const closingDateCheck = validateClosingDateForStatus(
      draft.closesAt,
      status,
    );
    if (!closingDateCheck.ok) {
      setSubmitError({ isQuota: false, message: closingDateCheck.message });
      gooeyToast.error("Invalid Closing Date", {
        description: closingDateCheck.message,
      });
      return;
    }

    submitLockRef.current = true;
    createJob(
      {
        title: draft.title.trim(),
        description: draft.description.trim(),
        assessmentId: draft.assessmentId || null,
        status,
        workArrangement: draft.workArrangement || null,
        location: draft.location.trim() || null,
        jobType: draft.jobType || null,
        experienceLevel: draft.experienceLevel || null,
        responsibilities: draft.responsibilities,
        eligibilityNotes: draft.eligibilityNotes.trim() || null,
        closesAt: closingDateCheck.serializedClosesAt,
        requirements: draft.skills.map((s) => ({
          skillId: s.skillId,
          weight: s.weight,
          minThreshold: 0,
          isPreferred: s.isPreferred,
        })),
      },
      {
        onSuccess: () => {
          submitLockRef.current = false;
          clearJobWizardDraft();
          router.push("/recruiter/jobs");
        },
        onError: (error: unknown) => {
          submitLockRef.current = false;
          const isQuota = isJobQuotaExceededError(error);
          setSubmitError({
            isQuota,
            message: isQuota
              ? formatJobQuotaErrorMessage(error)
              : getApiErrorMessage(error, "Failed to save job opening."),
          });
        },
        onSettled: () => {
          submitLockRef.current = false;
        },
      },
    );
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1100px] space-y-5 overflow-x-clip">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/10">
        <div>
          <Link
            href="/recruiter/jobs/new"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#F97316] dark:text-zinc-400"
          >
            <ArrowLeft className="size-3.5" />
            Back to Job Wizard
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            Step 5: Preview &amp; Publish
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!hasBasics || isCreating}
            onClick={() => submitJob("DRAFT")}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-[#171A1F] dark:text-white dark:hover:bg-[#1F242D]"
          >
            <Save className="size-3.5" />
            Save as Draft
          </button>
          <button
            type="button"
            disabled={
              !hasBasics ||
              !hasSkills ||
              !isVerified ||
              isExpiredClosingDate ||
              isClosingDateInvalid ||
              isCreating
            }
            onClick={() => submitJob("ACTIVE")}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B] hover:bg-[#EA580C] disabled:opacity-50"
          >
            {isCreating ? (
              <LoaderCircle className="size-3.5 animate-spin" />
            ) : (
              <Rocket className="size-3.5" />
            )}
            Publish Role
          </button>
        </div>
      </header>

      {submitError?.isQuota ? (
        <JobQuotaAlert
          variant="error"
          message={submitError.message}
          showDraftHint
          onDismiss={() => setSubmitError(null)}
        />
      ) : submitError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900 dark:border-red-500/40 dark:bg-red-950/35 dark:text-red-100"
        >
          {submitError.message}
        </div>
      ) : quotaState.isExhausted && quotaState.summaryMessage ? (
        <JobQuotaAlert
          variant="warning"
          message={quotaState.summaryMessage}
          showDraftHint
        />
      ) : null}

      {(isExpiredClosingDate || isClosingDateInvalid) && (
        <div
          role="alert"
          className="flex flex-wrap items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-100"
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md border border-amber-400 bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-amber-950 dark:border-amber-400/50 dark:bg-amber-900/60 dark:text-amber-100">
                {isClosingDateInvalid ? "INVALID DATE" : "EXPIRED"}
              </span>
              <span className="font-semibold">
                {isClosingDateInvalid
                  ? "Closing date format is invalid."
                  : "Closing date has already passed."}
              </span>
            </div>
            <p className="leading-relaxed">
              Closing date must be today or in the future to publish an active
              job. Update the closing date in the{" "}
              <Link
                href="/recruiter/jobs/new"
                className="font-semibold underline underline-offset-2 hover:text-[#E85D04] dark:hover:text-[#F97316]"
              >
                Job Wizard
              </Link>
              , or save this role as a draft.
            </p>
          </div>
        </div>
      )}

      {!isVerified && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          <span>
            Your company must be verified before publishing active jobs. You can
            still save this role as a draft.
          </span>
        </div>
      )}

      <section className={`${panelClass} space-y-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/10">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-zinc-400">
              <BriefcaseBusiness className="size-4 text-[#F97316]" />
              {company?.name || "Your Company"}
              {isVerified && (
                <BadgeCheck className="size-4 text-emerald-500" />
              )}
            </span>
            <h2 className="mt-1 text-xl font-bold">
              {draft.title || "Untitled Job"}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
              {[
                draft.workArrangement,
                draft.location,
                draft.jobType,
                draft.experienceLevel,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-mono text-xs font-semibold ${
                isExpiredClosingDate || isClosingDateInvalid
                  ? "border border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-200"
                  : "bg-slate-100 text-slate-900 dark:bg-[#171A1F] dark:text-zinc-200"
              }`}
            >
              <CalendarClock aria-hidden="true" className="size-3.5 shrink-0" />
              {isClosingDateInvalid
                ? "Invalid closing date"
                : serializedClosesAt
                  ? `Closes ${formatPreviewDate(serializedClosesAt)}`
                  : "No closing date"}
            </span>
            <span className="rounded bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold dark:bg-[#171A1F]">
              {draft.skills.length} skill requirements
            </span>
          </div>
        </div>

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Description
          </h3>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-zinc-300">
            {draft.description || "No description provided."}
          </p>
        </div>

        {draft.responsibilities.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Responsibilities
            </h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-zinc-300">
              {draft.responsibilities.map((r, idx) => (
                <li key={idx}>{r}</li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Assessment Protocol
          </h3>
          {draft.assessmentId ? (
            <div className="mt-2 space-y-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3.5 text-xs text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  {assessmentTitle || "Scheduled Assessment Attached"}
                </span>
                <span className="rounded border border-emerald-400/50 bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-[#0B0C0E] dark:text-emerald-300">
                  Scheduled Window
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-emerald-900 dark:text-emerald-200">
                {typeof assessmentQuestionCount === "number" && (
                  <span>
                    <strong>{assessmentQuestionCount}</strong>{" "}
                    {assessmentQuestionCount === 1 ? "question" : "questions"}
                  </span>
                )}
                {typeof assessmentDurationSecs === "number" && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="size-3.5 shrink-0" />
                    {formatAssessmentDuration(assessmentDurationSecs)} total
                  </span>
                )}
                {assessmentWindowLabel && (
                  <span className="inline-flex items-center gap-1 font-medium">
                    <CalendarClock className="size-3.5 shrink-0" />
                    {assessmentWindowLabel}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                Hard auto-close applies at window end. Candidates cannot start
                or submit answers past the deadline.
              </p>
            </div>
          ) : (
            <div className="mt-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 dark:border-white/10 dark:bg-[#171A1F] dark:text-zinc-300">
              <ShieldCheck className="size-4 shrink-0 text-[#F97316]" />
              <span className="font-semibold text-[#090D16] dark:text-white">
                SkillGraph Only — No Assessment
              </span>
            </div>
          )}
        </div>

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Weighted Skill Requirements
          </h3>
          {draft.skills.length === 0 ? (
            <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
              No skills added yet. Go back to Step 2 to add canonical skills.
            </p>
          ) : (
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {draft.skills.map((s) => (
                <div
                  key={s.skillId}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-[#171A1F]"
                >
                  <span className="font-semibold">
                    {s.name}{" "}
                    {s.isPreferred && (
                      <span className="text-sky-600 dark:text-sky-400">
                        (Preferred)
                      </span>
                    )}
                  </span>
                  <span className="font-mono">{s.weight}%</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
