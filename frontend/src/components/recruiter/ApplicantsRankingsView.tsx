"use client";

import {
  ArrowDownToLine,
  ArrowRight,
  ClipboardList,
  Download,
  GitCompare,
  LoaderCircle,
  Lock,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useMemo, useState } from "react";
import {
  useCompareJobCandidates,
  useDownloadJobApplicantCvsZip,
  useJobApplicants,
  useRecruiterJobById,
  useRecruiterJobs,
  useUpdateApplicationStatus,
} from "@/hooks";
import { getApiErrorMessage } from "@/hooks/hookUtils";
import { useAuth } from "@/providers/authProvider";
import { UserAvatar } from "@/components/common/UserAvatar";
import { downloadCsv } from "@/lib/csv";
import type {
  ApplicationStatus,
  RecruiterPipelineStatus,
  SkillBreakdownItem,
} from "@/types";
import CandidateComparisonModal from "./CandidateComparisonModal";
import { CandidateIntegrityBadge } from "./CandidateIntegrityComponents";
import JobAssessmentManagerModal, {
  type JobAssessmentManagerJob,
} from "./JobAssessmentManagerModal";

export interface ApplicantsRankingsViewProps {
  jobId?: string;
}

interface SelectedCompareCandidate {
  candidateId: string;
  name: string;
}

const panelClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#121417] sm:p-5";
const selectClass =
  "min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#F97316] dark:border-white/15 dark:bg-[#0B0C0E] dark:text-white";

