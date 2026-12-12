"use client";

import {
  ArrowDownToLine,
  ArrowRight,
  GitCompare,
  LoaderCircle,
  Search,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import {
  useJobApplicants,
  useRecruiterJobs,
  useUpdateApplicationStatus,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import type { ApplicationStatus, RecruiterPipelineStatus } from "@/types";
import { CandidateIntegrityBadge } from "./CandidateIntegrityComponents";

export interface ApplicantsRankingsViewProps {
  jobId?: string;
}

const panelClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#121417] sm:p-5";
const selectClass =
  "min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#F97316] dark:border-white/15 dark:bg-[#0B0C0E] dark:text-white";

function downloadCsv(filename: string, rows: string[][]) {
  const contents = rows
    .map((row) =>
      row.map((value) => `"${value.replaceAll('"', '""')}"`).join(","),
    )
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", contents], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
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

  const {
    data: applicantsRes,
    isLoading: isApplicantsLoading,
    isError,
  } = useJobApplicants(
    activeJobId || null,
    {
      searchTerm: searchTerm.trim() || undefined,
      status: statusFilter || undefined,
      limit: 50,
    },
    Boolean(user && activeJobId),
  );

  const { mutate: updateStatus, isPending: isUpdatingStatus } =
    useUpdateApplicationStatus();

  const jobInfo = applicantsRes?.data?.job;
  const applicants = useMemo(
    () => applicantsRes?.data?.applicants ?? [],
    [applicantsRes?.data?.applicants],
  );

  const exportCsv = () => {
    downloadCsv(`applicants-${activeJobId || "export"}.csv`, [
      [
        "Rank",
        "Candidate",
        "Email",
        "Match Score",
        "Status",
        "Integrity Flags",
        "Confirmed Violations",
        "Application ID",
      ],
      ...applicants.map((a) => [
        String(a.rank),
        a.candidate.name,
        a.candidate.user.email,
        `${Math.round(a.matchScore)}%`,
        a.status,
        String(a.integritySummary?.totalFlags ?? 0),
        String(a.integritySummary?.confirmedViolations ?? 0),
        a.id,
      ]),
    ]);
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-4 dark:border-white/[0.08] lg:flex-row lg:items-end lg:justify-between">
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
            Deterministic weighted ranking computed from verified candidate
            evidence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!jobId && (
            <select
              aria-label="Select job opening"
              className={selectClass}
              value={activeJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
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
            <Link
              href={`/recruiter/jobs/${activeJobId}/candidates/compare`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 dark:border-white/15 dark:bg-[#171A1F] dark:text-white"
            >
              <GitCompare className="size-3.5" />
              Compare Candidates
            </Link>
          )}

          <button
            type="button"
            disabled={applicants.length === 0}
            onClick={exportCsv}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-[#171A1F] dark:text-white"
          >
            <ArrowDownToLine className="size-3.5" />
            Export CSV
          </button>
        </div>
      </header>

      <section className={`${panelClass} flex flex-wrap items-center gap-3`}>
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
      </section>

      {isError && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
        >
          Could not load applicants for this job opening.
        </div>
      )}

      {isJobsLoading || isApplicantsLoading ? (
        <div className={`${panelClass} flex items-center justify-center gap-2 py-12 text-sm text-slate-600 dark:text-zinc-400`}>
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
            <table className="w-full min-w-[920px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-600 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-400">
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Candidate</th>
                  <th className="px-4 py-3">Match Score</th>
                  <th className="px-4 py-3">Top Skill Contributions</th>
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3 text-right">Dossier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                {applicants.map((applicant) => (
                  <tr
                    key={applicant.id}
                    className="hover:bg-slate-50 dark:hover:bg-white/[0.03]"
                  >
                    <td className="px-4 py-3.5 font-mono font-bold text-[#F97316]">
                      #{applicant.rank}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {applicant.candidate.name}
                        </p>
                        <CandidateIntegrityBadge
                          context="platform"
                          summary={applicant.integritySummary}
                        />
                      </div>
                      <p className="text-slate-600 dark:text-zinc-400">
                        {applicant.candidate.user.email}
                      </p>
                      {applicant.candidate.headline && (
                        <p className="mt-0.5 truncate max-w-xs text-slate-500">
                          {applicant.candidate.headline}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-sm font-bold">
                      {Math.round(applicant.matchScore)}%
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        {applicant.perSkillBreakdown.slice(0, 3).map((s) => (
                          <span
                            key={s.skillId}
                            className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono dark:border-white/10 dark:bg-[#0B0C0E]"
                          >
                            {s.skillName}: {Math.round(s.candidateScore)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        aria-label={`Stage for ${applicant.candidate.name}`}
                        disabled={isUpdatingStatus}
                        value={applicant.status}
                        onChange={(e) => {
                          const next = e.target.value as RecruiterPipelineStatus;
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
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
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
