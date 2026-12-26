"use client";

import {
  ArrowDownUp,
  BarChart3,
  Bolt,
  Check,
  Download,
  FileText,
  LoaderCircle,
  PartyPopper,
  Search,
  ShieldCheck,
  Smartphone,
  UserRound,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { downloadApplicationCv, openApplicationCv } from "@/api/application.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import {
  useApplicationPercentiles,
  useCandidateApplicationById,
  useCandidateApplications,
} from "@/hooks";
import { getApiErrorMessage } from "@/hooks/hookUtils";
import { useAuth } from "@/providers/authProvider";
import type { ApplicationStatus, CandidateApplicationItem } from "@/types";

type FilterTab = "All" | "Active" | "Shortlisted" | "Rejected";

const stages: { label: string; icon: LucideIcon }[] = [
  { label: "Applied", icon: Check },
  { label: "Under Review", icon: UserRound },
  { label: "Shortlisted", icon: UsersRound },
  { label: "Interview", icon: PartyPopper },
];

const cardClassName =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#141414] sm:p-5";

function getStageIndex(status: ApplicationStatus): number {
  switch (status) {
    case "APPLIED":
    case "ASSESSMENT_PENDING":
      return 0;
    case "UNDER_REVIEW":
      return 1;
    case "SHORTLISTED":
      return 2;
    case "INTERVIEW":
      return 3;
    case "REJECTED":
      return 1;
  }
}

function getStatusBadgeClass(status: ApplicationStatus): string {
  switch (status) {
    case "INTERVIEW":
    case "SHORTLISTED":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400";
    case "UNDER_REVIEW":
      return "bg-sky-500/15 text-sky-700 dark:text-sky-400";
    case "REJECTED":
      return "bg-rose-500/15 text-rose-700 dark:text-rose-400";
    default:
      return "bg-amber-500/15 text-amber-700 dark:text-amber-400";
  }
}

