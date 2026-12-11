"use client";

import {
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  Check,
  CircleAlert,
  Clock3,
  FileText,
  GitBranch,
  Info,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  ShieldCheck,
  Target,
  Upload,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  useApplyToJob,
  useCandidateApplications,
  useCandidateProfile,
  useJobRequirements,
  usePublicJobById,
  useSkillGapsForJob,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";

const cardClassName =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/10 dark:bg-[#141414]";
const secondaryButtonClassName =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:opacity-50 dark:border-white/15 dark:bg-[#141414] dark:text-slate-100 dark:hover:bg-[#1B1E22]";
const primaryButtonClassName =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-bold text-zinc-950 transition-colors hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#0B0C0E] dark:focus-visible:ring-offset-[#141414]";
const quietTextClassName =
  "text-sm leading-relaxed text-slate-600 dark:text-zinc-400";
const eyebrowClassName =
  "text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-zinc-400";
const maximumCvSize = 10 * 1024 * 1024;

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface JobDetailsApplicationViewProps {
  jobId: string;
}

export function JobDetailsApplicationView({
  jobId,
}: JobDetailsApplicationViewProps) {
  const { user } = useAuth();
  const { data: jobRes, isLoading, isError } = usePublicJobById(jobId);
  const { data: reqRes } = useJobRequirements(jobId);
  const { data: gapRes } = useSkillGapsForJob(jobId, Boolean(user));
  const { data: profileRes } = useCandidateProfile(Boolean(user));
  const { data: appsRes } = useCandidateApplications(
    { limit: 100 },
    Boolean(user),
  );
  const { mutate: submitApplication, isPending: isSubmitting } =
    useApplyToJob();

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [cvError, setCvError] = useState("");
  const cvInputRef = useRef<HTMLInputElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const job = jobRes?.data;
  const requirements = reqRes?.data ?? job?.requirements ?? [];
  const gaps = gapRes?.data?.gaps ?? [];
  const gapBySkillId = new Map(gaps.map((g) => [g.skillId, g]));
  const profileCvUrl = profileRes?.data?.cvUrl?.trim() || "";
  const existingApplication = appsRes?.data?.find((app) => app.jobId === jobId);
  const canSubmit =
    Boolean(job) &&
    !existingApplication &&
    (Boolean(cvFile) || Boolean(profileCvUrl));

  useEffect(() => {
    if (!isDrawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsDrawerOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isDrawerOpen]);

  const handleCvSelection = (file?: File) => {
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext !== "pdf" && ext !== "docx") {
      setCvError("Choose a PDF or DOCX file.");
      return;
    }
    if (file.size > maximumCvSize) {
      setCvError("The file is larger than the 10 MB limit.");
      return;
    }
    setCvFile(file);
    setCvError("");
  };

  const handleSubmitApplication = () => {
    if (!canSubmit) return;
    submitApplication(
      { jobId, cvFile },
      {
        onSuccess: () => {
          setIsDrawerOpen(false);
          setCvFile(null);
        },
      },
    );
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-slate-600 dark:text-zinc-400">
        <LoaderCircle className="size-5 animate-spin text-[#F97316]" />
        Loading job requisition...
      </div>
    );
  }

  if (isError || !job) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 text-center dark:border-white/10 dark:bg-[#141414]">
        <CircleAlert className="mx-auto size-8 text-amber-500" />
        <h1 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
          Job opening unavailable
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-zinc-400">
          This role may have been closed or belongs to an unverified company.
        </p>
        <Link
          href="/candidate/jobs"
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#F97316] px-4 py-2 text-sm font-bold text-[#090D16]"
        >
          Back to Explore Jobs
        </Link>
      </div>
    );
  }

  return (
    <div className="min-w-0 overflow-x-clip">
      <div className="flex min-w-0 flex-col gap-3 border-b border-slate-200 bg-slate-50 px-3 py-3 dark:border-white/10 dark:bg-[#0B0C0E] sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Link
            href="/candidate/jobs"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-[#141414] dark:text-slate-100 dark:hover:bg-[#1B1E22]"
          >
            <ArrowRight aria-hidden="true" className="size-4 rotate-180" />
            Back to Jobs
          </Link>
          <span className="max-w-full break-all rounded-md bg-sky-50 px-2 py-1 font-mono text-xs font-semibold text-sky-800 dark:bg-sky-500/15 dark:text-sky-300">
            {job.company.name}
          </span>
        </div>

        {existingApplication ? (
          <Link
            href="/candidate/applications"
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300"
          >
            <Check aria-hidden="true" className="size-4" />
            Applied ({existingApplication.status.replaceAll("_", " ")})
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            className={`${primaryButtonClassName} w-full shrink-0 sm:w-auto`}
          >
            <FileText aria-hidden="true" className="size-4" />
            Apply with Dossier
          </button>
        )}
      </div>

      <div className="mx-auto grid w-full min-w-0 max-w-[1440px] grid-cols-1 gap-4 px-3 py-4 sm:gap-5 sm:px-4 sm:py-6 lg:grid-cols-12 lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5 lg:col-span-8">
          <section className={cardClassName}>
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-orange-500/30 bg-orange-500/15 text-orange-700 dark:text-orange-400">
                  <BriefcaseBusiness aria-hidden="true" className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className={eyebrowClassName}>{job.company.name}</p>
                  <h1 className="mt-1 break-words text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
                    {job.title}
                  </h1>
                  {job.company.website && (
                    <a
                      href={job.company.website}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-block text-xs font-medium text-[#B94F0B] hover:underline dark:text-orange-300"
                    >
                      {job.company.website}
                    </a>
                  )}
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                <BadgeCheck aria-hidden="true" className="size-3.5" />
                Verified Company
              </span>
            </div>

            <div className="mt-5 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                {
                  label: "Arrangement",
                  value: job.workArrangement || "Not specified",
                  icon: BriefcaseBusiness,
                },
                {
                  label: "Location",
                  value: job.location || "Not specified",
                  icon: MapPin,
                },
                {
                  label: "Level",
                  value: job.experienceLevel || "Not specified",
                  icon: Target,
                },
                {
                  label: "Application sync",
                  value: "0 quota consumed",
                  icon: BadgeCheck,
                },
              ].map(({ label, value, icon: Icon }) => (
                <div
                  key={label}
                  className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#0B0C0E]"
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-zinc-400">
                    <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                    {label}
                  </span>
                  <span className="mt-1 block break-words text-sm font-bold text-slate-900 dark:text-slate-100">
                    {value}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-white/10">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Role Description
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-zinc-300">
                {job.description}
              </p>
            </div>

            {job.responsibilities.length > 0 && (
              <div className="mt-5 border-t border-slate-200 pt-4 dark:border-white/10">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Responsibilities
                </h2>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-700 dark:text-zinc-300">
                  {job.responsibilities.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {job.eligibilityNotes && (
              <div className="mt-5 border-t border-slate-200 pt-4 dark:border-white/10">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Eligibility Notes
                </h2>
                <p className="mt-2 text-sm text-slate-700 dark:text-zinc-300">
                  {job.eligibilityNotes}
                </p>
              </div>
            )}
          </section>

          <section className={cardClassName}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Weighted Skill Requirements &amp; Your Readiness
                </h2>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Deterministic scoring weights set by the hiring team
                </p>
              </div>
              {gapRes?.data && (
                <span className="rounded bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-800 dark:bg-[#0B0C0E] dark:text-zinc-200">
                  {gapRes.data.summary.metRequirements} /{" "}
                  {gapRes.data.summary.totalRequirements} thresholds met
                </span>
              )}
            </div>

            {requirements.length === 0 ? (
              <p className={`mt-4 ${quietTextClassName}`}>
                No explicit skill weights are listed on this job.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {requirements.map((req) => {
                  const gap = gapBySkillId.get(req.skillId);
                  return (
                    <div
                      key={req.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-[#0B0C0E]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {req.skill.name}
                          </span>
                          <span className="rounded bg-white px-2 py-0.5 text-xs font-mono font-semibold text-slate-700 dark:bg-[#141414] dark:text-zinc-300">
                            Weight: {req.weight}% · Min: {req.minThreshold}
                          </span>
                          {req.isPreferred && (
                            <span className="rounded bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-500/15 dark:text-sky-300">
                              Preferred
                            </span>
                          )}
                        </div>
                        {gap && (
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-semibold ${
                              gap.metThreshold
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                : gap.isVerified
                                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                                  : "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-zinc-300"
                            }`}
                          >
                            {gap.metThreshold
                              ? `Met (${Math.round(gap.candidateScore)})`
                              : gap.isVerified
                                ? `Score ${Math.round(gap.candidateScore)} (Gap ${gap.gap})`
                                : "No verified evidence yet"}
                          </span>
                        )}
                      </div>
                      {gap && (
                        <p className="mt-2 text-xs text-slate-600 dark:text-zinc-400">
                          {gap.recommendation}{" "}
                          {gap.percentile.isAvailable &&
                          gap.percentile.percentile !== null
                            ? `(${gap.percentile.percentile}th percentile)`
                            : "(Not enough cohort data yet)"}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-4 lg:col-span-4">
          <section className={cardClassName}>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Application Checklist
            </h2>
            <ul className="mt-3 space-y-2.5 text-xs text-slate-700 dark:text-zinc-300">
              <li className="flex items-start gap-2">
                <FileText className="mt-0.5 size-4 shrink-0 text-[#F97316]" />
                <span>
                  {profileCvUrl
                    ? "Saved profile CV ready (or upload a role-specific CV when applying)."
                    : "Upload a PDF or DOCX CV in the application drawer or your profile."}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <GitBranch className="mt-0.5 size-4 shrink-0 text-sky-500" />
                <span>
                  Cached SkillGraph evidence is reused with 0 sync quota drain.
                </span>
              </li>
              {job.assessment && (
                <li className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                  <span>
                    Includes mobile assessment: {job.assessment.title} (
                    {Math.round(job.assessment.overallDurationSecs / 60)} min).
                  </span>
                </li>
              )}
              {job.closesAt && (
                <li className="flex items-start gap-2">
                  <Clock3 className="mt-0.5 size-4 shrink-0 text-amber-500" />
                  <span>
                    Closes {new Date(job.closesAt).toLocaleDateString()}.
                  </span>
                </li>
              )}
            </ul>
          </section>
        </aside>
      </div>

      {isDrawerOpen && (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-50 bg-black/60"
            onClick={() => setIsDrawerOpen(false)}
          />
          <aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="apply-drawer-title"
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#141414]"
          >
            <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 dark:border-white/10 sm:px-6">
              <div>
                <p className={eyebrowClassName}>Application Dossier</p>
                <h2
                  id="apply-drawer-title"
                  className="text-base font-bold text-slate-900 dark:text-white"
                >
                  Apply to {job.title}
                </h2>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                aria-label="Close application drawer"
                onClick={() => setIsDrawerOpen(false)}
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-white/10"
              >
                <X className="size-5" />
              </button>
            </header>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
              <section>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  1. CV Snapshot
                </h3>
                <div className={`${cardClassName} mt-3 space-y-3`}>
                  {cvFile ? (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {cvFile.name}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-zinc-400">
                          {formatFileSize(cvFile.size)} · Custom CV for this
                          application
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCvFile(null)}
                        className="text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                      >
                        Remove
                      </button>
                    </div>
                  ) : profileCvUrl ? (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                          Using your saved profile CV
                        </p>
                        <p className="text-xs text-slate-600 dark:text-zinc-400">
                          Or upload a tailored PDF/DOCX below.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-amber-700 dark:text-amber-400">
                      Attach a PDF or DOCX CV (required since no profile CV is
                      saved yet).
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => cvInputRef.current?.click()}
                    className={secondaryButtonClassName}
                  >
                    <Upload aria-hidden="true" className="size-4" />
                    {cvFile ? "Replace CV File" : "Upload Custom CV (Optional)"}
                  </button>
                  <input
                    ref={cvInputRef}
                    type="file"
                    accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="sr-only"
                    onChange={(e) => {
                      handleCvSelection(e.currentTarget.files?.[0]);
                      e.currentTarget.value = "";
                    }}
                  />
                  {cvError && (
                    <p
                      role="alert"
                      className="text-xs font-medium text-red-700 dark:text-red-400"
                    >
                      {cvError}
                    </p>
                  )}
                </div>
              </section>

              <section className="rounded-lg border border-amber-500/25 bg-amber-50 p-3 dark:bg-amber-500/10">
                <div className="flex items-start gap-2.5">
                  <LockKeyhole className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
                  <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                    Submitting locks an immutable CV snapshot and computes your
                    deterministic weighted match score against this job&apos;s
                    requirements.
                  </p>
                </div>
              </section>
            </div>

            <footer className="border-t border-slate-200 bg-white px-4 py-4 dark:border-white/10 dark:bg-[#141414] sm:px-6">
              <div className="mb-3 flex items-start gap-2 text-xs text-slate-600 dark:text-zinc-400">
                <Info className="mt-0.5 size-4 shrink-0 text-sky-500" />
                <span>
                  Human hiring managers make all final interview and hiring
                  decisions.
                </span>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className={secondaryButtonClassName}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!canSubmit || isSubmitting}
                  onClick={handleSubmitApplication}
                  className={`${primaryButtonClassName} flex-1`}
                >
                  {isSubmitting ? (
                    <>
                      <LoaderCircle className="size-4 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    "Submit Application (0 Quota)"
                  )}
                </button>
              </div>
            </footer>
          </aside>
        </>
      )}
    </div>
  );
}
