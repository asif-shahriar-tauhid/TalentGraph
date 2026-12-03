"use client";

import {
  ArrowDownUp,
  ArrowRight,
  BarChart3,
  Bolt,
  CalendarDays,
  Check,
  Code2,
  FileCheck2,
  FileText,
  FolderGit2,
  Info,
  LockKeyhole,
  MailCheck,
  PartyPopper,
  Search,
  Smartphone,
  ShieldCheck,
  TrendingUp,
  UserRound,
  UsersRound,
  Verified,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

type ApplicationStatus = "offer" | "shortlisted" | "under-review";
type ApplicationFilter = "All" | "Active" | "Offers" | "Archived";
type PipelineStage = "Applied" | "Screening" | "Review" | "Offer Ready";

interface ApplicationPreview {
  id: string;
  status: ApplicationStatus;
  statusLabel: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  requisition: string;
  score: number;
  rank: string;
  deterministic: string;
  activeStageIndex: number;
  appliedOrder: number;
  evidenceNote: string;
}

const applications: ApplicationPreview[] = [];

const stages: { label: PipelineStage; icon: LucideIcon }[] = [
  { label: "Applied", icon: Check },
  { label: "Screening", icon: UserRound },
  { label: "Review", icon: UsersRound },
  { label: "Offer Ready", icon: PartyPopper },
];

const statusStyles: Record<
  ApplicationStatus,
  {
    badge: string;
    accentText: string;
    stroke: string;
    step: string;
    track: string;
    ring: string;
  }
> = {
  offer: {
    badge:
      "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    accentText: "text-emerald-700 dark:text-emerald-400",
    stroke: "text-emerald-500",
    step: "bg-emerald-500 text-zinc-950 dark:text-white",
    track: "bg-emerald-500",
    ring: "ring-emerald-500/20",
  },
  shortlisted: {
    badge: "bg-sky-500/15 text-sky-700 dark:text-sky-400",
    accentText: "text-sky-700 dark:text-sky-400",
    stroke: "text-sky-500",
    step: "bg-sky-500 text-zinc-950 dark:text-white",
    track: "bg-sky-500",
    ring: "ring-sky-500/20",
  },
  "under-review": {
    badge: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    accentText: "text-amber-700 dark:text-amber-400",
    stroke: "text-amber-500",
    step: "bg-amber-500 text-slate-950",
    track: "bg-amber-500",
    ring: "ring-amber-500/20",
  },
};

const cardClassName =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#141414] sm:p-5";

type SetMessage = (message: string) => void;

function ScoreGauge({
  application,
}: {
  application: ApplicationPreview;
}) {
  const circumference = 125.66;
  const strokeOffset = circumference * (1 - application.score / 100);
  const styles = statusStyles[application.status];

  return (
    <div
      aria-label={`${application.score} score`}
      className="relative flex size-14 shrink-0 items-center justify-center"
      role="img"
    >
      <svg
        aria-hidden="true"
        className="-rotate-90"
        viewBox="0 0 48 48"
      >
        <circle
          className="text-slate-800 dark:text-white/10"
          cx="24"
          cy="24"
          fill="none"
          r="20"
          stroke="currentColor"
          strokeWidth="3.5"
        />
        <circle
          className={styles.stroke}
          cx="24"
          cy="24"
          fill="none"
          r="20"
          stroke="currentColor"
          strokeDasharray={circumference}
          strokeDashoffset={strokeOffset}
          strokeLinecap="round"
          strokeWidth="3.5"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-lg font-bold leading-none text-slate-900 dark:text-slate-100">
          {application.score}
        </span>
        <span className="mt-0.5 text-[8px] uppercase tracking-wide text-slate-600 dark:text-slate-400">
          Score
        </span>
      </div>
    </div>
  );
}

function PipelineStepper({
  application,
}: {
  application: ApplicationPreview;
}) {
  const styles = statusStyles[application.status];

  return (
    <ol
      aria-label={`Pipeline stage: ${stages[application.activeStageIndex].label}`}
      className="relative flex min-w-0 items-start justify-between py-1"
    >
      <span
        aria-hidden="true"
        className="absolute left-[8.33%] right-[8.33%] top-4 h-0.5 bg-slate-200 dark:bg-white/10"
      />
      <span
        aria-hidden="true"
        className={`absolute left-[8.33%] top-4 h-0.5 ${styles.track}`}
        style={{
          width: `${(application.activeStageIndex / 3) * 83.34}%`,
        }}
      />
      {stages.map(({ label, icon: StageIcon }, index) => {
        const isComplete = index < application.activeStageIndex;
        const isActive = index === application.activeStageIndex;

        return (
          <li
            key={label}
            aria-current={isActive ? "step" : undefined}
            className="z-10 flex min-w-0 flex-col items-center gap-1.5"
          >
            <span
              className={`flex size-8 items-center justify-center rounded-full ${
                isComplete
                  ? `${styles.step} shadow-sm`
                  : isActive
                    ? `${styles.step} ring-4 ${styles.ring} shadow`
                    : "bg-slate-100 text-slate-500 dark:bg-[#0B0C0E] dark:text-slate-500"
              }`}
            >
              {isComplete ? (
                <Check aria-hidden="true" className="size-4" />
              ) : (
                <StageIcon aria-hidden="true" className="size-4" />
              )}
            </span>
            <span
              className={`text-center text-[10px] ${
                isActive
                  ? `font-bold ${styles.accentText}`
                  : "font-medium text-slate-600 dark:text-slate-400"
              }`}
            >
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function ApplicationCard({
  application,
  setMessage,
}: {
  application: ApplicationPreview;
  setMessage: SetMessage;
}) {
  const styles = statusStyles[application.status];
  const isOffer = application.status === "offer";
  const isShortlisted = application.status === "shortlisted";

  return (
    <article
      aria-labelledby={`${application.id}-title`}
      className={`relative flex min-w-0 flex-col gap-4 overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-transform hover:-translate-y-0.5 dark:border-white/10 dark:bg-[#141414] sm:gap-5 sm:p-5 ${
        isOffer
          ? "before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-gradient-to-r before:from-emerald-500 before:via-orange-500 before:to-transparent"
          : ""
      }`}
    >
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <ScoreGauge application={application} />
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded px-2 py-1 text-[10px] font-bold uppercase tracking-wide ${styles.badge}`}
              >
                {application.statusLabel}
              </span>
              <span className="rounded bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-800 dark:bg-[#0B0C0E] dark:text-slate-200">
                {application.rank}
              </span>
              {application.evidenceNote && (
                <span className="hidden max-w-48 truncate text-[10px] text-slate-600 dark:text-slate-400 md:inline">
                  {application.evidenceNote}
                </span>
              )}
            </div>
            <h2
              id={`${application.id}-title`}
              className="truncate text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg"
            >
              {application.title}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {application.company}
              </span>
              <span aria-hidden="true">·</span>
              <span>{application.location}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  isOffer
                    ? "font-semibold text-emerald-700 dark:text-emerald-400"
                    : "font-medium text-slate-800 dark:text-slate-200"
                }
              >
                {application.salary}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[10px]">
                Req #{application.requisition}
              </span>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 self-end rounded-lg bg-[#F8FAFC] px-2.5 py-1.5 text-[10px] text-slate-700 dark:bg-[#0B0C0E] dark:text-slate-300 sm:self-center">
          <Bolt
            aria-hidden="true"
            className={`size-3.5 ${
              isOffer
                ? "text-emerald-600 dark:text-emerald-400"
                : isShortlisted
                  ? "text-sky-600 dark:text-sky-400"
                  : "text-amber-600 dark:text-amber-400"
            }`}
          />
          <span>Deterministic {application.deterministic}</span>
        </div>
      </div>

      <PipelineStepper application={application} />

      {isOffer ? (
        <div className="flex flex-col gap-2 rounded-xl bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <MailCheck
                aria-hidden="true"
                className="size-4 text-orange-600 dark:text-orange-400"
              />
              Formal offer dispatched
            </div>
            <span className="text-[10px] text-slate-600 dark:text-slate-400">
              Updated 4h ago
            </span>
          </div>
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-orange-500/10 p-2.5 dark:border-orange-400/20">
            <Smartphone
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-orange-600 dark:text-orange-400"
            />
            <div className="text-xs leading-relaxed">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Immediate Step Required: Mobile Station Verification
              </p>
              <p className="text-slate-700 dark:text-slate-300">
                Complete the proctored exam assessment{" "}
                <span className="font-mono font-semibold text-orange-700 dark:text-orange-300">
                  #EXAM-TG-906
                </span>{" "}
                on the native mobile client to unlock final offer sign-off.
              </p>
            </div>
          </div>
        </div>
      ) : isShortlisted ? (
        <div className="flex flex-col gap-2 rounded-xl bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100">
              <CalendarDays
                aria-hidden="true"
                className="size-4 text-sky-600 dark:text-sky-400"
              />
              Architectural review
            </div>
            <span className="rounded bg-slate-200 px-2 py-1 text-[10px] font-medium text-slate-800 dark:bg-white/10 dark:text-slate-200">
              Mar 2, 2026 at 3:00 PM (Google Meet)
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Focus: High-concurrency ride dispatching state machine and Raft
            partition handling.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2 rounded-xl bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100">
              <UserRound
                aria-hidden="true"
                className="size-4 text-slate-600 dark:text-slate-400"
              />
              Recruiter screening queue
            </div>
            <span className="rounded bg-slate-200 px-2 py-1 text-[10px] font-medium text-slate-700 dark:bg-white/10 dark:text-slate-300">
              Queue position: 2 of 14
            </span>
          </div>
          <div className="flex items-start gap-2 rounded-lg bg-slate-100 p-2 text-xs leading-relaxed dark:bg-white/5">
            <TrendingUp
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-orange-600 dark:text-orange-400"
            />
            <p className="text-slate-800 dark:text-slate-200">
              <strong className="text-emerald-700 dark:text-emerald-400">
                +6.4% match reachable:
              </strong>{" "}
              Add an eBPF telemetry benchmark via Mobile Assessment Center.
            </p>
          </div>
        </div>
      )}

      {isOffer && (
        <div className="flex min-w-0 items-center gap-2 text-[10px] text-slate-600 dark:text-slate-400">
          <LockKeyhole
            aria-hidden="true"
            className="size-3.5 shrink-0 text-sky-600 dark:text-sky-400"
          />
          <span className="truncate">
            Sealed with immutable CV snapshot v2.4 (hash: 9a1c...e3d0) · 3
            repositories referenced
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-white/10">
        <div className="flex flex-wrap items-center gap-2">
          {isOffer ? (
            <button
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-orange-500 px-3 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              onClick={() =>
                setMessage(
                  "This sample offer is not connected to a live application record.",
                )
              }
              type="button"
            >
              Review offer &amp; provenance
              <ArrowRight aria-hidden="true" className="size-4" />
            </button>
          ) : (
            <button
              className="min-h-9 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/15"
              onClick={() =>
                setMessage(
                  "Application details are not connected in this sample preview.",
                )
              }
              type="button"
            >
              View application details
            </button>
          )}
          <button
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
            onClick={() =>
              setMessage(
                "Proofline details are not connected in this sample preview.",
              )
            }
            type="button"
          >
            <Code2
              aria-hidden="true"
              className="size-4 text-sky-600 dark:text-sky-400"
            />
            Inspect proofline
          </button>
        </div>
        {isOffer ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
            <Verified aria-hidden="true" className="size-4" />
            Decision Binding
          </span>
        ) : (
          <button
            className={`inline-flex min-h-8 items-center gap-1 text-[10px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
              isShortlisted
                ? "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                : "text-orange-700 hover:text-orange-800 dark:text-orange-400 dark:hover:text-orange-300"
            }`}
            onClick={() =>
              setMessage(
                isShortlisted
                  ? "Job percentile details are unavailable in this sample preview."
                  : "Re-score simulation is unavailable in this sample preview.",
              )
            }
            type="button"
          >
            {isShortlisted ? (
              <BarChart3 aria-hidden="true" className="size-3.5" />
            ) : (
              <ArrowDownUp aria-hidden="true" className="size-3.5" />
            )}
            {isShortlisted ? "Compare job percentiles" : "Re-score simulation"}
          </button>
        )}
      </div>
    </article>
  );
}

export function CandidateApplicationsView() {
  const [activeFilter, setActiveFilter] = useState<ApplicationFilter>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [isNewestFirst, setIsNewestFirst] = useState(true);
  const [actionMessage, setActionMessage] = useState("");

  const visibleApplications = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    return applications
      .filter((application) => {
        if (activeFilter === "Offers" && application.status !== "offer") {
          return false;
        }
        if (
          activeFilter === "Active" &&
          application.status === "offer"
        ) {
          return false;
        }
        if (activeFilter === "Archived") {
          return false;
        }
        return (
          !query ||
          [
            application.title,
            application.company,
            application.requisition,
            application.statusLabel,
          ]
            .join(" ")
            .toLocaleLowerCase()
            .includes(query)
        );
      })
      .sort((first, second) =>
        isNewestFirst
          ? first.appliedOrder - second.appliedOrder
          : second.appliedOrder - first.appliedOrder,
      );
  }, [activeFilter, isNewestFirst, searchQuery]);

  const filterOptions: {
    label: ApplicationFilter;
    count?: number;
  }[] = [
    { label: "All", count: 0 },
    { label: "Active", count: 0 },
    { label: "Offers", count: 0 },
    { label: "Archived" },
  ];

  const showActionMessage = (message: string) => {
    setActionMessage(message);
  };

  return (
    <div className="min-w-0 overflow-x-clip">
      <div className="mx-auto flex min-w-0 max-w-[1440px] flex-col gap-4 pb-8 sm:gap-5">
        <header className="flex min-w-0 flex-col justify-between gap-4 xl:flex-row xl:items-end">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 sm:text-xs">
              <span>Verification Registry</span>
              <span aria-hidden="true">/</span>
              <span className="text-orange-600 dark:text-orange-400">
                Pipeline Audit
              </span>
              <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-1 text-[10px] font-semibold normal-case tracking-normal text-emerald-700 dark:text-emerald-400">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                AST v2.4 Active
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
              Applications
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400 sm:text-sm">
              0 in pipeline <span className="px-1">•</span> No pending actions
              <span className="px-1">•</span> Zero sync quota consumed on apply
            </p>
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-2 min-[420px]:grid-cols-2 xl:w-auto xl:shrink-0">
            <article className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#141414] sm:px-4">
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full bg-emerald-500"
              />
              <div className="min-w-0">
                <p className="text-[10px] font-semibold tracking-wide text-slate-600 dark:text-slate-400">
                  GLOBAL RANK
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  -- (Unranked)
                </p>
              </div>
            </article>
            <article className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#141414] sm:px-4">
              <ShieldCheck
                aria-hidden="true"
                className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400"
              />
              <div className="min-w-0">
                <p className="text-[10px] font-semibold tracking-wide text-slate-600 dark:text-slate-400">
                  PROVENANCE SEAL
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  100% Deterministic
                </p>
              </div>
            </article>
          </div>
        </header>

        <section
          aria-label="Filter applications"
          className="min-w-0 rounded-xl border border-slate-200 bg-white p-2 dark:border-white/10 dark:bg-[#141414]"
        >
          <div className="flex min-w-0 flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
            <div
              aria-label="Application stage"
              className="flex min-w-0 gap-1 overflow-x-auto pb-1 [scrollbar-width:thin] xl:pb-0"
              role="group"
            >
              {filterOptions.map(({ label, count }) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={activeFilter === label}
                  onClick={() => {
                    setActiveFilter(label);
                    setActionMessage("");
                  }}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                    activeFilter === label
                      ? "bg-orange-500/15 text-amber-700 dark:text-amber-400"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#202124]"
                  }`}
                >
                  {label}
                  {count !== undefined && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        activeFilter === label
                          ? "bg-orange-500/15 text-orange-700 dark:text-orange-300"
                          : "bg-slate-100 text-slate-600 dark:bg-[#0B0C0E] dark:text-slate-400"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
              <label className="relative min-w-0 flex-1 sm:min-w-56 xl:w-72 xl:flex-none">
                <span className="sr-only">
                  Filter by role, company or requisition number
                </span>
                <Search
                  aria-hidden="true"
                  className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                />
                <input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs text-slate-900 outline-none placeholder:text-slate-500 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-100 dark:placeholder:text-slate-400"
                  placeholder="Filter by role, company or req #..."
                  type="search"
                />
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-label={`Sort by date applied, ${isNewestFirst ? "newest" : "oldest"} first`}
                  aria-pressed={!isNewestFirst}
                  onClick={() => setIsNewestFirst((current) => !current)}
                  className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-200 dark:hover:bg-[#202124] sm:flex-none"
                >
                  <ArrowDownUp aria-hidden="true" className="size-4" />
                  Date Applied
                </button>
                <button
                  type="button"
                  onClick={() =>
                    showActionMessage(
                      "Dossier export is not connected in this sample preview.",
                    )
                  }
                  className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-200 dark:hover:bg-[#202124] sm:flex-none"
                >
                  <FileText aria-hidden="true" className="size-4" />
                  Export Dossier
                </button>
              </div>
            </div>
          </div>
        </section>

        {actionMessage && (
          <p
            aria-live="polite"
            className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-800 dark:border-orange-400/20 dark:bg-orange-500/10 dark:text-orange-300"
            role="status"
          >
            {actionMessage}
          </p>
        )}

        <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-12 xl:gap-5">
          <section
            aria-label="Application pipeline"
            className="flex min-w-0 flex-col gap-4 xl:col-span-8"
          >
            {visibleApplications.length > 0 ? (
              visibleApplications.map((application) => (
                <ApplicationCard
                  key={application.id}
                  application={application}
                  setMessage={showActionMessage}
                />
              ))
            ) : (
              <div
                className={`${cardClassName} flex flex-col items-center gap-5 py-8 text-center sm:py-10`}
              >
                <div className="w-full max-w-2xl">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Application pipeline
                  </p>
                  <ol
                    aria-label="Application pipeline preview: Applied, Screening, Review, Offer Ready"
                    className="relative mt-5 flex min-w-0 items-start justify-between"
                  >
                    <span
                      aria-hidden="true"
                      className="absolute left-[8.33%] right-[8.33%] top-4 h-0.5 bg-slate-200 dark:bg-white/10"
                    />
                    {stages.map(({ label, icon: StageIcon }) => (
                      <li
                        key={label}
                        className="z-10 flex min-w-0 flex-col items-center gap-1.5"
                      >
                        <span className="flex size-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-[#0B0C0E] dark:text-slate-500">
                          <StageIcon aria-hidden="true" className="size-4" />
                        </span>
                        <span className="text-center text-[10px] font-medium text-slate-600 dark:text-slate-400 sm:text-xs">
                          {label}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="max-w-lg">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Your application pipeline is ready
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400 sm:text-sm">
                    Submitted applications with immutable CV snapshots and AST
                    proofline seals will appear here once submitted.
                  </p>
                </div>
                <div className="flex w-full flex-col justify-center gap-2 sm:w-auto sm:flex-row">
                  <Link
                    className="inline-flex min-h-10 items-center justify-center rounded-lg bg-orange-500 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                    href="/candidate/jobs"
                  >
                    Explore Open Roles
                  </Link>
                  <Link
                    className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-200 dark:hover:bg-[#202124]"
                    href="/candidate/profile"
                  >
                    Configure Dossier in Profile
                  </Link>
                </div>
              </div>
            )}
          </section>

          <aside
            aria-label="Dossier and application information"
            className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-5 xl:col-span-4 xl:gap-5"
          >
            <section className={`${cardClassName} flex flex-col gap-4`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <ShieldCheck
                    aria-hidden="true"
                    className="size-5 shrink-0 text-orange-600 dark:text-orange-400"
                  />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Proofline Dossier Integrity
                  </h2>
                </div>
                <span
                  aria-label="No dossier bound"
                  className="size-2 shrink-0 rounded-full bg-slate-400 dark:bg-slate-600"
                />
              </div>

              <div className="space-y-2 text-xs leading-relaxed">
                <div className="flex items-start gap-2 rounded-lg bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E]">
                  <ShieldCheck
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  />
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                      Candidate Privacy Enforced
                    </h3>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                      Private identities are never exposed to peer candidates;
                      comparative metrics are anonymized percentiles.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2 rounded-lg bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E]">
                  <FolderGit2
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400"
                  />
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                      Zero Sync Quota Guarantee
                    </h3>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                      0 active applications. No monthly sync quota has been
                      consumed.
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/10 dark:bg-[#0B0C0E]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded bg-slate-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-700 dark:bg-white/10 dark:text-slate-300">
                    No active exam
                  </span>
                </div>
                <div className="mt-3 flex items-start gap-2">
                  <Smartphone
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-slate-600 dark:text-slate-400"
                  />
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Mobile Assessment Center Bridge
                  </h3>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  0 active mobile exams queued
                </p>
                <button
                  type="button"
                  onClick={() =>
                    showActionMessage(
                      "No active mobile exam is queued.",
                    )
                  }
                  className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-orange-500 px-3 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F8FAFC] dark:focus-visible:ring-offset-[#0B0C0E]"
                >
                  <Smartphone aria-hidden="true" className="size-4" />
                  Send Deep Link to Mobile
                </button>
              </div>
            </section>

            <section className={`${cardClassName} flex flex-col gap-4`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <FolderGit2
                    aria-hidden="true"
                    className="size-5 shrink-0 text-sky-600 dark:text-sky-400"
                  />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Bound Dossier Snapshot
                  </h2>
                </div>
                <span className="shrink-0 rounded bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-700 dark:bg-[#0B0C0E] dark:text-slate-300">
                  Unbound
                </span>
              </div>

              <div className="flex min-w-0 items-center gap-2 rounded-lg bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E]">
                <FileCheck2
                  aria-hidden="true"
                  className="size-5 shrink-0 text-orange-600 dark:text-orange-400"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    CV snapshot slot
                  </p>
                  <p className="text-[10px] text-slate-600 dark:text-slate-400">
                    No snapshot bound yet
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Substantiating Source Repositories
                </h3>
                <div className="flex items-center gap-2 rounded-lg bg-[#F8FAFC] px-3 py-2.5 dark:bg-[#0B0C0E]">
                  <Code2
                    aria-hidden="true"
                    className="size-4 shrink-0 text-slate-500 dark:text-slate-400"
                  />
                  <span className="min-w-0 flex-1 truncate text-xs text-slate-800 dark:text-slate-200">
                    Primary repository slot
                  </span>
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-1 text-[10px] font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-300">
                    Unlinked
                  </span>
                </div>
                <div className="flex items-center gap-2 rounded-lg bg-[#F8FAFC] px-3 py-2.5 dark:bg-[#0B0C0E]">
                  <FolderGit2
                    aria-hidden="true"
                    className="size-4 shrink-0 text-slate-500 dark:text-slate-400"
                  />
                  <span className="min-w-0 flex-1 truncate text-xs text-slate-800 dark:text-slate-200">
                    Secondary repository slot
                  </span>
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-1 text-[10px] font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-300">
                    Unlinked
                  </span>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-3 dark:border-white/10">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Info
                    aria-hidden="true"
                    className="size-4 shrink-0 text-slate-500 dark:text-slate-400"
                  />
                  Requisition Withdrawal Policy
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Application withdrawal is governed by organization
                  requisition rules. Active offer review periods lock
                  withdrawals during formal counter negotiation.
                </p>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
