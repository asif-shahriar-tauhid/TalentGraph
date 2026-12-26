"use client";

import {
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Info,
  LoaderCircle,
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
import { UserAvatar } from "@/components/common/UserAvatar";
import type { RecruiterApplicantItem, RecruiterPipelineStatus } from "@/types";

export interface HiringPipelineViewProps {
  jobId?: string;
}

const panelClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#121417] sm:p-5";

function HiringPipelineInner({ jobId }: HiringPipelineViewProps) {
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
    return jobs.find((j) => j.status === "ACTIVE")?.id ?? jobs[0]?.id ?? "";
  }, [jobId, queryJobId, jobs]);

  const [selectedJobId, setSelectedJobId] = useState("");
  const activeJobId = jobId ?? (selectedJobId || defaultJobId);

  const { data: applicantsRes, isLoading: isApplicantsLoading } =
    useJobApplicants(
      activeJobId || null,
      { limit: 100 },
      Boolean(user && activeJobId),
    );
  const { mutate: updateStatus, isPending: isUpdating } =
    useUpdateApplicationStatus();

  const jobInfo = applicantsRes?.data?.job;
  const applicants = useMemo(
    () => applicantsRes?.data?.applicants ?? [],
    [applicantsRes?.data?.applicants],
  );

  const columns: Array<{
    key: string;
    title: string;
    items: RecruiterApplicantItem[];
    nextStage?: RecruiterPipelineStatus;
    nextLabel?: string;
  }> = [
    {
      key: "review",
      title: "Applied & Under Review",
      items: applicants.filter(
        (a) =>
          a.status === "APPLIED" ||
          a.status === "ASSESSMENT_PENDING" ||
          a.status === "UNDER_REVIEW",
      ),
      nextStage: "SHORTLISTED",
      nextLabel: "Shortlist",
    },
    {
      key: "shortlisted",
      title: "Shortlisted",
      items: applicants.filter((a) => a.status === "SHORTLISTED"),
      nextStage: "INTERVIEW",
      nextLabel: "Move to Interview",
    },
    {
      key: "interview",
      title: "Technical Interview",
      items: applicants.filter((a) => a.status === "INTERVIEW"),
    },
    {
      key: "rejected",
      title: "Rejected",
      items: applicants.filter((a) => a.status === "REJECTED"),
    },
  ];

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip">
      <header
        className="flex flex-col gap-4 border-b border-slate-200 pb-4 dark:border-white/[0.08] lg:flex-row lg:items-end lg:justify-between"
        data-tour="recruiter-pipeline-board"
      >
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400">
            RECRUITER / HIRING PIPELINE
          </p>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold text-[#090D16] dark:text-white">
            <GitBranch className="size-5 text-[#F97316]" />
            {jobInfo?.title ? `Pipeline — ${jobInfo.title}` : "Hiring Pipeline"}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
            Human-owned stage progression backed by verified SkillGraph scores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!jobId && (
            <select
              aria-label="Select job opening"
              value={activeJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-white"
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
              href={`/recruiter/jobs/${activeJobId}/applicants`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 dark:border-white/15 dark:bg-[#171A1F] dark:text-white dark:hover:bg-[#1F242D]"
            >
              Ranked List View
            </Link>
          )}
        </div>
      </header>

      <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-white/10 dark:bg-[#121417] dark:text-zinc-400">
        <Info className="mt-0.5 size-4 shrink-0 text-[#F97316]" />
        <span>
          Panelist assignment and formal offer dispatch workflows are not yet
          backed by server endpoints. Stage transitions here update live
          candidate application status.
        </span>
      </div>

      <div data-tour="recruiter-pipeline-stage-board" className="min-w-0">
      {isJobsLoading || isApplicantsLoading ? (
        <div className={`${panelClass} flex items-center justify-center gap-2 py-12 text-sm text-slate-600 dark:text-zinc-400`}>
          <LoaderCircle className="size-5 animate-spin text-[#F97316]" />
          Loading pipeline stages...
        </div>
      ) : !activeJobId ? (
        <div className={`${panelClass} py-12 text-center`}>
          <Users className="mx-auto size-6 text-slate-500" />
          <p className="mt-2 text-sm font-semibold">No jobs created yet</p>
        </div>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {columns.map((col) => (
            <section key={col.key} className={`${panelClass} flex flex-col gap-3`}>
              <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 dark:border-white/10">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {col.title}
                </h2>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold dark:bg-[#0B0C0E]">
                  {col.items.length}
                </span>
              </div>

              {col.items.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-zinc-400">
                  No candidates in this stage.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {col.items.map((candidate) => (
                    <article
                      key={candidate.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#0B0C0E]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <UserAvatar
                            name={candidate.candidate.name}
                            imageUrl={candidate.candidate.user.imageUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                              {candidate.candidate.name}
                            </p>
                            <p className="truncate text-xs text-slate-600 dark:text-zinc-400">
                              {candidate.candidate.user.email}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-bold text-[#F97316]">
                          {Math.round(candidate.matchScore)}%
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 dark:border-white/10">
                        <Link
                          href={`/recruiter/jobs/${activeJobId}/candidates/${candidate.id}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-[#F97316] dark:text-zinc-300"
                        >
                          Dossier
                          <ArrowRight className="size-3" />
                        </Link>
                        <div className="flex gap-1.5">
                          {col.nextStage && col.nextLabel && (
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() =>
                                updateStatus({
                                  applicationId: candidate.id,
                                  status: col.nextStage!,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded bg-[#F97316] px-2 py-1 text-[11px] font-bold text-[#18181B] hover:bg-[#EA580C] disabled:opacity-50"
                            >
                              <CheckCircle2 className="size-3" />
                              {col.nextLabel}
                            </button>
                          )}
                          {col.key !== "rejected" && (
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() =>
                                updateStatus({
                                  applicationId: candidate.id,
                                  status: "REJECTED",
                                })
                              }
                              className="rounded border border-red-300 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-500/30 dark:text-red-300 dark:hover:bg-red-500/15"
                            >
                              Reject
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}
      </div>
    </div>
  );
}

export default function HiringPipelineView(props: HiringPipelineViewProps) {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-12 text-sm text-slate-500">
          Loading hiring pipeline...
        </div>
      }
    >
      <HiringPipelineInner {...props} />
    </Suspense>
  );
}
