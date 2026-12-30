"use client";

import {
  ArrowLeft,
  CalendarClock,
  Check,
  ClipboardList,
  Clock,
  LoaderCircle,
  Lock,
  Plus,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { gooeyToast } from "@/components/ui/goey-toaster";
import {
  useMyCompany,
  usePaymentEntitlements,
  useRecruiterJobById,
  useSearchSkills,
  useSetJobRequirements,
  useUpdateJob,
} from "@/hooks";
import { getApiErrorMessage } from "@/hooks/hookUtils";
import {
  formatJobQuotaErrorMessage,
  getCompanyQuotaState,
  isJobQuotaExceededError,
} from "@/lib/jobQuota";
import { useAuth } from "@/providers/authProvider";
import JobQuotaAlert from "./JobQuotaAlert";
import type {
  CanonicalSkill,
  ExperienceLevel,
  JobStatus,
  JobType,
  WorkArrangement,
} from "@/types";
import JobAssessmentManagerModal from "./JobAssessmentManagerModal";
import {
  clampSkillWeight,
  formatAssessmentDuration,
  formatAssessmentWindow,
  formatLocalDateInputValue,
  isClosingDateExpired,
  normalizeSkillWeightsProportionally,
  sanitizeSkillWeightInput,
  serializeClosingDateEndOfDay,
  validateClosingDateForStatus,
} from "./jobWizardDraft";

interface JobEditWeightsViewProps {
  jobId: string;
}

interface EditableSkillRow {
  skillId: string;
  name: string;
  weight: number;
  isPreferred: boolean;
}

const panelClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#121417] sm:p-5";
const inputClass =
  "min-h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#090D16] outline-none focus:border-[#F97316] dark:border-[#30343C] dark:bg-[#111316] dark:text-white";
const quietButtonClass =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/[0.1] dark:bg-[#171A1F] dark:text-zinc-300 dark:hover:bg-[#1F242D]";

export default function JobEditWeightsView({ jobId }: JobEditWeightsViewProps) {
  const { user } = useAuth();
  const { data: companyRes } = useMyCompany(Boolean(user));
  const { data: entitlementsRes } = usePaymentEntitlements(Boolean(user));
  const { data: jobRes, isLoading, isError } = useRecruiterJobById(
    jobId,
    Boolean(user),
  );
  const { mutate: updateJob, isPending: isUpdatingJob } = useUpdateJob();
  const { mutate: saveRequirements, isPending: isSavingReqs } =
    useSetJobRequirements();

  const [saveError, setSaveError] = useState<{
    isQuota: boolean;
    message: string;
  } | null>(null);
  const submitLockRef = useRef(false);
  const [skillSearch, setSkillSearch] = useState("");
  const [isAssessmentModalOpen, setIsAssessmentModalOpen] = useState(false);
  const { data: skillsRes } = useSearchSkills({
    q: skillSearch.trim() || undefined,
    limit: 12,
  });

  const job = jobRes?.data;
  const company = companyRes?.data ?? user?.recruiterProfile?.company;
  const isVerified = company?.verificationStatus === "VERIFIED";
  const minClosingDate = formatLocalDateInputValue();
  const quotaState = getCompanyQuotaState(entitlementsRes?.data);

  const [metaOverrides, setMetaOverrides] = useState<{
    title?: string;
    description?: string;
    status?: "DRAFT" | "ACTIVE" | "CLOSED" | "ARCHIVED";
    workArrangement?: WorkArrangement | "";
    location?: string;
    jobType?: JobType | "";
    experienceLevel?: ExperienceLevel | "";
    closesAt?: string;
  } | null>(null);

  const [skillsOverride, setSkillsOverride] = useState<
    EditableSkillRow[] | null
  >(null);
  const [weightInputs, setWeightInputs] = useState<Record<string, string>>({});

  const meta = useMemo(
    () => ({
      title: metaOverrides?.title ?? job?.title ?? "",
      description: metaOverrides?.description ?? job?.description ?? "",
      status:
        metaOverrides?.status ??
        ((job?.status === "PENDING_VERIFICATION" ? "DRAFT" : job?.status) as
          | "DRAFT"
          | "ACTIVE"
          | "CLOSED"
          | "ARCHIVED") ??
        "DRAFT",
      workArrangement:
        metaOverrides?.workArrangement ?? job?.workArrangement ?? "",
      location: metaOverrides?.location ?? job?.location ?? "",
      jobType: metaOverrides?.jobType ?? job?.jobType ?? "",
      experienceLevel:
        metaOverrides?.experienceLevel ?? job?.experienceLevel ?? "",
      closesAt:
        metaOverrides?.closesAt ??
        (job?.closesAt ? formatLocalDateInputValue(job.closesAt) : ""),
    }),
    [metaOverrides, job],
  );

  const skills = useMemo<EditableSkillRow[]>(
    () =>
      skillsOverride ??
      (job?.requirements ?? []).map((r) => ({
        skillId: r.skillId,
        name: r.skill.name,
        weight: r.weight,
        isPreferred: r.isPreferred,
      })),
    [skillsOverride, job?.requirements],
  );

  const getLiveWeight = (skill: EditableSkillRow): number => {
    const raw = weightInputs[skill.skillId];
    if (raw === undefined) return skill.weight;
    if (raw === "") return 0;
    return Number(raw) || 0;
  };

  const totalWeight = skills.reduce((sum, s) => sum + getLiveWeight(s), 0);

  const clearWeightInputKey = (skillId: string) => {
    setWeightInputs((prev) => {
      if (prev[skillId] === undefined) return prev;
      const next = { ...prev };
      delete next[skillId];
      return next;
    });
  };

  const commitSingleWeightInput = (skillId: string) => {
    const raw = weightInputs[skillId];
    if (raw === undefined) return;
    const clamped = clampSkillWeight(raw);
    setSkillsOverride(
      skills.map((s) =>
        s.skillId === skillId ? { ...s, weight: clamped } : s,
      ),
    );
    clearWeightInputKey(skillId);
  };

  const normalizeWeights = () => {
    if (skills.length === 0) return;
    const normalized = normalizeSkillWeightsProportionally(
      skills.map(getLiveWeight),
    );
    setSkillsOverride(
      skills.map((s, idx) => ({
        ...s,
        weight: normalized[idx] ?? s.weight,
      })),
    );
    setWeightInputs({});
  };

  const serializedMetaClosesAt = serializeClosingDateEndOfDay(meta.closesAt);
  const isMetaClosingDateInvalid =
    meta.closesAt.trim() !== "" && serializedMetaClosesAt === null;
  const isMetaClosingDateExpiredForActive =
    meta.status === "ACTIVE" && isClosingDateExpired(serializedMetaClosesAt);

  const handleSaveMetadata = () => {
    if (isUpdatingJob || submitLockRef.current) return;
    setSaveError(null);

    const closingDateCheck = validateClosingDateForStatus(
      meta.closesAt,
      meta.status,
    );
    if (!closingDateCheck.ok) {
      setSaveError({ isQuota: false, message: closingDateCheck.message });
      gooeyToast.error("Invalid Closing Date", {
        description: closingDateCheck.message,
      });
      return;
    }

    submitLockRef.current = true;
    updateJob(
      {
        jobId,
        payload: {
          title: meta.title.trim(),
          description: meta.description.trim(),
          status: meta.status,
          workArrangement: meta.workArrangement || null,
          location: meta.location.trim() || null,
          jobType: meta.jobType || null,
          experienceLevel: meta.experienceLevel || null,
          closesAt: closingDateCheck.serializedClosesAt,
        },
      },
      {
        onSuccess: () => {
          submitLockRef.current = false;
          setMetaOverrides(null);
        },
        onError: (error: unknown) => {
          submitLockRef.current = false;
          const isQuota = isJobQuotaExceededError(error);
          setSaveError({
            isQuota,
            message: isQuota
              ? formatJobQuotaErrorMessage(error)
              : getApiErrorMessage(error, "Could not update job opening."),
          });
        },
        onSettled: () => {
          submitLockRef.current = false;
        },
      },
    );
  };

  const handleSaveRequirements = () => {
    if (skills.length === 0) return;
    const resolvedSkills = skills.map((s) =>
      weightInputs[s.skillId] !== undefined
        ? { ...s, weight: clampSkillWeight(weightInputs[s.skillId]) }
        : s,
    );
    if (Object.keys(weightInputs).length > 0) {
      setSkillsOverride(resolvedSkills);
      setWeightInputs({});
    }
    saveRequirements(
      {
        jobId,
        payload: {
          requirements: resolvedSkills.map((s) => ({
            skillId: s.skillId,
            weight: s.weight,
            minThreshold: 0,
            isPreferred: s.isPreferred,
          })),
        },
      },
      {
        onSuccess: () => {
          setSkillsOverride(null);
          setWeightInputs({});
        },
      },
    );
  };

  const addCanonicalSkill = (skill: CanonicalSkill) => {
    if (skills.some((s) => s.skillId === skill.id)) return;
    setSkillsOverride([
      ...skills,
      {
        skillId: skill.id,
        name: skill.name,
        weight: 20,
        isPreferred: false,
      },
    ]);
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="size-5 animate-spin text-[#F97316]" />
        Loading job configuration...
      </div>
    );
  }

  if (isError || !job) {
    return (
      <div className={panelClass}>
        <p className="text-sm font-semibold text-red-600 dark:text-red-400">
          Job opening not found in your company.
        </p>
        <Link
          href="/recruiter/jobs"
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#F97316] hover:underline"
        >
          <ArrowLeft className="size-3.5" />
          Back to Jobs
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1280px] space-y-5 overflow-x-clip">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/10">
        <div>
          <Link
            href="/recruiter/jobs"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#F97316] dark:text-zinc-400"
          >
            <ArrowLeft className="size-3.5" />
            Back to Job Postings
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-[#090D16] dark:text-white">
            Edit Job &amp; Skill Weights: {job.title}
          </h1>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/recruiter/jobs/${jobId}/applicants`}
            className={quietButtonClass}
          >
            View Applicants ({job._count.applications})
          </Link>
        </div>
      </header>

      {saveError?.isQuota ? (
        <JobQuotaAlert
          variant="error"
          message={saveError.message}
          showDraftHint
          onDismiss={() => setSaveError(null)}
        />
      ) : saveError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900 dark:border-red-500/40 dark:bg-red-950/35 dark:text-red-100"
        >
          {saveError.message}
        </div>
      ) : job.status !== "ACTIVE" &&
        quotaState.isExhausted &&
        quotaState.summaryMessage ? (
        <JobQuotaAlert
          variant="warning"
          message={quotaState.summaryMessage}
          showDraftHint
        />
      ) : null}

      <section className={`${panelClass} space-y-4`}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
          <h2 className="text-base font-bold">Job Metadata &amp; Status</h2>
          <button
            type="button"
            disabled={isUpdatingJob || !meta.title.trim()}
            onClick={handleSaveMetadata}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B] disabled:opacity-50"
          >
            {isUpdatingJob ? (
              <LoaderCircle className="size-3.5 animate-spin" />
            ) : (
              <Save className="size-3.5" />
            )}
            Save Job Details
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold">Title</label>
            <input
              className={inputClass}
              value={meta.title}
              onChange={(e) =>
                setMetaOverrides((p) => ({
                  ...(p ?? {}),
                  title: e.target.value,
                }))
              }
            />
          </div>
          <div>
            <label
              htmlFor="edit-job-status"
              className="mb-1 block text-xs font-semibold"
            >
              Status
            </label>
            <select
              id="edit-job-status"
              className={inputClass}
              value={meta.status}
              onChange={(e) =>
                setMetaOverrides((p) => ({
                  ...(p ?? {}),
                  status: e.target.value as Exclude<
                    JobStatus,
                    "PENDING_VERIFICATION"
                  >,
                }))
              }
            >
              <option value="DRAFT">DRAFT</option>
              <option value="ACTIVE" disabled={!isVerified}>
                ACTIVE {!isVerified ? "(Verification Required)" : ""}
              </option>
              <option value="CLOSED">CLOSED</option>
              <option value="ARCHIVED">ARCHIVED</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="edit-job-closing-date"
              className="mb-1 block text-xs font-semibold"
            >
              Closing Date
            </label>
            <input
              id="edit-job-closing-date"
              type="date"
              min={meta.status === "ACTIVE" ? minClosingDate : undefined}
              className={inputClass}
              value={meta.closesAt}
              onChange={(e) =>
                setMetaOverrides((p) => ({
                  ...(p ?? {}),
                  closesAt: e.target.value,
                }))
              }
            />
            {isMetaClosingDateInvalid ? (
              <p className="mt-1 text-[11px] font-medium text-red-700 dark:text-red-300">
                Please enter a valid closing date (YYYY-MM-DD).
              </p>
            ) : isMetaClosingDateExpiredForActive ? (
              <p className="mt-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                Closing date has passed. Update the closing date to today or a
                future date to save as ACTIVE, or switch status to DRAFT,
                CLOSED, or ARCHIVED.
              </p>
            ) : null}
          </div>
          <div>
            <label
              htmlFor="edit-job-work-arrangement"
              className="mb-1 block text-xs font-semibold"
            >
              Arrangement
            </label>
            <select
              id="edit-job-work-arrangement"
              className={inputClass}
              value={meta.workArrangement}
              onChange={(e) =>
                setMetaOverrides((p) => ({
                  ...(p ?? {}),
                  workArrangement: e.target.value as WorkArrangement | "",
                }))
              }
            >
              <option value="">Unspecified</option>
              <option value="REMOTE">REMOTE</option>
              <option value="HYBRID">HYBRID</option>
              <option value="ONSITE">ONSITE</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="edit-job-type"
              className="mb-1 block text-xs font-semibold"
            >
              Job Type
            </label>
            <select
              id="edit-job-type"
              className={inputClass}
              value={meta.jobType}
              onChange={(e) =>
                setMetaOverrides((p) => ({
                  ...(p ?? {}),
                  jobType: e.target.value as JobType | "",
                }))
              }
            >
              <option value="">Unspecified</option>
              <option value="FULL_TIME">FULL_TIME</option>
              <option value="CONTRACT">CONTRACT</option>
              <option value="PART_TIME">PART_TIME</option>
              <option value="INTERNSHIP">INTERNSHIP</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="edit-job-experience-level"
              className="mb-1 block text-xs font-semibold"
            >
              Experience Level
            </label>
            <select
              id="edit-job-experience-level"
              className={inputClass}
              value={meta.experienceLevel}
              onChange={(e) =>
                setMetaOverrides((p) => ({
                  ...(p ?? {}),
                  experienceLevel: e.target.value as ExperienceLevel | "",
                }))
              }
            >
              <option value="">Unspecified</option>
              <option value="ENTRY">ENTRY</option>
              <option value="MID">MID</option>
              <option value="SENIOR">SENIOR</option>
              <option value="STAFF">STAFF</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold">Description</label>
          <textarea
            rows={4}
            className={`${inputClass} resize-y`}
            value={meta.description}
            onChange={(e) =>
              setMetaOverrides((p) => ({
                ...(p ?? {}),
                description: e.target.value,
              }))
            }
          />
        </div>
      </section>

      <section className={`${panelClass} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
          <div className="flex items-center gap-2">
            <ClipboardList className="size-4 text-[#F97316]" />
            <div>
              <h2 className="text-base font-bold text-[#090D16] dark:text-white">
                Assessment
              </h2>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Attach, switch, or detach a scheduled MCQ assessment for this
                job opening.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsAssessmentModalOpen(true)}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B] transition-colors hover:bg-[#EA580C]"
          >
            <ClipboardList className="size-3.5" />
            {job.assessmentId ? "Manage Assessment" : "Attach Assessment"}
          </button>
        </div>

        {(job.assessmentAttemptCount ?? 0) > 0 && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-200"
          >
            <Lock
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300"
            />
            <span>
              <strong>
                Assessment locked — candidates have already started taking this
                exam
              </strong>{" "}
              ({job.assessmentAttemptCount}{" "}
              {job.assessmentAttemptCount === 1 ? "attempt" : "attempts"}{" "}
              recorded).
            </span>
          </div>
        )}

        {job.status !== "ACTIVE" && job.status !== "DRAFT" && (
          <p className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-slate-700 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-300">
            Assessments can only be attached or changed on Active or Draft jobs.
          </p>
        )}

        {job.assessmentId ? (
          <div className="rounded-lg border border-emerald-300 bg-emerald-50/70 p-3.5 text-xs text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/25 dark:text-emerald-100">
            <div className="flex flex-wrap items-center gap-2">
              <Check className="size-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="text-sm font-bold">
                {job.assessment?.title ?? "Attached Assessment"}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-emerald-900 dark:text-emerald-200">
              {(() => {
                const count =
                  job.assessment?.questionCount ??
                  job.assessment?._count?.questions ??
                  0;
                return count > 0 ? (
                  <span>
                    <strong>{count}</strong>{" "}
                    {count === 1 ? "question" : "questions"}
                  </span>
                ) : null;
              })()}
              {job.assessment?.overallDurationSecs ? (
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3.5 shrink-0" />
                  {formatAssessmentDuration(job.assessment.overallDurationSecs)}
                </span>
              ) : null}
              {(() => {
                const windowLabel = formatAssessmentWindow(
                  job.assessment?.startsAt,
                  job.assessment?.endsAt,
                );
                return windowLabel ? (
                  <span className="inline-flex items-center gap-1 font-medium">
                    <CalendarClock className="size-3.5 shrink-0 text-[#F97316]" />
                    {windowLabel}
                  </span>
                ) : null;
              })()}
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5 text-xs text-slate-700 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-300">
            <p className="font-semibold text-[#090D16] dark:text-white">
              No assessment attached
            </p>
            <p className="mt-0.5 text-slate-600 dark:text-zinc-400">
              Applicants are evaluated using SkillGraph evidence only. Click{" "}
              <strong>Attach Assessment</strong> to link an existing exam or
              create a new one.
            </p>
          </div>
        )}
      </section>

      <section className={`${panelClass} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="size-4 text-[#F97316]" />
            <div>
              <h2 className="text-base font-bold">
                Deterministic Skill Weights ({totalWeight}% total)
              </h2>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Updating requirements immediately replaces the job&apos;s skill
                weight configuration.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={skills.length === 0}
              onClick={normalizeWeights}
              className={quietButtonClass}
            >
              Normalize to 100%
            </button>
            <button
              type="button"
              disabled={isSavingReqs || skills.length === 0}
              onClick={handleSaveRequirements}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B] disabled:opacity-50"
            >
              {isSavingReqs ? (
                <LoaderCircle className="size-3.5 animate-spin" />
              ) : (
                <Save className="size-3.5" />
              )}
              Save Skill Requirements
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {skills.map((skill) => (
            <div
              key={skill.skillId}
              className="grid grid-cols-1 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#171A1F] sm:grid-cols-3"
            >
              <div>
                <p className="text-sm font-bold">{skill.name}</p>
                <label className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-400">
                  <input
                    type="checkbox"
                    checked={skill.isPreferred}
                    onChange={(e) =>
                      setSkillsOverride(
                        skills.map((s) =>
                          s.skillId === skill.skillId
                            ? { ...s, isPreferred: e.target.checked }
                            : s,
                        ),
                      )
                    }
                  />
                  Preferred
                </label>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  Weight (1–100)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  aria-label={`Weight for ${skill.name}`}
                  placeholder="1–100"
                  className={inputClass}
                  value={weightInputs[skill.skillId] ?? String(skill.weight)}
                  onChange={(e) => {
                    const sanitized = sanitizeSkillWeightInput(e.target.value);
                    setWeightInputs((prev) => ({
                      ...prev,
                      [skill.skillId]: sanitized,
                    }));
                  }}
                  onBlur={() => commitSingleWeightInput(skill.skillId)}
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    clearWeightInputKey(skill.skillId);
                    setSkillsOverride(
                      skills.filter((s) => s.skillId !== skill.skillId),
                    );
                  }}
                  className={quietButtonClass}
                >
                  <Trash2 className="size-3.5 text-red-500" />
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-white/10">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              className={`${inputClass} pl-9`}
              value={skillSearch}
              onChange={(e) => setSkillSearch(e.target.value)}
              placeholder="Add canonical skill..."
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {(skillsRes?.data ?? []).map((skill) => {
              const exists = skills.some((s) => s.skillId === skill.id);
              return (
                <button
                  key={skill.id}
                  type="button"
                  disabled={exists}
                  onClick={() => addCanonicalSkill(skill)}
                  className={quietButtonClass}
                >
                  {exists ? (
                    <Check className="size-3.5 text-emerald-500" />
                  ) : (
                    <Plus className="size-3.5" />
                  )}
                  {skill.name}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <JobAssessmentManagerModal
        isOpen={isAssessmentModalOpen}
        onClose={() => setIsAssessmentModalOpen(false)}
        job={{
          id: job.id,
          title: job.title,
          status: job.status,
          assessmentId: job.assessmentId,
          assessment: job.assessment,
          assessmentAttemptCount: job.assessmentAttemptCount,
          skills: job.requirements.map((r) => r.skill.name),
        }}
      />
    </div>
  );
}