function formatWeightedScore(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function orderBreakdownForDisplay(
  breakdown: SkillBreakdownItem[],
  activeSortBy: string,
): SkillBreakdownItem[] {
  if (activeSortBy === "overall") {
    return breakdown.slice(0, 3);
  }
  const activeItem = breakdown.find((s) => s.skillId === activeSortBy);
  if (!activeItem) {
    return breakdown.slice(0, 3);
  }
  const rest = breakdown.filter((s) => s.skillId !== activeSortBy).slice(0, 2);
  return [activeItem, ...rest];
}

function ApplicantsRankingsInner({ jobId }: ApplicantsRankingsViewProps) {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const queryJobId = searchParams.get("jobId");

  const { data: jobsRes, isLoading: isJobsLoading } = useRecruiterJobs(
    { limit: 50 },
    Boolean(user) && !jobId,
  );

  const jobs = useMemo(() => jobsRes?.data ?? [], [jobsRes?.data]);
  const defaultJobId = useMemo(() => {
    if (jobId) return jobId;
    if (queryJobId && jobs.some((j) => j.id === queryJobId)) return queryJobId;
    return (
      jobs.find((j) => j.status === "ACTIVE")?.id ?? jobs[0]?.id ?? ""
    );
  }, [jobId, queryJobId, jobs]);

  const [selectedJobId, setSelectedJobId] = useState<string>("");
  const activeJobId = jobId ?? (selectedJobId || defaultJobId);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | "">("");

  const [sortSelection, setSortSelection] = useState<{
    jobId: string;
    sortBy: string;
  }>({ jobId: "", sortBy: "overall" });
  const activeSortBy =
    sortSelection.jobId === activeJobId ? sortSelection.sortBy : "overall";

  const [compareSelection, setCompareSelection] = useState<{
    jobId: string;
    candidates: SelectedCompareCandidate[];
  }>({ jobId: "", candidates: [] });

  const selectedCandidates = useMemo(
    () =>
      compareSelection.jobId === activeJobId
        ? compareSelection.candidates
        : [],
    [compareSelection, activeJobId],
  );

  const [compareModalState, setCompareModalState] = useState<{
    isOpen: boolean;
    jobId: string;
  }>({ isOpen: false, jobId: "" });
  const isCompareModalOpen =
    compareModalState.isOpen && compareModalState.jobId === activeJobId;

  const [isAssessmentModalOpen, setIsAssessmentModalOpen] = useState(false);

  const { data: recruiterJobRes } = useRecruiterJobById(
    activeJobId || null,
    Boolean(user && activeJobId),
  );

  const {
    data: applicantsRes,
    isLoading: isApplicantsLoading,
    isError,
  } = useJobApplicants(
    activeJobId || null,
    {
      searchTerm: searchTerm.trim() || undefined,
      status: statusFilter || undefined,
      sortBy: activeSortBy,
      limit: 50,
    },
    Boolean(user && activeJobId),
  );

  const { mutate: updateStatus, isPending: isUpdatingStatus } =
    useUpdateApplicationStatus();

  const { mutate: downloadAllCvs, isPending: isDownloadingCvs } =
    useDownloadJobApplicantCvsZip();

  const {
    mutate: runCompareCandidates,
    reset: resetComparison,
    data: comparisonRes,
    isPending: isComparing,
    error: compareError,
  } = useCompareJobCandidates();

  const jobInfo = applicantsRes?.data?.job;
  const activeJobRecord =
    recruiterJobRes?.data ?? jobs.find((j) => j.id === activeJobId) ?? null;

  const managerJob = useMemo<JobAssessmentManagerJob | null>(() => {
    if (activeJobRecord) {
      return {
        id: activeJobRecord.id,
        title: activeJobRecord.title,
        status: activeJobRecord.status,
        assessmentId: activeJobRecord.assessmentId,
        assessment: activeJobRecord.assessment,
        assessmentAttemptCount: activeJobRecord.assessmentAttemptCount,
        skills: activeJobRecord.requirements.map((r) => r.skill.name),
      };
    }
    if (jobInfo) {
      return {
        id: jobInfo.id,
        title: jobInfo.title,
        status: jobInfo.status,
        assessmentId: null,
        assessment: null,
        assessmentAttemptCount: 0,
        skills: jobInfo.requirements.map((r) => r.skill.name),
      };
    }
    return null;
  }, [activeJobRecord, jobInfo]);

  const applicants = useMemo(
    () => applicantsRes?.data?.applicants ?? [],
    [applicantsRes?.data?.applicants],
  );

  const activePoolSkillContext = useMemo(() => {
    if (activeSortBy === "overall" || applicants.length === 0) return null;
    const item = applicants[0]?.perSkillBreakdown.find(
      (s) => s.skillId === activeSortBy,
    );
    if (
      !item ||
      typeof item.poolMax !== "number" ||
      typeof item.verifiedPoolCount !== "number"
    ) {
      return null;
    }
    return {
      skillName: item.skillName,
      poolMax: item.poolMax,
      verifiedPoolCount: item.verifiedPoolCount,
    };
  }, [activeSortBy, applicants]);

  const toggleCandidateSelection = useCallback(
    (candidate: SelectedCompareCandidate) => {
      if (!activeJobId) return;
      setCompareSelection((prev) => {
        const current = prev.jobId === activeJobId ? prev.candidates : [];
        const exists = current.some(
          (item) => item.candidateId === candidate.candidateId,
        );
        if (exists) {
          return {
            jobId: activeJobId,
            candidates: current.filter(
              (item) => item.candidateId !== candidate.candidateId,
            ),
          };
        }
        if (current.length >= 2) {
          return prev;
        }
        return {
          jobId: activeJobId,
          candidates: [...current, candidate],
        };
      });
    },
    [activeJobId],
  );

  const clearSelectedCandidates = useCallback(() => {
    setCompareSelection({ jobId: activeJobId, candidates: [] });
  }, [activeJobId]);

  const triggerComparison = useCallback(() => {
    if (!activeJobId || selectedCandidates.length !== 2) return;
    resetComparison();
    setCompareModalState({ isOpen: true, jobId: activeJobId });
    runCompareCandidates({
      jobId: activeJobId,
      payload: {
        candidateAId: selectedCandidates[0].candidateId,
        candidateBId: selectedCandidates[1].candidateId,
      },
    });
  }, [activeJobId, selectedCandidates, resetComparison, runCompareCandidates]);

  const closeCompareModal = useCallback(() => {
    setCompareModalState({ isOpen: false, jobId: "" });
  }, []);

  const exportCsv = () => {
    downloadCsv(`applicants-${activeJobId || "export"}.csv`, [
      [
        "Rank",
        "Candidate",
        "Email",
        "Live Weighted Score",
        "Status",
        "Integrity Flags",
        "Confirmed Violations",
        "Application ID",
      ],
      ...applicants.map((a) => [
        String(a.rank),
        a.candidate.name,
        a.candidate.user.email,
        `${formatWeightedScore(a.liveWeightedScore ?? a.matchScore)}%`,
        a.status,
        String(a.integritySummary?.totalFlags ?? 0),
        String(a.integritySummary?.confirmedViolations ?? 0),
        a.id,
      ]),
    ]);
  };

  const handleDownloadAllCvs = () => {
    if (!activeJobId || applicants.length === 0 || isDownloadingCvs) return;
    const jobSlug =
      (jobInfo?.title ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60) || "job";
    const fallbackFileName = statusFilter
      ? `${jobSlug}-${statusFilter.toLowerCase()}-applicant-cvs.zip`
      : `${jobSlug}-applicant-cvs.zip`;

    downloadAllCvs({
      jobId: activeJobId,
      status: statusFilter || undefined,
      fallbackFileName,
    });
  };

  const compareErrorMessage = compareError
    ? getApiErrorMessage(compareError, "Could not compare the selected candidates.")
    : null;

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip">
      <header
        className="flex flex-col gap-4 border-b border-slate-200 pb-4 dark:border-white/[0.08] lg:flex-row lg:items-end lg:justify-between"
        data-tour="recruiter-applicants-rankings"
      >
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400">
            RECRUITER / APPLICANTS &amp; RANKINGS
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#090D16] dark:text-white">
            {jobInfo?.title
              ? `Ranked Applicants — ${jobInfo.title}`
              : "Ranked Applicants"}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
            Live pool-relative weighted rankings computed from verified
            candidate evidence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!jobId && (
            <select
              aria-label="Select job opening"
              className={selectClass}
              value={activeJobId}
              onChange={(e) => {
                setSelectedJobId(e.target.value);
                setCompareModalState({ isOpen: false, jobId: "" });
                setIsAssessmentModalOpen(false);
              }}
            >
              {jobs.length === 0 ? (
                <option value="">No jobs available</option>
              ) : (
                jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} ({j._count.applications})
                  </option>
                ))
              )}
            </select>
          )}

          {activeJobId && (
            <>
              {managerJob?.assessmentId && (
                <span className="inline-flex min-h-9 max-w-[220px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-300">
                  {(managerJob.assessmentAttemptCount ?? 0) > 0 ? (
                    <Lock aria-hidden="true" className="size-3.5 shrink-0" />
                  ) : (
                    <ClipboardList
                      aria-hidden="true"
                      className="size-3.5 shrink-0"
                    />
                  )}
                  <span className="truncate">
                    {managerJob.assessment?.title ?? "Assessment Linked"}
                  </span>
                </span>
              )}
              <button
                type="button"
                disabled={!managerJob}
                onClick={() => setIsAssessmentModalOpen(true)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:bg-[#171A1F] dark:text-white dark:hover:bg-[#1F242D]"
              >
                <ClipboardList
                  aria-hidden="true"
                  className="size-3.5 text-[#F97316]"
                />
                {managerJob?.assessmentId
                  ? "Manage Assessment"
                  : "Attach Assessment"}
              </button>
            </>
          )}

          <button
            type="button"
            disabled={
              !activeJobId || applicants.length === 0 || isDownloadingCvs
            }
            onClick={handleDownloadAllCvs}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3 py-1.5 text-xs font-bold text-[#18181B] transition-colors hover:bg-[#E85D04] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isDownloadingCvs ? (
              <>
                <LoaderCircle
                  aria-hidden="true"
                  className="size-3.5 animate-spin"
                />
                Preparing ZIP...
              </>
            ) : (
              <>
                <Download aria-hidden="true" className="size-3.5" />
                Download All CVs (ZIP)
              </>
            )}
          </button>

          <button
            type="button"
            disabled={applicants.length === 0}
            onClick={exportCsv}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-[#171A1F] dark:text-white dark:hover:bg-[#1F242D]"
          >
            <ArrowDownToLine className="size-3.5" />
            Export CSV
          </button>
        </div>
      </header>

      <section
        className={`${panelClass} space-y-3`}
        data-tour="recruiter-applicants-controls"
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search applicants by name, headline, or email..."
              className="min-h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-[#F97316] dark:border-white/15 dark:bg-[#0B0C0E] dark:text-white"
            />
          </div>
          <select
            aria-label="Filter by status"
            className={selectClass}
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as ApplicationStatus | "")
            }
          >
            <option value="">All Statuses</option>
            <option value="APPLIED">APPLIED</option>
            <option value="ASSESSMENT_PENDING">ASSESSMENT_PENDING</option>
            <option value="UNDER_REVIEW">UNDER_REVIEW</option>
            <option value="SHORTLISTED">SHORTLISTED</option>
            <option value="INTERVIEW">INTERVIEW</option>
            <option value="REJECTED">REJECTED</option>
          </select>
        </div>

        {jobInfo?.requirements && jobInfo.requirements.length > 0 && (
          <div className="border-t border-slate-200 pt-3 dark:border-white/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                <SlidersHorizontal aria-hidden="true" className="size-3.5" />
                Ranking Dimension
              </span>
              {activePoolSkillContext && (
                <span className="font-mono text-[11px] text-slate-600 dark:text-zinc-400">
                  {activePoolSkillContext.skillName}: Pool max{" "}
                  {Math.round(activePoolSkillContext.poolMax)} ·{" "}
                  {activePoolSkillContext.verifiedPoolCount} verified in pool
                </span>
              )}
            </div>

            <div
              role="group"
              aria-label="Sort applicants by ranking dimension"
              className="mt-2 flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                aria-pressed={activeSortBy === "overall"}
                onClick={() =>
                  setSortSelection({ jobId: activeJobId, sortBy: "overall" })
                }
                className={`inline-flex min-h-8 items-center rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  activeSortBy === "overall"
                    ? "border-[#F97316] bg-[#FFF1E8] text-[#B94F0B] dark:border-[#F97316] dark:bg-[#F97316]/15 dark:text-[#FDBA74]"
                    : "border-slate-200 bg-[#F8FAFC] text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-300 dark:hover:border-white/20 dark:hover:bg-[#171A1F]"
                }`}
              >
                Overall Weighted
              </button>

              {jobInfo.requirements.map((req) => {
                const isActive = activeSortBy === req.skillId;
                return (
                  <button
                    key={req.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() =>
                      setSortSelection({
                        jobId: activeJobId,
                        sortBy: req.skillId,
                      })
                    }
                    className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      isActive
                        ? "border-[#F97316] bg-[#FFF1E8] font-semibold text-[#B94F0B] dark:border-[#F97316] dark:bg-[#F97316]/15 dark:text-[#FDBA74]"
                        : "border-slate-200 bg-[#F8FAFC] text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-300 dark:hover:border-white/20 dark:hover:bg-[#171A1F]"
                    }`}
                  >
                    <span>{req.skill.name}</span>
                    <span className="font-mono text-[11px] opacity-75">
                      {req.weight}%
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {selectedCandidates.length === 1 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-xs text-slate-700 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-300"
        >
          <div className="flex items-center gap-2">
            <GitCompare
              aria-hidden="true"
              className="size-4 shrink-0 text-[#F97316]"
            />
            <span>
              <strong className="text-[#090D16] dark:text-white">
                1 candidate selected ({selectedCandidates[0].name})
              </strong>{" "}
              — select 1 more to compare head-to-head
            </span>
          </div>
          <button
            type="button"
            onClick={clearSelectedCandidates}
            className="inline-flex min-h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-zinc-300 dark:hover:bg-[#1c1e24]"
          >
            <X aria-hidden="true" className="size-3" />
            Clear
          </button>
        </div>
      )}

      {selectedCandidates.length === 2 && (
        <div
          role="region"
          aria-label="Head-to-head comparison action bar"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F97316]/50 bg-[#FFF1E8] px-4 py-3 dark:border-[#F97316]/40 dark:bg-[#F97316]/10"
        >
          <div className="flex min-w-0 items-center gap-2 text-xs text-[#090D16] dark:text-white">
            <GitCompare
              aria-hidden="true"
              className="size-4 shrink-0 text-[#D4621A] dark:text-[#F97316]"
            />
            <span className="font-semibold">
              Head-to-Head Ready:{" "}
              <span className="font-bold">{selectedCandidates[0].name}</span> vs{" "}
              <span className="font-bold">{selectedCandidates[1].name}</span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={clearSelectedCandidates}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-white dark:hover:bg-[#1c1e24]"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={isComparing}
              onClick={triggerComparison}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-1.5 text-xs font-bold text-[#18181B] hover:bg-[#E85D04] disabled:opacity-60"
            >
              <GitCompare aria-hidden="true" className="size-3.5" />
              Compare Selected (2)
            </button>
          </div>
        </div>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
        >
          Could not load applicants for this job opening.
        </div>
      )}

      {isJobsLoading || isApplicantsLoading ? (
        <div
          className={`${panelClass} flex items-center justify-center gap-2 py-12 text-sm text-slate-600 dark:text-zinc-400`}
        >
          <LoaderCircle className="size-5 animate-spin text-[#F97316]" />
          Loading ranked applicants...
        </div>
      ) : !activeJobId ? (
        <div className={`${panelClass} py-12 text-center`}>
          <Users className="mx-auto size-6 text-slate-500" />
          <p className="mt-2 text-sm font-semibold">No company jobs yet</p>
          <Link
            href="/recruiter/jobs/new"
            className="mt-3 inline-flex rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B]"
          >
            Create First Job
          </Link>
        </div>
      ) : applicants.length === 0 ? (
        <div className={`${panelClass} py-12 text-center`}>
          <Users className="mx-auto size-6 text-slate-500" />
          <p className="mt-2 text-sm font-semibold">
            No applicants match your filters
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
            Candidates applying to this role will be ranked here automatically.
          </p>
        </div>
      ) : (
        <div className={`${panelClass} p-0 sm:p-0`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-600 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-400">
                  <th className="w-12 px-3 py-3 text-center">Compare</th>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Candidate</th>
                  <th className="px-4 py-3">Live Weighted</th>
                  <th className="px-4 py-3">Skill &amp; Pool Context</th>
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3 text-right">Dossier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                {applicants.map((applicant, index) => {
                  const isSelected = selectedCandidates.some(
                    (c) => c.candidateId === applicant.candidateId,
                  );
                  const isSelectionDisabled =
                    !isSelected && selectedCandidates.length >= 2;
                  const liveScore =
                    applicant.liveWeightedScore ?? applicant.matchScore;
                  const activeSkillItem =
                    activeSortBy !== "overall"
                      ? applicant.perSkillBreakdown.find(
                          (s) => s.skillId === activeSortBy,
                        )
                      : undefined;
                  const displayedSkills = orderBreakdownForDisplay(
                    applicant.perSkillBreakdown,
                    activeSortBy,
                  );

                  return (
                    <tr
                      key={applicant.id}
                      className={
                        isSelected
                          ? "bg-[#FFF1E8]/45 dark:bg-[#F97316]/[0.06]"
                          : "hover:bg-slate-50 dark:hover:bg-white/[0.03]"
                      }
                    >
                      <td className="px-3 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={isSelectionDisabled}
                          aria-label={`Select ${applicant.candidate.name} for head-to-head comparison`}
                          onChange={() =>
                            toggleCandidateSelection({
                              candidateId: applicant.candidateId,
                              name: applicant.candidate.name,
                            })
                          }
                          className="size-4 cursor-pointer rounded border-slate-300 accent-[#F97316] disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/20"
                        />
                      </td>
                      <td className="px-4 py-3.5 font-mono font-bold text-[#F97316]">
                        #{applicant.rank}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <UserAvatar
                            name={applicant.candidate.name}
                            imageUrl={applicant.candidate.user.imageUrl}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {applicant.candidate.name}
                              </p>
                              <CandidateIntegrityBadge
                                context="platform"
                                summary={applicant.integritySummary}
                              />
                            </div>
                            <p className="truncate text-slate-600 dark:text-zinc-400">
                              {applicant.candidate.user.email}
                            </p>
                            {applicant.candidate.headline && (
                              <p className="mt-0.5 max-w-xs truncate text-slate-500 dark:text-zinc-400">
                                {applicant.candidate.headline}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-mono text-sm font-bold text-[#090D16] dark:text-white">
                          {formatWeightedScore(liveScore)}%
                        </p>
                        {activeSkillItem && (
                          <p className="mt-0.5 font-mono text-[11px] text-slate-600 dark:text-zinc-400">
                            {activeSkillItem.skillName}:{" "}
                            {activeSkillItem.status === "UNVERIFIED"
                              ? "Unverified (0)"
                              : Math.round(
                                  activeSkillItem.rawScore ??
                                    activeSkillItem.candidateScore,
                                )}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          {displayedSkills.map((s) => {
                            const scoreValue = Math.round(
                              s.rawScore ?? s.candidateScore,
                            );
                            const isSortedSkill = s.skillId === activeSortBy;
                            const hasPoolStats =
                              typeof s.poolMax === "number" &&
                              typeof s.verifiedPoolCount === "number";
                            const tooltip = hasPoolStats
                              ? `${s.skillName}: ${scoreValue} · Pool max ${Math.round(s.poolMax!)} · ${s.verifiedPoolCount} verified in pool · +${(s.weightedContribution ?? s.contribution).toFixed(1)} weighted pts`
                              : `${s.skillName}: ${scoreValue}`;

                            const chipStyle = isSortedSkill
                              ? "border-[#F97316] bg-[#FFF1E8] text-[#B94F0B] dark:border-[#F97316]/60 dark:bg-[#F97316]/15 dark:text-[#FDBA74]"
                              : s.status === "UNVERIFIED"
                                ? "border-slate-200 bg-slate-50 text-slate-500 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-400"
                                : "border-slate-200 bg-slate-50 text-slate-800 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-200";

                            return (
                              <span
                                key={s.skillId}
                                title={tooltip}
                                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono ${chipStyle}`}
                              >
                                <span>
                                  {s.skillName}: {scoreValue}
                                </span>
                                {hasPoolStats && (
                                  <span className="text-[10px] opacity-75">
                                    · {s.verifiedPoolCount}v / max{" "}
                                    {Math.round(s.poolMax!)}
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <select
                          aria-label={`Stage for ${applicant.candidate.name}`}
                          data-tour={
                            index === 0
                              ? "recruiter-applicant-stage-select"
                              : undefined
                          }
                          disabled={isUpdatingStatus}
                          value={applicant.status}
                          onChange={(e) => {
                            const next = e.target
                              .value as RecruiterPipelineStatus;
                            if (
                              [
                                "UNDER_REVIEW",
                                "SHORTLISTED",
                                "INTERVIEW",
                                "REJECTED",
                              ].includes(next)
                            ) {
                              updateStatus({
                                applicationId: applicant.id,
                                status: next,
                              });
                            }
                          }}
                          className={selectClass}
                        >
                          <option value="APPLIED" disabled>
                            APPLIED
                          </option>
                          <option value="ASSESSMENT_PENDING" disabled>
                            ASSESSMENT_PENDING
                          </option>
                          <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                          <option value="SHORTLISTED">SHORTLISTED</option>
                          <option value="INTERVIEW">INTERVIEW</option>
                          <option value="REJECTED">REJECTED</option>
                        </select>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Link
                          href={`/recruiter/jobs/${activeJobId}/candidates/${applicant.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#F97316] px-3 py-1.5 font-bold text-[#18181B] hover:bg-[#EA580C]"
                        >
                          Inspect
                          <ArrowRight className="size-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <CandidateComparisonModal
        isOpen={isCompareModalOpen}
        onClose={closeCompareModal}
        onRetry={triggerComparison}
        isLoading={isComparing}
        errorMessage={compareErrorMessage}
        data={comparisonRes?.data ?? null}
        candidateALabel={selectedCandidates[0]?.name}
        candidateBLabel={selectedCandidates[1]?.name}
      />

      <JobAssessmentManagerModal
        isOpen={isAssessmentModalOpen}
        onClose={() => setIsAssessmentModalOpen(false)}
        job={managerJob}
      />
    </div>
  );
}

export default function ApplicantsRankingsView(
  props: ApplicantsRankingsViewProps,
) {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-12 text-sm text-slate-500">
          Loading applicants...
        </div>
      }
    >
      <ApplicantsRankingsInner {...props} />
    </Suspense>
  );
}
