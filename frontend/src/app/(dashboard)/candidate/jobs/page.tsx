"use client";

import {
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  Building2,
  Calendar,
  CheckCircle2,
  MapPin,
  Search,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useCandidateApplications, usePublicJobs } from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import type {
  CandidateApplicationItem,
  ExperienceLevel,
  JobType,
  PublicJobSortBy,
  PublicJobTimeRange,
  WorkArrangement,
} from "@/types";

const cardClass =
  "min-w-0 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm transition-colors hover:border-[#F97316]/50 dark:border-white/10 dark:bg-[#121417] sm:p-5";
const fieldClass =
  "h-10 min-w-0 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-950 outline-none placeholder:text-zinc-500 focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-white dark:placeholder:text-zinc-500";

export default function CandidateJobsPage() {
  const { user } = useAuth();
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  const [workArrangement, setWorkArrangement] = useState<WorkArrangement | "">(
    "",
  );
  const [jobType, setJobType] = useState<JobType | "">("");
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel | "">(
    "",
  );
  const [sortBy, setSortBy] = useState<PublicJobSortBy | "">("");
  const [timeRange, setTimeRange] = useState<PublicJobTimeRange | "">("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(
      () => setDebouncedSearchTerm(searchTerm),
      searchTerm === "" ? 0 : 250,
    );
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const { data, isLoading, isFetching, isError, refetch } = usePublicJobs({
    searchTerm: debouncedSearchTerm.trim() || undefined,
    workArrangement: workArrangement || undefined,
    jobType: jobType || undefined,
    experienceLevel: experienceLevel || undefined,
    sortBy: sortBy || undefined,
    timeRange: timeRange || undefined,
    page,
    limit: 10,
  });
  const { data: appsRes } = useCandidateApplications(
    { page: 1, limit: 100 },
    Boolean(user),
  );

  const appliedByJobId = useMemo(() => {
    const map = new Map<string, CandidateApplicationItem>();
    for (const app of appsRes?.data ?? []) {
      const jId = app.jobId || app.job?.id;
      if (jId) map.set(jId, app);
    }
    return map;
  }, [appsRes?.data]);

  const jobs = data?.data ?? [];
  const meta = data?.meta;
  const firstInspectJobIndex = jobs.findIndex(
    (item) => !appliedByJobId.has(item.id),
  );
  const tourInspectTargetIndex =
    firstInspectJobIndex >= 0 ? firstInspectJobIndex : 0;

  const resetFilters = () => {
    setSearchTerm("");
    setDebouncedSearchTerm("");
    setWorkArrangement("");
    setJobType("");
    setExperienceLevel("");
    setSortBy("");
    setTimeRange("");
    setPage(1);
  };

  return (
    <main className="min-w-0 space-y-5 overflow-x-clip">
      <header className="flex flex-col gap-3 border-b border-zinc-200 pb-4 dark:border-white/10 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B94F0B] dark:text-[#FB923C]">
            Candidate / Opportunities
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            Explore Verified Jobs
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Active positions from verified employers with deterministic skill
            weighting.
          </p>
        </div>
        <Link
          href="/candidate/applications"
          className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-900 hover:bg-zinc-50 dark:border-white/15 dark:bg-[#121417] dark:text-white dark:hover:bg-[#1A1D22]"
        >
          My Applications
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
      </header>

      <section
        aria-label="Job filters"
        className="grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#121417] sm:grid-cols-2 lg:grid-cols-3"
        data-tour="candidate-jobs-explore"
      >
        <div className="relative min-w-0">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500"
          />
          <input
            aria-label="Search jobs by title, skill, or company"
            className={`${fieldClass} w-full pl-9`}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder="Search role or company..."
            type="search"
            value={searchTerm}
          />
        </div>

        <select
          aria-label="Work arrangement"
          className={fieldClass}
          value={workArrangement}
          onChange={(e) => {
            setWorkArrangement(e.target.value as WorkArrangement | "");
            setPage(1);
          }}
        >
          <option value="">All arrangements</option>
          <option value="REMOTE">Remote</option>
          <option value="HYBRID">Hybrid</option>
          <option value="ONSITE">Onsite</option>
        </select>

        <select
          aria-label="Job type"
          className={fieldClass}
          value={jobType}
          onChange={(e) => {
            setJobType(e.target.value as JobType | "");
            setPage(1);
          }}
        >
          <option value="">All job types</option>
          <option value="FULL_TIME">Full-time</option>
          <option value="CONTRACT">Contract</option>
          <option value="PART_TIME">Part-time</option>
          <option value="INTERNSHIP">Internship</option>
        </select>

        <select
          aria-label="Experience level"
          className={fieldClass}
          value={experienceLevel}
          onChange={(e) => {
            setExperienceLevel(e.target.value as ExperienceLevel | "");
            setPage(1);
          }}
        >
          <option value="">All levels</option>
          <option value="ENTRY">Entry</option>
          <option value="MID">Mid</option>
          <option value="SENIOR">Senior</option>
          <option value="STAFF">Staff</option>
        </select>

        {/* "best" is wired end-to-end as a dangling dud (sortBy=best) for the upcoming RAG pipeline; backend currently falls back safely to newest order (see Backend/src/app/module/job/job.helpers.ts). */}
        <select
          aria-label="Sort jobs"
          className={fieldClass}
          value={sortBy}
          onChange={(e) => {
            setSortBy(e.target.value as PublicJobSortBy | "");
            setPage(1);
          }}
        >
          <option value="">Sort: Newest</option>
          <option value="most_applied">Most applied</option>
          <option value="least_applied">Least applied</option>
          <option value="best">Best</option>
        </select>

        <select
          aria-label="Posted timeline"
          className={fieldClass}
          value={timeRange}
          onChange={(e) => {
            setTimeRange(e.target.value as PublicJobTimeRange | "");
            setPage(1);
          }}
        >
          <option value="">All time</option>
          <option value="1h">Past hour</option>
          <option value="6h">Past 6 hours</option>
          <option value="12h">Past 12 hours</option>
          <option value="24h">Past 24 hours</option>
          <option value="week">Past week</option>
          <option value="month">Past month</option>
          <option value="year">Past year</option>
        </select>
      </section>

      {isError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
        >
          <span>Could not load verified job listings.</span>
          <button
            type="button"
            onClick={() => refetch()}
            className="rounded-lg border border-red-400 px-3 py-1.5 text-xs font-semibold hover:bg-red-100 dark:hover:bg-red-900/40"
          >
            Retry
          </button>
        </div>
      )}

      <div data-tour="candidate-jobs-list" className="min-w-0">
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 animate-pulse rounded-xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-[#121417]"
            />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <section
          aria-labelledby="job-discovery-empty"
          className="flex min-w-0 flex-col items-center rounded-xl border border-zinc-200 bg-white px-5 py-12 text-center dark:border-white/10 dark:bg-[#121417]"
        >
          <span className="flex size-11 items-center justify-center rounded-full bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">
            <BriefcaseBusiness aria-hidden="true" className="size-5" />
          </span>
          <h2
            className="mt-4 text-base font-semibold text-zinc-950 dark:text-white"
            id="job-discovery-empty"
          >
            No matching active jobs found
          </h2>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            No active openings from verified companies matched your current
            filters.
          </p>
          {(searchTerm ||
            workArrangement ||
            jobType ||
            experienceLevel ||
            sortBy ||
            timeRange) && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#090D16] hover:bg-[#E85D04]"
            >
              Clear filters
            </button>
          )}
        </section>
      ) : (
        <div
          className={`grid min-w-0 grid-cols-1 gap-4 transition-opacity lg:grid-cols-2 ${
            isFetching ? "opacity-60" : ""
          }`}
        >
          {jobs.map((job, index) => {
            const existingApp = appliedByJobId.get(job.id);
            const isTourInspectTarget = index === tourInspectTargetIndex;
            return (
              <article key={job.id} className={cardClass}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        <Building2 aria-hidden="true" className="size-3.5" />
                        {job.company.name}
                      </span>
                      {job.company.verificationStatus === "VERIFIED" && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                          <BadgeCheck aria-hidden="true" className="size-3" />
                          Verified
                        </span>
                      )}
                      {existingApp && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                          <CheckCircle2 aria-hidden="true" className="size-3" />
                          Applied
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1.5 break-words text-lg font-bold text-zinc-950 dark:text-white">
                      {job.title}
                    </h2>
                  </div>
                  {job.experienceLevel && (
                    <span className="shrink-0 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs font-semibold text-zinc-700 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-300">
                      {job.experienceLevel}
                    </span>
                  )}
                </div>

                <p className="mt-2 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">
                  {job.description}
                </p>

                <div className="mt-3 flex flex-wrap gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                  {job.workArrangement && (
                    <span className="inline-flex items-center gap-1 rounded bg-zinc-100 px-2 py-1 dark:bg-[#0B0C0E]">
                      <Sparkles aria-hidden="true" className="size-3" />
                      {job.workArrangement}
                    </span>
                  )}
                  {job.location && (
                    <span className="inline-flex items-center gap-1 rounded bg-zinc-100 px-2 py-1 dark:bg-[#0B0C0E]">
                      <MapPin aria-hidden="true" className="size-3" />
                      {job.location}
                    </span>
                  )}
                  {job.jobType && (
                    <span className="rounded bg-zinc-100 px-2 py-1 dark:bg-[#0B0C0E]">
                      {job.jobType.replaceAll("_", " ")}
                    </span>
                  )}
                  {job.closesAt && (
                    <span className="inline-flex items-center gap-1 rounded bg-zinc-100 px-2 py-1 dark:bg-[#0B0C0E]">
                      <Calendar aria-hidden="true" className="size-3" />
                      Closes {new Date(job.closesAt).toLocaleDateString()}
                    </span>
                  )}
                </div>

                {job.requirements.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {job.requirements.slice(0, 4).map((req) => (
                      <span
                        key={req.id}
                        className="rounded-md border border-zinc-200 bg-[#F8FAFC] px-2 py-0.5 text-xs font-medium text-zinc-800 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-200"
                      >
                        {req.skill.name} · {req.weight}%
                      </span>
                    ))}
                    {job.requirements.length > 4 && (
                      <span className="px-1 py-0.5 text-xs text-zinc-500">
                        +{job.requirements.length - 4} more
                      </span>
                    )}
                  </div>
                )}

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-zinc-200 pt-3 dark:border-white/10">
                  <span className="text-xs text-zinc-600 dark:text-zinc-400">
                    {job._count.applications}{" "}
                    {job._count.applications === 1 ? "applicant" : "applicants"}
                  </span>
                  {existingApp ? (
                    <Link
                      data-tour={
                        isTourInspectTarget
                          ? "jobs-inspect-apply-btn"
                          : undefined
                      }
                      href={`/candidate/jobs/${job.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 transition-colors hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                    >
                      <CheckCircle2 aria-hidden="true" className="size-3.5" />
                      Applied · View Details
                      <ArrowRight aria-hidden="true" className="size-3.5" />
                    </Link>
                  ) : (
                    <Link
                      data-tour={
                        isTourInspectTarget
                          ? "jobs-inspect-apply-btn"
                          : undefined
                      }
                      href={`/candidate/jobs/${job.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 py-2 text-xs font-bold text-[#090D16] transition-colors hover:bg-[#E85D04]"
                    >
                      Inspect &amp; Apply
                      <ArrowRight aria-hidden="true" className="size-3.5" />
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
      </div>

      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-zinc-200 pt-4 text-xs text-zinc-600 dark:border-white/10 dark:text-zinc-400">
          <span>
            Page {meta.page} of {meta.totalPages} ({meta.total} roles)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-50 dark:border-white/15 dark:bg-[#121417]"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-50 dark:border-white/15 dark:bg-[#121417]"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
