"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  Plus,
  Save,
  Search,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { gooeyToast } from "@/components/ui/goey-toaster";
import {
  useCreateJob,
  useMyCompany,
  usePaymentEntitlements,
  useSearchSkills,
} from "@/hooks";
import { getApiErrorMessage } from "@/hooks/hookUtils";
import {
  formatJobQuotaErrorMessage,
  getCompanyQuotaState,
  isJobQuotaExceededError,
} from "@/lib/jobQuota";
import { useAuth } from "@/providers/authProvider";
import type {
  CanonicalSkill,
  ExperienceLevel,
  JobType,
  WorkArrangement,
} from "@/types";
import AssessmentProtocolStep from "./AssessmentProtocolStep";
import JobQuotaAlert from "./JobQuotaAlert";
import {
  clampSkillWeight,
  clearJobWizardDraft,
  EMPTY_JOB_WIZARD_DRAFT,
  formatLocalDateInputValue,
  isClosingDateExpired,
  loadJobWizardDraft,
  normalizeSkillWeightsProportionally,
  sanitizeSkillWeightInput,
  saveJobWizardDraft,
  serializeClosingDateEndOfDay,
  validateClosingDateForStatus,
  type JobWizardDraft,
} from "./jobWizardDraft";

const cardClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417] p-4 sm:p-5";
const inputClass =
  "min-h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white dark:border-[#30343C] dark:bg-[#111316] px-3 py-2 text-xs text-[#090D16] dark:text-white outline-none placeholder:text-slate-500 dark:placeholder:text-[#71717A] focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316]";
const quietButtonClass =
  "inline-flex min-h-9 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white dark:border-[#30343C] dark:bg-[#191C21] px-3 py-1.5 text-xs font-medium text-[#090D16] dark:text-[#D4D4D8] transition-colors hover:bg-slate-100 dark:hover:bg-[#242830] disabled:opacity-50";

const stepNames = [
  "Basics & Role Setup",
  "Requirements & Taxonomy",
  "Deterministic Weighting",
  "Assessment Protocol",
  "Preview & Publish",
] as const;

