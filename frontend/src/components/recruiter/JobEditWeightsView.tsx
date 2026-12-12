"use client";

import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  FlaskConical,
  History,
  Plus,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/providers/authProvider";

interface WeightSkill {
  id: string;
  name: string;
  required: boolean;
  weight: number;
  minimum: number;
}

interface WeightDraft {
  skills: WeightSkill[];
  reviewed: boolean;
}

interface JobEditWeightsViewProps {
  jobId: string;
}

const STORAGE_PREFIX = "talentgraph-job-edit-weights-v1:";
const weightColors = ["#F97316", "#3B82F6", "#22C55E", "#A855F7"];
const panelClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-white/[0.08] dark:bg-[#121417] sm:p-4";
const insetClass =
  "min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.08] dark:bg-[#171A1F]";
const quietButtonClass =
  "inline-flex min-h-9 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.1] dark:bg-[#171A1F] dark:text-zinc-300 dark:hover:bg-[#20242B]";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isWeightSkill(value: unknown): value is WeightSkill {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.required === "boolean" &&
    typeof value.weight === "number" &&
    Number.isFinite(value.weight) &&
    value.weight >= 0 &&
    value.weight <= 100 &&
    typeof value.minimum === "number" &&
    Number.isInteger(value.minimum) &&
    value.minimum >= 0 &&
    value.minimum <= 100
  );
}

function isWeightDraft(value: unknown): value is WeightDraft {
  return (
    isRecord(value) &&
    Array.isArray(value.skills) &&
    value.skills.every(isWeightSkill) &&
    typeof value.reviewed === "boolean"
  );
}

function formatWeight(value: number) {
  return `${(Math.round(value * 10) / 10).toFixed(1)}%`;
}