function ApplicationDetailModal({
  applicationId,
  onClose,
}: {
  applicationId: string;
  onClose: () => void;
}) {
  const { data: detailRes, isLoading } =
    useCandidateApplicationById(applicationId);
  const { data: percentilesRes } = useApplicationPercentiles(applicationId);
  const [cvAction, setCvAction] = useState<"preview" | "download" | null>(null);

  const detail = detailRes?.data;
  const percentiles = percentilesRes?.data?.percentiles ?? detail?.percentiles ?? [];

  const handleCvAction = async (mode: "preview" | "download") => {
    if (!detail) return;
    setCvAction(mode);
    try {
      if (mode === "preview") {
        await openApplicationCv("candidate", detail.id);
      } else {
        await downloadApplicationCv("candidate", detail.id);
      }
    } catch (error) {
      gooeyToast.error("CV Access Failed", {
        description: getApiErrorMessage(error, "Could not load CV snapshot."),
      });
    } finally {
      setCvAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-3 sm:p-6"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-detail-title"
        onClick={(e) => e.stopPropagation()}
        className="my-auto w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#141414] sm:p-6"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              Application Breakdown &amp; Anonymized Percentiles
            </p>
            <h2
              id="app-detail-title"
              className="mt-1 text-lg font-bold text-slate-900 dark:text-white"
            >
              {detail?.job.title || "Loading application..."}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close application details"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-white/10"
          >
            <X className="size-5" />
          </button>
        </div>

        {isLoading || !detail ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-600 dark:text-zinc-400">
            <LoaderCircle className="size-5 animate-spin text-[#F97316]" />
            Loading breakdown...
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-[#0B0C0E]">
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Match Score
                </p>
                <p className="mt-1 font-mono text-xl font-bold text-[#F97316]">
                  {Math.round(detail.matchScore)}%
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-[#0B0C0E]">
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Status
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                  {detail.status.replaceAll("_", " ")}
                </p>
              </div>
              <div className="col-span-2 rounded-lg bg-slate-50 p-3 dark:bg-[#0B0C0E] sm:col-span-1">
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  CV Snapshot
                </p>
                {detail.cvSnapshotUrl ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={cvAction !== null}
                      onClick={() => handleCvAction("preview")}
                      className="inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-white/15 dark:bg-[#141414] dark:text-white dark:hover:bg-[#1B1E22]"
                    >
                      {cvAction === "preview" ? (
                        <LoaderCircle className="size-3 animate-spin" />
                      ) : (
                        <FileText className="size-3 text-[#F97316]" />
                      )}
                      Preview CV
                    </button>
                    <button
                      type="button"
                      disabled={cvAction !== null}
                      onClick={() => handleCvAction("download")}
                      className="inline-flex min-h-8 items-center gap-1 rounded-md bg-[#F97316] px-2.5 py-1 text-xs font-bold text-[#090D16] transition-colors hover:bg-[#E85D04] disabled:opacity-50"
                    >
                      {cvAction === "download" ? (
                        <LoaderCircle className="size-3 animate-spin" />
                      ) : (
                        <Download className="size-3" />
                      )}
                      Download CV
                    </button>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                    No CV snapshot attached
                  </p>
                )}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                Per-Skill Deterministic Contributions
              </h3>
              <ul className="mt-2 space-y-2">
                {detail.perSkillBreakdown.map((item) => (
                  <li
                    key={item.skillId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-[#0B0C0E]"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {item.skillName}
                      </span>
                      <span className="ml-2 text-slate-600 dark:text-zinc-400">
                        Weight {item.weight}% · Score{" "}
                        {Math.round(item.candidateScore)}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-[#E85D04] dark:text-[#F97316]">
                      +{item.contribution.toFixed(1)} /{" "}
                      {item.maxContribution.toFixed(1)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                Anonymized Skill Percentiles
              </h3>
              {percentiles.length === 0 ? (
                <p className="mt-2 text-xs text-slate-600 dark:text-zinc-400">
                  No skill percentile records for this job.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {percentiles.map((p) => (
                    <li
                      key={p.skillId}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-[#0B0C0E]"
                    >
                      <span className="font-medium text-slate-800 dark:text-zinc-200">
                        {p.skillName}
                      </span>
                      <span className="font-mono font-semibold text-slate-700 dark:text-zinc-300">
                        {p.badge ??
                          (p.isAvailable && p.percentile !== null
                            ? `Ahead of ${p.percentile}% of peers`
                            : "Verified · Building peer pool")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function CandidateApplicationsView() {
  const { user } = useAuth();
  const [filterTab, setFilterTab] = useState<FilterTab>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [isNewestFirst, setIsNewestFirst] = useState(true);
  const [selectedApplicationId, setSelectedApplicationId] = useState<
    string | null
  >(null);
  const [cvLoadingState, setCvLoadingState] = useState<{
    id: string;
    mode: "preview" | "download";
  } | null>(null);

  const handleCardCvAction = async (
    applicationId: string,
    mode: "preview" | "download",
  ) => {
    setCvLoadingState({ id: applicationId, mode });
    try {
      if (mode === "preview") {
        await openApplicationCv("candidate", applicationId);
      } else {
        await downloadApplicationCv("candidate", applicationId);
      }
    } catch (error) {
      gooeyToast.error("CV Access Failed", {
        description: getApiErrorMessage(error, "Could not load CV snapshot."),
      });
    } finally {
      setCvLoadingState(null);
    }
  };

  const { data, isLoading, isError } = useCandidateApplications(
    { limit: 50 },
    Boolean(user),
  );
  const applications = useMemo(() => data?.data ?? [], [data?.data]);

  const visibleApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications
      .filter((app) => {
        if (filterTab === "Active") return app.status !== "REJECTED";
        if (filterTab === "Shortlisted") {
          return app.status === "SHORTLISTED" || app.status === "INTERVIEW";
        }
        if (filterTab === "Rejected") return app.status === "REJECTED";
        return true;
      })
      .filter(
        (app) =>
          !q ||
          app.job.title.toLowerCase().includes(q) ||
          app.job.company.name.toLowerCase().includes(q),
      )
      .sort((a, b) => {
        const diff =
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        return isNewestFirst ? diff : -diff;
      });
  }, [applications, filterTab, searchQuery, isNewestFirst]);

  return (
    <div className="mx-auto min-w-0 max-w-[1440px] overflow-x-clip">
      <div className="flex min-w-0 flex-col gap-4 pb-8 sm:gap-5">
        <section
          className={cardClassName}
          data-tour="candidate-applications-tracker"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                Candidate / Applications
              </p>
              <h1 className="mt-1 text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">
                Application Pipeline &amp; Match Breakdown
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:flex-none">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search role or company..."
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-orange-500 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-white"
                />
              </div>
              <button
                type="button"
                onClick={() => setIsNewestFirst((v) => !v)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-200 dark:hover:bg-white/10"
              >
                <ArrowDownUp aria-hidden="true" className="size-4" />
                {isNewestFirst ? "Newest First" : "Oldest First"}
              </button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-200 pt-3 dark:border-white/10">
            {(["All", "Active", "Shortlisted", "Rejected"] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterTab(tab)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    filterTab === tab
                      ? "bg-[#F97316] text-[#090D16]"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#0B0C0E] dark:text-zinc-300 dark:hover:bg-white/10"
                  }`}
                >
                  {tab}
                </button>
              ),
            )}
          </div>
        </section>

        {isError && (
          <p
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
          >
            Could not load your applications.
          </p>
        )}

        <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-12 xl:gap-5">
          <section
            className="flex min-w-0 flex-col gap-4 xl:col-span-8"
            data-tour="candidate-applications-list"
          >
            {isLoading ? (
              <div className={`${cardClassName} flex items-center justify-center gap-2 py-10 text-sm text-slate-600 dark:text-zinc-400`}>
                <LoaderCircle className="size-5 animate-spin text-[#F97316]" />
                Loading applications...
              </div>
            ) : visibleApplications.length === 0 ? (
              <div
                className={`${cardClassName} flex flex-col items-center gap-4 py-10 text-center`}
              >
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  No applications in this view
                </h2>
                <p className="max-w-lg text-xs leading-relaxed text-slate-600 dark:text-slate-400 sm:text-sm">
                  Explore active verified jobs to submit your Proofline dossier.
                </p>
                <Link
                  className="inline-flex min-h-10 items-center justify-center rounded-lg bg-orange-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-orange-600"
                  href="/candidate/jobs"
                >
                  Explore Open Roles
                </Link>
              </div>
            ) : (
              visibleApplications.map((app: CandidateApplicationItem, index: number) => {
                const activeStage = getStageIndex(app.status);
                const latestAttempt = app.assessmentAttempts?.[0];
                const hasPublishedScore = Boolean(
                  latestAttempt?.isScorePublished &&
                    latestAttempt.totalScore !== null,
                );
                return (
                  <article key={app.id} className={cardClassName}>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="mb-1.5 flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-bold uppercase ${getStatusBadgeClass(
                              app.status,
                            )}`}
                          >
                            {app.status.replaceAll("_", " ")}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800 dark:bg-[#0B0C0E] dark:text-zinc-200">
                            {Math.round(app.matchScore)}% Match
                          </span>
                          {hasPublishedScore &&
                            latestAttempt &&
                            latestAttempt.totalScore !== null && (
                              <Link
                                className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-emerald-300 dark:hover:bg-[#1A3527]"
                                href="/candidate/assessments"
                              >
                                Assessment: {latestAttempt.totalScore}
                                {app.job.assessment?.maxPossibleScore
                                  ? ` / ${app.job.assessment.maxPossibleScore}`
                                  : " pts"}
                              </Link>
                            )}
                        </div>
                        <h2 className="truncate text-base font-bold text-slate-900 dark:text-white sm:text-lg">
                          {app.job.title}
                        </h2>
                        <p className="text-xs text-slate-600 dark:text-zinc-400">
                          {app.job.company.name} ·{" "}
                          {app.job.workArrangement || "Arrangement unspecified"}{" "}
                          · Applied{" "}
                          {new Date(app.createdAt).toLocaleDateString()}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap gap-2">
                        <button
                          type="button"
                          data-tour={index === 0 ? "app-breakdown-btn" : undefined}
                          onClick={() => setSelectedApplicationId(app.id)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3 py-1.5 text-xs font-bold text-[#090D16] hover:bg-[#E85D04]"
                        >
                          <BarChart3 className="size-3.5" />
                          Breakdown &amp; Percentiles
                        </button>
                        {app.cvSnapshotUrl && (
                          <>
                            <button
                              type="button"
                              data-tour={index === 0 ? "app-preview-btn" : undefined}
                              disabled={cvLoadingState !== null}
                              onClick={() =>
                                handleCardCvAction(app.id, "preview")
                              }
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-200 dark:hover:bg-white/10"
                            >
                              {cvLoadingState?.id === app.id &&
                              cvLoadingState.mode === "preview" ? (
                                <LoaderCircle className="size-3.5 animate-spin" />
                              ) : (
                                <FileText className="size-3.5" />
                              )}
                              Preview CV
                            </button>
                            <button
                              type="button"
                              data-tour={index === 0 ? "app-download-btn" : undefined}
                              disabled={cvLoadingState !== null}
                              onClick={() =>
                                handleCardCvAction(app.id, "download")
                              }
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-200 dark:hover:bg-white/10"
                            >
                              {cvLoadingState?.id === app.id &&
                              cvLoadingState.mode === "download" ? (
                                <LoaderCircle className="size-3.5 animate-spin" />
                              ) : (
                                <Download className="size-3.5" />
                              )}
                              Download CV
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <ol className="relative mt-5 flex min-w-0 items-start justify-between py-1">
                      <span
                        aria-hidden="true"
                        className="absolute left-[8.33%] right-[8.33%] top-4 h-0.5 bg-slate-200 dark:bg-white/10"
                      />
                      {stages.map(({ label, icon: StageIcon }, index) => {
                        const isComplete = index < activeStage;
                        const isActive = index === activeStage;
                        return (
                          <li
                            key={label}
                            className="z-10 flex min-w-0 flex-col items-center gap-1.5"
                          >
                            <span
                              className={`flex size-8 items-center justify-center rounded-full ${
                                app.status === "REJECTED" && isActive
                                  ? "bg-rose-500 text-white"
                                  : isComplete || isActive
                                    ? "bg-[#F97316] text-[#090D16]"
                                    : "bg-slate-100 text-slate-500 dark:bg-[#0B0C0E]"
                              }`}
                            >
                              {isComplete ? (
                                <Check className="size-4" />
                              ) : (
                                <StageIcon className="size-4" />
                              )}
                            </span>
                            <span className="text-center text-xs font-medium text-slate-600 dark:text-zinc-400">
                              {label}
                            </span>
                          </li>
                        );
                      })}
                    </ol>

                    {app.status === "ASSESSMENT_PENDING" &&
                      app.job.assessment && (
                        <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                          <span className="flex items-center gap-2 font-semibold">
                            <Smartphone className="size-4 shrink-0" />
                            Mobile Assessment Required: {app.job.assessment.title}
                          </span>
                          <Link
                            href="/candidate/assessments"
                            className="font-bold underline"
                          >
                            Open Station
                          </Link>
                        </div>
                      )}
                  </article>
                );
              })
            )}
          </section>

          <aside className="flex min-w-0 flex-col gap-4 xl:col-span-4">
            <section className={`${cardClassName} space-y-3`}>
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-5 text-emerald-500" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Privacy &amp; Deterministic Fairness
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                Each application computes a deterministic weighted score from
                your verified SkillGraph evidence and locks an immutable CV
                snapshot. Peer identities are never exposed.
              </p>
              <div className="flex items-center gap-2 rounded-lg bg-[#F8FAFC] p-3 text-xs text-slate-700 dark:bg-[#0B0C0E] dark:text-zinc-300">
                <Bolt className="size-4 shrink-0 text-[#F97316]" />
                <span>
                  {applications.length} total{" "}
                  {applications.length === 1 ? "application" : "applications"}{" "}
                  tracked.
                </span>
              </div>
            </section>
          </aside>
        </div>
      </div>

      {selectedApplicationId && (
        <ApplicationDetailModal
          applicationId={selectedApplicationId}
          onClose={() => setSelectedApplicationId(null)}
        />
      )}
    </div>
  );
}