export default function JobWizardView() {
  const router = useRouter();
  const { user } = useAuth();
  const { data: companyRes } = useMyCompany(Boolean(user));
  const { data: entitlementsRes } = usePaymentEntitlements(Boolean(user));
  const { mutate: createJob, isPending: isCreatingJob } = useCreateJob();

  const [submitError, setSubmitError] = useState<{
    isQuota: boolean;
    message: string;
  } | null>(null);
  const submitLockRef = useRef(false);
  const [activeStep, setActiveStep] = useState(1);
  const [draft, setDraft] = useState<JobWizardDraft>(
    () => loadJobWizardDraft() ?? EMPTY_JOB_WIZARD_DRAFT,
  );
  const [responsibilityInput, setResponsibilityInput] = useState("");
  const [skillQuery, setSkillQuery] = useState("");
  const [weightInputs, setWeightInputs] = useState<Record<string, string>>({});
  const { data: skillsRes, isLoading: isSkillsLoading } = useSearchSkills(
    { q: skillQuery.trim() || undefined, limit: 12 },
    activeStep === 2,
  );

  const company = companyRes?.data ?? user?.recruiterProfile?.company;
  const isCompanyVerified = company?.verificationStatus === "VERIFIED";
  const minClosingDate = formatLocalDateInputValue();
  const serializedDraftClosesAt = serializeClosingDateEndOfDay(draft.closesAt);
  const isDraftClosingDateInvalid =
    draft.closesAt.trim() !== "" && serializedDraftClosesAt === null;
  const isDraftClosingDateExpired = isClosingDateExpired(
    serializedDraftClosesAt,
  );
  const quotaState = getCompanyQuotaState(entitlementsRes?.data);
  const getLiveWeight = (skill: { skillId: string; weight: number }): number => {
    const raw = weightInputs[skill.skillId];
    if (raw === undefined) return skill.weight;
    if (raw === "") return 0;
    return Number(raw) || 0;
  };
  const weightSum = draft.skills.reduce((sum, s) => sum + getLiveWeight(s), 0);
  const availableSkills = skillsRes?.data ?? [];

  const updateDraft = (patch: Partial<JobWizardDraft>) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      saveJobWizardDraft(next);
      return next;
    });
  };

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
    updateDraft({
      skills: draft.skills.map((s) =>
        s.skillId === skillId ? { ...s, weight: clamped } : s,
      ),
    });
    clearWeightInputKey(skillId);
  };

  const commitAllWeightInputs = (
    sourceDraft: JobWizardDraft = draft,
  ): JobWizardDraft => {
    if (Object.keys(weightInputs).length === 0) return sourceDraft;
    const nextSkills = sourceDraft.skills.map((s) =>
      weightInputs[s.skillId] !== undefined
        ? { ...s, weight: clampSkillWeight(weightInputs[s.skillId]) }
        : s,
    );
    const nextDraft = { ...sourceDraft, skills: nextSkills };
    setDraft(nextDraft);
    saveJobWizardDraft(nextDraft);
    setWeightInputs({});
    return nextDraft;
  };

  const addSkill = (skill: CanonicalSkill) => {
    if (draft.skills.some((s) => s.skillId === skill.id)) {
      gooeyToast.error("Duplicate Skill", {
        description: `${skill.name} is already added.`,
      });
      return;
    }
    if (draft.skills.length >= 30) return;
    updateDraft({
      skills: [
        ...draft.skills,
        {
          skillId: skill.id,
          name: skill.name,
          category: skill.category,
          isPreferred: false,
          weight: 20,
          minimum: 0,
        },
      ],
    });
  };

  const normalizeWeights = () => {
    if (draft.skills.length === 0) return;
    const normalized = normalizeSkillWeightsProportionally(
      draft.skills.map(getLiveWeight),
    );
    updateDraft({
      skills: draft.skills.map((s, idx) => ({
        ...s,
        weight: normalized[idx] ?? s.weight,
      })),
    });
    setWeightInputs({});
  };

  const handleCreate = (targetStatus: "DRAFT" | "ACTIVE") => {
    if (isCreatingJob || submitLockRef.current) return;
    setSubmitError(null);
    const currentDraft = commitAllWeightInputs();
    if (currentDraft.title.trim().length < 3) {
      gooeyToast.error("Invalid Title", {
        description: "Job title must be at least 3 characters.",
      });
      return;
    }
    if (currentDraft.description.trim().length < 20) {
      gooeyToast.error("Invalid Description", {
        description: "Job description must be at least 20 characters.",
      });
      return;
    }
    if (targetStatus === "ACTIVE" && currentDraft.skills.length === 0) {
      gooeyToast.error("Skills Required", {
        description: "Configure at least one skill requirement to publish.",
      });
      return;
    }

    const closingDateCheck = validateClosingDateForStatus(
      currentDraft.closesAt,
      targetStatus,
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
        title: currentDraft.title.trim(),
        description: currentDraft.description.trim(),
        assessmentId: currentDraft.assessmentId || null,
        status: targetStatus,
        workArrangement: currentDraft.workArrangement || null,
        location: currentDraft.location.trim() || null,
        jobType: currentDraft.jobType || null,
        experienceLevel: currentDraft.experienceLevel || null,
        responsibilities: currentDraft.responsibilities,
        eligibilityNotes: currentDraft.eligibilityNotes.trim() || null,
        closesAt: closingDateCheck.serializedClosesAt,
        requirements: currentDraft.skills.map((s) => ({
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

  const goToPreview = () => {
    const currentDraft = commitAllWeightInputs();
    saveJobWizardDraft(currentDraft);
    router.push("/recruiter/jobs/new/preview");
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-4 dark:border-white/[0.08] sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/recruiter/jobs"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#F97316] dark:text-zinc-400"
          >
            <ArrowLeft className="size-3.5" />
            Back to Job Postings
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
            Create Job Opening
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isCreatingJob}
            onClick={() => handleCreate("DRAFT")}
            className={quietButtonClass}
          >
            <Save className="size-3.5" />
            Save Draft
          </button>
          <button
            type="button"
            onClick={goToPreview}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B] hover:bg-[#EA580C]"
          >
            Preview &amp; Publish
            <ArrowRight className="size-3.5" />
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

      <nav
        aria-label="Job creation steps"
        className="grid grid-cols-2 gap-2 sm:grid-cols-5"
      >
        {stepNames.map((label, idx) => {
          const stepNum = idx + 1;
          const active = activeStep === stepNum;
          return (
            <button
              key={label}
              type="button"
              onClick={() => {
                if (activeStep === 3 && stepNum !== 3) {
                  commitAllWeightInputs();
                }
                if (stepNum === 5) {
                  goToPreview();
                } else {
                  setActiveStep(stepNum);
                }
              }}
              className={`rounded-lg border p-2.5 text-left transition-colors ${
                active
                  ? "border-[#F97316] bg-orange-50 dark:bg-[#241911]"
                  : "border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]"
              }`}
            >
              <span className="block font-mono text-[10px] uppercase text-slate-500 dark:text-zinc-400">
                Step 0{stepNum}
              </span>
              <span className="mt-0.5 block text-xs font-semibold text-[#090D16] dark:text-white">
                {label}
              </span>
            </button>
          );
        })}
      </nav>

      {activeStep === 1 && (
        <section className={`${cardClass} space-y-4`}>
          <div className="border-b border-slate-200 pb-3 dark:border-white/10">
            <h2 className="text-base font-bold">
              Step 1: Role Scope &amp; Job Description
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="job-wizard-title"
                className="mb-1 block text-xs font-semibold"
              >
                Job Title *
              </label>
              <input
                id="job-wizard-title"
                className={inputClass}
                value={draft.title}
                onChange={(e) => updateDraft({ title: e.target.value })}
                placeholder="e.g. Senior Distributed Systems Engineer"
              />
            </div>
            <div>
              <label
                htmlFor="job-wizard-location"
                className="mb-1 block text-xs font-semibold"
              >
                Location
              </label>
              <input
                id="job-wizard-location"
                className={inputClass}
                value={draft.location}
                onChange={(e) => updateDraft({ location: e.target.value })}
                placeholder="e.g. Dhaka / Remote"
              />
            </div>
            <div>
              <label
                htmlFor="job-wizard-work-arrangement"
                className="mb-1 block text-xs font-semibold"
              >
                Work Arrangement
              </label>
              <select
                id="job-wizard-work-arrangement"
                className={inputClass}
                value={draft.workArrangement}
                onChange={(e) =>
                  updateDraft({
                    workArrangement: e.target.value as WorkArrangement | "",
                  })
                }
              >
                <option value="">Unspecified</option>
                <option value="REMOTE">Remote</option>
                <option value="HYBRID">Hybrid</option>
                <option value="ONSITE">Onsite</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="job-wizard-job-type"
                className="mb-1 block text-xs font-semibold"
              >
                Job Type
              </label>
              <select
                id="job-wizard-job-type"
                className={inputClass}
                value={draft.jobType}
                onChange={(e) =>
                  updateDraft({ jobType: e.target.value as JobType | "" })
                }
              >
                <option value="">Unspecified</option>
                <option value="FULL_TIME">Full-time</option>
                <option value="CONTRACT">Contract</option>
                <option value="PART_TIME">Part-time</option>
                <option value="INTERNSHIP">Internship</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="job-wizard-experience-level"
                className="mb-1 block text-xs font-semibold"
              >
                Experience Level
              </label>
              <select
                id="job-wizard-experience-level"
                className={inputClass}
                value={draft.experienceLevel}
                onChange={(e) =>
                  updateDraft({
                    experienceLevel: e.target.value as ExperienceLevel | "",
                  })
                }
              >
                <option value="">Unspecified</option>
                <option value="ENTRY">Entry</option>
                <option value="MID">Mid</option>
                <option value="SENIOR">Senior</option>
                <option value="STAFF">Staff</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="job-wizard-closing-date"
                className="mb-1 block text-xs font-semibold"
              >
                Closing Date
              </label>
              <input
                id="job-wizard-closing-date"
                type="date"
                min={minClosingDate}
                className={inputClass}
                value={draft.closesAt}
                onChange={(e) => updateDraft({ closesAt: e.target.value })}
              />
              {isDraftClosingDateInvalid ? (
                <p className="mt-1 text-[11px] font-medium text-red-700 dark:text-red-300">
                  Please enter a valid closing date (YYYY-MM-DD).
                </p>
              ) : isDraftClosingDateExpired ? (
                <p className="mt-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                  This closing date has passed. You can save as a draft, but
                  publishing as active requires today or a future date.
                </p>
              ) : null}
            </div>
          </div>

          <div>
            <label
              htmlFor="job-wizard-description"
              className="mb-1 block text-xs font-semibold"
            >
              Job Description * (min 20 characters)
            </label>
            <textarea
              id="job-wizard-description"
              rows={6}
              className={`${inputClass} resize-y`}
              value={draft.description}
              onChange={(e) => updateDraft({ description: e.target.value })}
              placeholder="Describe architecture, stack, and domain responsibilities..."
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold">
              Key Responsibilities
            </label>
            <div className="flex gap-2">
              <input
                className={inputClass}
                value={responsibilityInput}
                onChange={(e) => setResponsibilityInput(e.target.value)}
                placeholder="Add a responsibility item..."
              />
              <button
                type="button"
                onClick={() => {
                  if (!responsibilityInput.trim()) return;
                  updateDraft({
                    responsibilities: [
                      ...draft.responsibilities,
                      responsibilityInput.trim(),
                    ],
                  });
                  setResponsibilityInput("");
                }}
                className={quietButtonClass}
              >
                <Plus className="size-3.5" />
                Add
              </button>
            </div>
            {draft.responsibilities.length > 0 && (
              <ul className="space-y-1.5">
                {draft.responsibilities.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-center justify-between gap-2 rounded border border-slate-200 px-3 py-1.5 text-xs dark:border-white/10"
                  >
                    <span>{item}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft({
                          responsibilities: draft.responsibilities.filter(
                            (_, i) => i !== idx,
                          ),
                        })
                      }
                      className="text-red-500"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">
              Eligibility Notes (optional)
            </label>
            <textarea
              rows={2}
              className={`${inputClass} resize-y`}
              value={draft.eligibilityNotes}
              onChange={(e) =>
                updateDraft({ eligibilityNotes: e.target.value })
              }
              placeholder="Work authorization, timezone overlap, etc."
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setActiveStep(2)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B]"
            >
              Next: Skill Taxonomy
              <ArrowRight className="size-3.5" />
            </button>
          </div>
        </section>
      )}

      {activeStep === 2 && (
        <section className={`${cardClass} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
            <div>
              <h2 className="text-base font-bold">
                Step 2: Canonical Skill Taxonomy
              </h2>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Select canonical skills from the TalentGraph taxonomy ({draft.skills.length} selected).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveStep(3)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B]"
            >
              Next: Configure Weights
              <ArrowRight className="size-3.5" />
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              className={`${inputClass} pl-9`}
              value={skillQuery}
              onChange={(e) => setSkillQuery(e.target.value)}
              placeholder="Search canonical skills (e.g. TypeScript, PostgreSQL, Go)..."
            />
          </div>

          {isSkillsLoading ? (
            <p className="text-xs text-slate-500">Searching skills...</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {availableSkills.map((skill) => {
                const selected = draft.skills.some(
                  (s) => s.skillId === skill.id,
                );
                return (
                  <button
                    key={skill.id}
                    type="button"
                    disabled={selected}
                    onClick={() => addSkill(skill)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? "border-emerald-500/40 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : "border-slate-200 bg-slate-50 hover:border-[#F97316] dark:border-white/10 dark:bg-[#0B0C0E]"
                    }`}
                  >
                    {selected ? (
                      <Check className="size-3.5" />
                    ) : (
                      <Plus className="size-3.5" />
                    )}
                    {skill.name}
                    <span className="text-[10px] opacity-70">
                      ({skill.category})
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {draft.skills.length > 0 && (
            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-white/10">
              <h3 className="text-xs font-semibold uppercase text-slate-500">
                Selected Skills
              </h3>
              <div className="flex flex-wrap gap-2">
                {draft.skills.map((s) => (
                  <span
                    key={s.skillId}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold dark:border-white/10 dark:bg-[#0B0C0E]"
                  >
                    {s.name}
                    <button
                      type="button"
                      onClick={() => {
                        clearWeightInputKey(s.skillId);
                        updateDraft({
                          skills: draft.skills.filter(
                            (item) => item.skillId !== s.skillId,
                          ),
                        });
                      }}
                      className="text-red-500"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {activeStep === 3 && (
        <section className={`${cardClass} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
            <div>
              <h2 className="text-base font-bold">
                Step 3: Deterministic Skill Weights
              </h2>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Current total weight: <strong>{weightSum}</strong> (weights are
                normalized automatically during scoring; normalizing to 100 is
                recommended).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={draft.skills.length === 0}
                onClick={normalizeWeights}
                className={quietButtonClass}
              >
                Normalize to 100%
              </button>
              <button
                type="button"
                onClick={() => {
                  commitAllWeightInputs();
                  setActiveStep(4);
                }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B]"
              >
                Next: Assessment Protocol
                <ArrowRight className="size-3.5" />
              </button>
            </div>
          </div>

          {draft.skills.length === 0 ? (
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              Add skills in Step 2 first.
            </p>
          ) : (
            <div className="space-y-3">
              {draft.skills.map((skill) => (
                <div
                  key={skill.skillId}
                  className="grid grid-cols-1 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#0B0C0E] sm:grid-cols-3"
                >
                  <div>
                    <p className="text-sm font-bold">{skill.name}</p>
                    <label className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-400">
                      <input
                        type="checkbox"
                        checked={skill.isPreferred}
                        onChange={(e) =>
                          updateDraft({
                            skills: draft.skills.map((s) =>
                              s.skillId === skill.skillId
                                ? { ...s, isPreferred: e.target.checked }
                                : s,
                            ),
                          })
                        }
                      />
                      Preferred (optional)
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
                        const sanitized = sanitizeSkillWeightInput(
                          e.target.value,
                        );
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
                        updateDraft({
                          skills: draft.skills.filter(
                            (s) => s.skillId !== skill.skillId,
                          ),
                        });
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
          )}
        </section>
      )}

      {activeStep === 4 && (
        <AssessmentProtocolStep
          draft={draft}
          onUpdateDraft={updateDraft}
          isCompanyVerified={isCompanyVerified}
          isCreatingJob={isCreatingJob}
          onBack={() => setActiveStep(3)}
          onSaveDraft={() => handleCreate("DRAFT")}
          onPublish={() => handleCreate("ACTIVE")}
          onPreview={goToPreview}
        />
      )}
    </div>
  );
}