export default function JobEditWeightsView({
  jobId,
}: JobEditWeightsViewProps) {
  const { user } = useAuth();
  const displayJobId = jobId ? `#${jobId}` : "#UNASSIGNED";
  const accountLabel = user?.name?.trim() || "Recruiter Account";
  const storageKey = `${STORAGE_PREFIX}${encodeURIComponent(jobId)}`;
  const [skills, setSkills] = useState<WeightSkill[]>([]);
  const [reviewed, setReviewed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;

      setSkills([]);
      setReviewed(false);
      setSaved(false);
      setStatusMessage("");

      try {
        const stored = window.sessionStorage.getItem(storageKey);
        if (stored === null) return;

        const parsed: unknown = JSON.parse(stored);
        if (!isWeightDraft(parsed)) {
          setStatusMessage(
            "The saved draft has an invalid format. Start a new draft or discard this one.",
          );
          return;
        }

        setSkills(parsed.skills);
        setReviewed(parsed.reviewed);
        setSaved(true);
      } catch {
        setStatusMessage("The saved draft could not be loaded from this session.");
      }
    });

    return () => {
      active = false;
    };
  }, [storageKey]);

  const allocatedWeight = useMemo(
    () => skills.reduce((total, skill) => total + skill.weight, 0),
    [skills],
  );
  const validWeights =
    skills.length > 0 &&
    skills.every((skill) => skill.name.trim().length > 0) &&
    Math.round(allocatedWeight * 10) === 1000;

  function updateSkill(id: string, patch: Partial<WeightSkill>) {
    setSkills((current) =>
      current.map((skill) =>
        skill.id === id ? { ...skill, ...patch } : skill,
      ),
    );
    setSaved(false);
  }

  function addSkill() {
    setSkills((current) => [
      ...current,
      {
        id: window.crypto.randomUUID(),
        name: "",
        required: true,
        weight: 0,
        minimum: 0,
      },
    ]);
    setSaved(false);
    setStatusMessage("Added an empty skill weight row.");
  }

  function normalizeWeights() {
    if (skills.length === 0) {
      setStatusMessage("Add a skill before normalizing weights.");
      return;
    }

    const tenthsPerSkill = Math.floor(1000 / skills.length);
    const remainingTenths = 1000 - tenthsPerSkill * skills.length;
    setSkills((current) =>
      current.map((skill, index) => ({
        ...skill,
        weight:
          (tenthsPerSkill + (index < remainingTenths ? 1 : 0)) / 10,
      })),
    );
    setSaved(false);
    setStatusMessage("Weights normalized to exactly 100.0%.");
  }

  function saveDraft() {
    try {
      window.sessionStorage.setItem(
        storageKey,
        JSON.stringify({ skills, reviewed } satisfies WeightDraft),
      );
      setSaved(true);
      setStatusMessage("Draft saved in this browser session.");
    } catch {
      setSaved(false);
      setStatusMessage("The draft could not be saved in this browser session.");
    }
  }

  function discardDraft() {
    try {
      window.sessionStorage.removeItem(storageKey);
      setSkills([]);
      setReviewed(false);
      setSaved(false);
      setStatusMessage("Draft discarded. No saved job configuration was changed.");
    } catch {
      setStatusMessage("The saved draft could not be removed from this session.");
    }
  }

  return (
    <div className="w-full min-w-0 overflow-x-clip text-[#090D16] dark:text-[#D4D4D8]">
      <div className="mx-auto w-full max-w-[1440px] space-y-4">
        <section className="flex min-w-0 flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div className="min-w-0">
            <nav
              aria-label="Breadcrumb"
              className="flex flex-wrap items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-zinc-500"
            >
              <span>Recruiter</span>
              <span aria-hidden="true">/</span>
              <span>Jobs</span>
              <span aria-hidden="true">/</span>
              <span>{displayJobId}</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-700 dark:text-zinc-300">
                Weights
              </span>
            </nav>
            <div className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
              <h1 className="text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
                Job edit mode
              </h1>
              <span className="break-words text-xs text-slate-600 dark:text-zinc-400">
                {displayJobId} · Role Title Unassigned
              </span>
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              aria-live="polite"
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 font-mono text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-400"
            >
              <span
                className={`size-1.5 rounded-full ${saved ? "bg-emerald-500" : "bg-amber-500"}`}
              />
              {saved ? "Saved this session" : "Draft not saved"}
            </span>
            <Link href="/recruiter/jobs" className={quietButtonClass}>
              <ArrowLeft aria-hidden="true" className="size-3.5" />
              Back to jobs
            </Link>
            <button
              type="button"
              onClick={saveDraft}
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#D4621A] px-3.5 py-1.5 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#B94F0B] dark:hover:bg-[#E47735] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
            >
              <Save aria-hidden="true" className="size-3.5" />
              Save draft
            </button>
          </div>
        </section>

        {statusMessage && (
          <p
            role="status"
            className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-[#E5933A]"
          >
            {statusMessage}
          </p>
        )}

        <section
          aria-label="Configuration notice"
          className="flex min-w-0 items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-[#44301B] dark:bg-[#171A1F] sm:gap-3.5 sm:p-4"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-white text-amber-700 dark:border-[#44301B] dark:bg-[#20242B] dark:text-[#E5933A]">
            <TriangleAlert aria-hidden="true" className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs font-semibold text-[#090D16] dark:text-white">
                Configuration draft
              </h2>
              <span className="rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-[#E5933A]">
                UNASSIGNED ROLE
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              This view has no connected saved job configuration or ranked
              applicant data. Weight edits can be saved as a browser-session
              draft; no candidate scores or published settings are changed here.
            </p>
          </div>
          <span className="hidden shrink-0 font-mono text-xs text-slate-500 dark:text-zinc-500 sm:block">
            {displayJobId}
          </span>
        </section>

        <section
          id="configuration-history"
          className={`${panelClass} space-y-3`}
          aria-labelledby="history-heading"
        >
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <History aria-hidden="true" className="size-4 shrink-0 text-orange-600 dark:text-[#F97316]" />
              <h2
                id="history-heading"
                className="text-xs font-semibold uppercase tracking-wider text-[#090D16] dark:text-white"
              >
                Requisition configuration history
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-500 dark:text-zinc-500">
              <span className="size-1.5 rounded-full bg-slate-400 dark:bg-zinc-600" />
              No saved versions
            </span>
          </div>
          <div className={`${insetClass} flex min-w-0 items-center gap-2.5`}>
            <History aria-hidden="true" className="size-4 shrink-0 text-slate-600 dark:text-zinc-500" />
            <p className="min-w-0 text-xs text-slate-600 dark:text-zinc-400">
              Configuration versions will appear here when connected job data
              is available.
            </p>
          </div>
        </section>

        <nav
          aria-label="Job configuration steps"
          className="flex min-w-0 gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-white p-1 dark:border-white/[0.08] dark:bg-[#121417]"
        >
          <span className="flex shrink-0 items-center gap-2 rounded px-2.5 py-1.5 text-xs text-slate-500 dark:text-zinc-500 sm:px-3">
            <span className="flex size-4 items-center justify-center rounded-full border border-slate-300 font-mono text-[9px] dark:border-white/[0.12]">
              1
            </span>
            Role basics
          </span>
          <ArrowRight aria-hidden="true" className="my-auto size-3 shrink-0 text-slate-600 dark:text-zinc-600" />
          <span className="flex shrink-0 items-center gap-2 rounded px-2.5 py-1.5 text-xs text-slate-500 dark:text-zinc-500 sm:px-3">
            <span className="flex size-4 items-center justify-center rounded-full border border-slate-300 font-mono text-[9px] dark:border-white/[0.12]">
              2
            </span>
            Taxonomy &amp; requirements
          </span>
          <ArrowRight aria-hidden="true" className="my-auto size-3 shrink-0 text-slate-600 dark:text-zinc-600" />
          <span
            aria-current="step"
            className="flex shrink-0 items-center gap-2 rounded bg-[#F97316] px-2.5 py-1.5 text-xs font-semibold text-[#18181B] sm:px-3"
          >
            <span className="flex size-4 items-center justify-center rounded-full bg-white font-mono text-[9px] font-bold text-orange-700">
              3
            </span>
            Weights &amp; thresholds
          </span>
          <ArrowRight aria-hidden="true" className="my-auto size-3 shrink-0 text-slate-600 dark:text-zinc-600" />
          <span className="flex shrink-0 items-center gap-2 rounded px-2.5 py-1.5 text-xs text-slate-500 dark:text-zinc-500 sm:px-3">
            <span className="flex size-4 items-center justify-center rounded-full border border-slate-300 font-mono text-[9px] dark:border-white/[0.12]">
              4
            </span>
            Assessment logic
          </span>
        </nav>

        <div className="grid min-w-0 grid-cols-1 items-start gap-3.5 xl:grid-cols-12 xl:gap-4">
          <div className="flex min-w-0 flex-col gap-3.5 xl:col-span-8 xl:gap-4">
            <section className={`${panelClass} space-y-3`} aria-labelledby="weights-heading">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2
                    id="weights-heading"
                    className="text-sm font-semibold text-[#090D16] dark:text-white"
                  >
                    Deterministic weight matrix
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                    Assign each skill a weight. The total must equal exactly
                    100.0% before it can be considered valid.
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium ${
                    validWeights
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]"
                      : "border-amber-300 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-[#E5933A]"
                  }`}
                >
                  {validWeights ? (
                    <CheckCircle2 aria-hidden="true" className="size-3.5" />
                  ) : (
                    <SlidersHorizontal aria-hidden="true" className="size-3.5" />
                  )}
                  {validWeights ? "100.0% validated" : "Draft total"}
                </span>
              </div>

              <div className="space-y-1.5">
                <div
                  aria-label={`Skill weights allocated: ${formatWeight(allocatedWeight)}`}
                  className="flex h-2.5 min-w-0 overflow-hidden rounded-full border border-slate-200 bg-slate-100 dark:border-white/[0.08] dark:bg-[#171A1F]"
                >
                  {skills.map((skill, index) => (
                    <span
                      key={skill.id}
                      title={`${skill.name || `Skill ${index + 1}`}: ${formatWeight(skill.weight)}`}
                      className="h-full transition-[width]"
                      style={{
                        width: `${Math.min(Math.max(skill.weight, 0), 100)}%`,
                        backgroundColor: weightColors[index % weightColors.length],
                      }}
                    />
                  ))}
                </div>
                {skills.length > 0 ? (
                  <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-slate-600 dark:text-zinc-400">
                    {skills.map((skill, index) => (
                      <span key={skill.id} className="inline-flex min-w-0 items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="size-2 shrink-0 rounded-sm"
                          style={{
                            backgroundColor: weightColors[index % weightColors.length],
                          }}
                        />
                        <span className="break-words">
                          {skill.name.trim() || `Skill ${index + 1}`} (
                          {formatWeight(skill.weight)})
                        </span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-zinc-500">
                    No skill weights have been configured.
                  </p>
                )}
              </div>

              <div className="space-y-2.5">
                {skills.map((skill, index) => (
                  <article
                    key={skill.id}
                    className="min-w-0 space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.08] dark:bg-[#171A1F]"
                  >
                    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="flex size-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white font-mono text-xs font-bold text-orange-700 dark:border-white/[0.08] dark:bg-[#20242B] dark:text-[#F97316]"
                        >
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <input
                          aria-label={`Skill name ${index + 1}`}
                          value={skill.name}
                          onChange={(event) =>
                            updateSkill(skill.id, { name: event.target.value })
                          }
                          placeholder="Enter a skill or competency"
                          className="h-8 min-w-[min(100%,140px)] flex-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-[#090D16] outline-none placeholder:text-slate-600 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 dark:border-white/[0.1] dark:bg-[#111316] dark:text-white dark:placeholder:text-zinc-500"
                        />
                        <label className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 dark:border-white/[0.1] dark:bg-[#111316] dark:text-zinc-300">
                          <input
                            type="checkbox"
                            checked={skill.required}
                            onChange={(event) =>
                              updateSkill(skill.id, {
                                required: event.target.checked,
                              })
                            }
                            aria-label={`Mark ${skill.name || `skill ${index + 1}`} as required`}
                            className="size-3.5 rounded border-slate-300 accent-orange-600 focus:ring-orange-500 dark:border-zinc-600"
                          />
                          Required
                        </label>
                      </div>
                      <div className="flex min-w-0 items-center gap-2 self-end sm:self-auto">
                        <label
                          htmlFor={`weight-value-${skill.id}`}
                          className="text-xs text-slate-500 dark:text-zinc-500"
                        >
                          Weight
                        </label>
                        <div className="flex h-8 items-center rounded-md border border-slate-200 bg-white px-2 dark:border-white/[0.1] dark:bg-[#111316]">
                          <input
                            id={`weight-value-${skill.id}`}
                            type="number"
                            min={0}
                            max={100}
                            step={0.1}
                            value={skill.weight}
                            onChange={(event) =>
                              updateSkill(skill.id, {
                                weight: Math.min(
                                  100,
                                  Math.max(
                                    0,
                                    Math.round(
                                      (Number(event.target.value) || 0) * 10,
                                    ) / 10,
                                  ),
                                ),
                              })
                            }
                            className="w-12 bg-transparent text-right font-mono text-xs font-semibold text-[#090D16] outline-none dark:text-white"
                            aria-label={`Weight percentage for skill ${index + 1}`}
                          />
                          <span className="ml-1 font-mono text-xs text-slate-500 dark:text-zinc-500">
                            %
                          </span>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove skill ${index + 1}`}
                          onClick={() => {
                            setSkills((current) =>
                              current.filter((item) => item.id !== skill.id),
                            );
                            setSaved(false);
                            setStatusMessage("Removed the skill weight row.");
                          }}
                          className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700 dark:text-zinc-500 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                        >
                          <Trash2 aria-hidden="true" className="size-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid min-w-0 grid-cols-1 gap-2.5 border-t border-slate-200 pt-2.5 dark:border-white/[0.06] sm:grid-cols-12 sm:items-center">
                      <div className="flex min-w-0 items-center gap-2 sm:col-span-7">
                        <span className="w-7 shrink-0 font-mono text-xs text-slate-500 dark:text-zinc-500">
                          0%
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={0.1}
                          value={skill.weight}
                          onChange={(event) =>
                            updateSkill(skill.id, {
                              weight: Number(event.target.value),
                            })
                          }
                          aria-label={`Weight slider for skill ${index + 1}`}
                          className="h-1.5 min-w-0 flex-1 cursor-pointer accent-orange-600"
                        />
                        <span className="w-10 shrink-0 text-right font-mono text-xs text-slate-500 dark:text-zinc-500">
                          100%
                        </span>
                      </div>
                      <label className="flex min-w-0 items-center gap-2 text-xs text-slate-600 dark:text-zinc-400 sm:col-span-5 sm:justify-end">
                        <span className="shrink-0">Minimum score</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={skill.minimum}
                          onChange={(event) =>
                            updateSkill(skill.id, {
                              minimum: Number(event.target.value),
                            })
                          }
                          aria-label={`Minimum qualifying score for skill ${index + 1}`}
                          className="h-1.5 min-w-0 flex-1 cursor-pointer accent-orange-600 sm:max-w-24"
                        />
                        <span className="w-8 shrink-0 text-right font-mono text-[#090D16] dark:text-white">
                          {skill.minimum}%
                        </span>
                      </label>
                    </div>
                  </article>
                ))}
              </div>

              <div className="flex min-w-0 flex-col gap-2 border-t border-slate-200 pt-3 dark:border-white/[0.06] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={addSkill}
                  className={quietButtonClass}
                >
                  <Plus aria-hidden="true" className="size-3.5" />
                  Add skill weight
                </button>
                <button
                  type="button"
                  onClick={normalizeWeights}
                  disabled={skills.length === 0}
                  className={quietButtonClass}
                >
                  <SlidersHorizontal aria-hidden="true" className="size-3.5" />
                  Normalize to 100%
                </button>
              </div>
            </section>

            <section className={`${panelClass} space-y-3`} aria-labelledby="review-heading">
              <div className="flex items-center gap-2">
                <ShieldCheck aria-hidden="true" className="size-4 text-emerald-700 dark:text-emerald-400" />
                <h2
                  id="review-heading"
                  className="text-xs font-semibold text-[#090D16] dark:text-white"
                >
                  Review &amp; save draft
                </h2>
              </div>
              <label className="flex min-w-0 cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={reviewed}
                  onChange={(event) => {
                    setReviewed(event.target.checked);
                    setSaved(false);
                  }}
                  className="mt-0.5 size-4 shrink-0 rounded border-slate-300 accent-orange-600 focus:ring-orange-500 dark:border-zinc-600"
                />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-[#090D16] dark:text-white">
                    I have reviewed these draft criteria
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                    This confirmation is stored with this browser-session
                    draft only. It does not publish or certify a job
                    configuration.
                  </span>
                </span>
              </label>
              <div className="flex min-w-0 flex-col gap-3 border-t border-slate-200 pt-3 dark:border-white/[0.06] sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 text-xs text-slate-500 dark:text-zinc-500">
                  <p>
                    <span className="font-mono text-slate-700 dark:text-zinc-300">
                      Job:
                    </span>{" "}
                    {displayJobId}
                  </p>
                  <p className="mt-0.5">
                    <span className="font-mono text-slate-700 dark:text-zinc-300">
                      Account:
                    </span>{" "}
                    {accountLabel}
                  </p>
                </div>
                <div className="flex min-w-0 flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={discardDraft}
                    className="inline-flex min-h-9 items-center justify-center rounded-lg border border-red-200 bg-white px-3 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 dark:border-red-900/50 dark:bg-[#171A1F] dark:text-red-400 dark:hover:bg-red-950/30"
                  >
                    Discard draft
                  </button>
                  <button
                    type="button"
                    onClick={saveDraft}
                    className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#D4621A] px-3.5 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#B94F0B] dark:hover:bg-[#E47735] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
                  >
                    <Save aria-hidden="true" className="size-3.5" />
                    Save draft
                  </button>
                </div>
              </div>
              {!validWeights && skills.length > 0 && (
                <p className="text-xs text-amber-800 dark:text-[#E5933A]">
                  Add a name to each skill and allocate exactly 100.0% to
                  validate the weight total.
                </p>
              )}
            </section>
          </div>

          <aside className="flex min-w-0 flex-col gap-3.5 xl:col-span-4 xl:gap-4">
            <section className={`${panelClass} space-y-3`} aria-labelledby="sandbox-heading">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <FlaskConical aria-hidden="true" className="size-4 shrink-0 text-orange-600 dark:text-[#F97316]" />
                  <h2
                    id="sandbox-heading"
                    className="text-xs font-semibold text-[#090D16] dark:text-white"
                  >
                    Draft impact preview
                  </h2>
                </div>
                <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[9px] text-slate-600 dark:border-white/[0.08] dark:bg-[#171A1F] dark:text-zinc-400">
                  LOCAL
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                A candidate impact projection is unavailable until applicant
                data is connected. Changing draft weights does not recalculate
                historical scores.
              </p>

              <div className={`${insetClass} space-y-2`}>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600 dark:text-zinc-400">
                    Role title
                  </span>
                  <span className="text-right font-medium text-[#090D16] dark:text-white">
                    Role Title Unassigned
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2 text-xs dark:border-white/[0.06]">
                  <span className="text-slate-600 dark:text-zinc-400">
                    Active ranked applicants
                  </span>
                  <span className="font-mono font-medium text-[#090D16] dark:text-white">
                    0
                  </span>
                </div>
              </div>

              <div className="flex min-h-24 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-4 text-center dark:border-white/[0.12] dark:bg-[#171A1F]">
                <BadgeCheck aria-hidden="true" className="size-5 text-slate-600 dark:text-zinc-500" />
                <p className="mt-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300">
                  No ranked applicant data
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-zinc-500">
                  Impact results will appear when applicant records are
                  connected.
                </p>
              </div>
            </section>

            <section className={`${panelClass} space-y-2.5`} aria-labelledby="provenance-heading">
              <div className="flex items-center gap-2">
                <Check aria-hidden="true" className="size-4 text-emerald-700 dark:text-emerald-400" />
                <h2
                  id="provenance-heading"
                  className="text-xs font-semibold text-[#090D16] dark:text-white"
                >
                  Evaluation integrity
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                Keep weights and minimum scores explicit so hiring decisions
                can be reviewed by people. Scores are not a substitute for
                recruiter judgment.
              </p>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs leading-relaxed text-emerald-900 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-emerald-300">
                No evaluation history is available for this unassigned role.
              </div>
            </section>

            <section className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 font-mono text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-400">
              <span>
                <span className="text-slate-800 dark:text-zinc-200">
                  Active schema:
                </span>{" "}
                Unassigned
              </span>
              <span>{accountLabel}</span>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
