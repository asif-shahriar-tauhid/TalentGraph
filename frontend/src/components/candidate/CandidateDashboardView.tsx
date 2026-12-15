"use client";

import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  FileCheck2,
  GitBranch,
  Info,
  LoaderCircle,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  useCandidateApplications,
  useCandidateCVStatus,
  useCandidateProfile,
  useCandidateSkillGraph,
  useGithubSyncStatus,
  useSyncGithubRepos,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";

const cardClassName =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-5 lg:p-6 dark:border-white/[0.08] dark:bg-[#121417]";

interface KpiCardProps {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
}

function KpiCard({ label, value, detail, icon: Icon }: KpiCardProps) {
  return (
    <article className="flex min-h-32 min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 sm:p-5 dark:border-white/[0.08] dark:bg-[#121417]">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h2 className="min-w-0 break-words text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-zinc-400">
          {label}
        </h2>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-[#D4621A] dark:border-white/[0.08] dark:bg-[#0B0C0E]">
          <Icon aria-hidden="true" className="size-4" />
        </span>
      </div>
      <div className="mt-4 min-w-0">
        <p className="break-words text-lg font-bold leading-tight text-[#090D16] dark:text-white">
          {value}
        </p>
        <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
          {detail}
        </p>
      </div>
    </article>
  );
}

export function CandidateDashboardView() {
  const { user } = useAuth();
  const {
    data: profileRes,
    isError: isProfileError,
    isLoading: isProfileLoading,
  } = useCandidateProfile(Boolean(user));
  const {
    data: cvStatusRes,
    isError: isCVStatusError,
  } = useCandidateCVStatus(Boolean(user));
  const {
    data: syncStatusRes,
    isError: isSyncStatusError,
    isLoading: isSyncStatusLoading,
  } = useGithubSyncStatus(Boolean(user));
  const { data: applicationsRes } = useCandidateApplications(
    { limit: 20 },
    Boolean(user),
  );
  const { data: skillGraphRes } = useCandidateSkillGraph(Boolean(user));
  const { mutate: triggerSync, isPending: isSyncPending } =
    useSyncGithubRepos();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [sendLinkMessage, setSendLinkMessage] = useState("");

  const quotaUsed = syncStatusRes?.data?.quotaDetails?.used ?? 0;
  const quotaTotal = syncStatusRes?.data?.quotaDetails?.total ?? 3;
  const quotaRemaining = Math.max(0, quotaTotal - quotaUsed);
  const profile = profileRes?.data;
  const cvStatus = cvStatusRes?.data;
  const verifiedSkills = profile?.verifiedSkills ?? [];
  const skillGraphCount =
    skillGraphRes?.data?.verifiedSkillsCount ?? verifiedSkills.length;
  const applicationsList = applicationsRes?.data ?? [];
  const totalApplicationsCount =
    applicationsRes?.meta?.total ?? applicationsList.length;
  const activeApplicationsCount = applicationsList.filter(
    (app) => app.status !== "REJECTED",
  ).length;
  const interviewStageCount = applicationsList.filter(
    (app) => app.status === "INTERVIEW" || app.status === "SHORTLISTED",
  ).length;
  const isCVStatusUnavailable = Boolean(profile?.cvUrl && isCVStatusError);

  const handleSendLink = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSendLinkMessage(
      "No assessment is currently assigned, so no link was sent.",
    );
  };

  return (
    <div className="min-w-0 space-y-3 overflow-x-clip sm:space-y-5">
      <header className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-5">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
            Candidate / Overview
          </p>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-[#090D16] dark:text-white sm:text-2xl">
            Candidate Workspace
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-zinc-400">
            Your verified profile, applications, and assessment invitations will
            appear here as they become available.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => triggerSync()}
            disabled={
              isSyncPending ||
              isSyncStatusError ||
              isSyncStatusLoading ||
              quotaRemaining <= 0
            }
            className="gap-2 border-slate-200 bg-white text-xs text-[#090D16] dark:border-white/[0.08] dark:bg-[#121417] dark:text-white"
          >
            {isSyncPending ? (
              <LoaderCircle
                aria-hidden="true"
                className="size-3.5 animate-spin"
              />
            ) : (
              <RefreshCw
                aria-hidden="true"
                className="size-3.5 text-[#D4621A]"
              />
            )}
            <span>{isSyncPending ? "Syncing..." : "Sync Repositories"}</span>
          </Button>
          <Button
            size="sm"
            render={<Link href="/candidate/profile" />}
            nativeButton={false}
            className="gap-1.5 bg-[#D4621A] text-xs font-semibold text-[#18181B] hover:bg-[#B94F0B] dark:hover:bg-[#E47735]"
          >
            <span>Complete Profile</span>
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Button>
        </div>
      </header>
      {(isSyncStatusError || isProfileError || isCVStatusUnavailable) && (
        <div
          role="alert"
          className="space-y-1 text-xs text-red-700 dark:text-red-400"
        >
          {isSyncStatusError && (
            <p>
              GitHub sync quota could not be loaded. Try again before starting
              a repository sync.
            </p>
          )}
          {isProfileError && <p>Candidate profile data could not be loaded.</p>}
          {isCVStatusUnavailable && <p>CV status could not be loaded.</p>}
        </div>
      )}

      <section
        aria-labelledby="assessment-alert-title"
        className="relative flex min-w-0 flex-col gap-3 overflow-hidden rounded-xl border border-amber-200 bg-[#F8FAFC] p-3 sm:gap-5 sm:p-5 dark:border-amber-900/50 dark:bg-[#0B0C0E]"
      >
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-white text-amber-700 dark:border-amber-900/50 dark:bg-[#121417] dark:text-amber-400">
            <Smartphone aria-hidden="true" className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2
                id="assessment-alert-title"
                className="text-sm font-bold text-[#090D16] dark:text-white"
              >
                No pending proctored mobile assessment
              </h2>
              <span className="rounded border border-amber-200 bg-white px-2 py-0.5 font-mono text-xs font-medium text-amber-800 dark:border-amber-900/50 dark:bg-[#121417] dark:text-amber-300">
                #EXAM-PENDING
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              There is no assessment invitation to launch right now. Timed
              assessments are completed in the TalentGraph Mobile App after an
              invitation is assigned.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck
                  aria-hidden="true"
                  className="size-3.5 text-emerald-700 dark:text-emerald-400"
                />
                Mobile app required
              </span>
              <span className="inline-flex items-center gap-1">
                <Info
                  aria-hidden="true"
                  className="size-3.5 text-[#D4621A]"
                />
                No exam slot assigned
              </span>
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2 border-t border-slate-200 pt-3 sm:flex-row sm:flex-wrap sm:justify-end dark:border-white/[0.08]">
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/candidate/assessments" />}
            nativeButton={false}
            className="w-full gap-1.5 border-slate-200 bg-white text-xs text-[#090D16] dark:border-white/[0.08] dark:bg-[#121417] dark:text-white sm:w-auto"
          >
            <BookOpen aria-hidden="true" className="size-3.5" />
            <span>View Rubric &amp; Rules</span>
          </Button>
          <Button
            size="sm"
            render={<Link href="/candidate/assessments" />}
            nativeButton={false}
            className="w-full gap-1.5 bg-[#D4621A] text-xs font-semibold text-[#18181B] hover:bg-[#B94F0B] dark:hover:bg-[#E47735] sm:w-auto"
          >
            <QrCode aria-hidden="true" className="size-3.5" />
            <span>Scan to Launch Mobile Exam</span>
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Button>
        </div>
      </section>

      <section
        aria-label="Candidate dashboard summary"
        className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 xl:grid-cols-4"
      >
        <KpiCard
          label="Active CV & Profile"
          value={
            isProfileError || isCVStatusUnavailable
              ? "Unavailable"
              : profile?.cvUrl
                ? cvStatus?.status === "COMPLETED"
                  ? "Verified"
                  : cvStatus?.status === "PENDING" ||
                      cvStatus?.status === "PROCESSING"
                    ? "Parsing"
                    : cvStatus?.status === "FAILED"
                      ? "Failed"
                      : "Uploaded"
                : "0% Ready"
          }
          detail={
            isProfileError || isCVStatusUnavailable
              ? "CV and profile status could not be loaded"
              : profile?.cvUrl
                ? "CV uploaded"
                : "Incomplete"
          }
          icon={FileCheck2}
        />
        <KpiCard
          label="Monthly GitHub Sync Quota"
          value={
            isSyncStatusError
              ? "Unavailable"
              : `${quotaUsed} / ${quotaTotal} Used`
          }
          detail={
            isSyncStatusError
              ? "Quota data could not be loaded"
              : "AST sync quota"
          }
          icon={GitBranch}
        />
        <KpiCard
          label="SkillGraph Demonstrations"
          value={
            isProfileError ? "Unavailable" : `${skillGraphCount} Verified`
          }
          detail={
            isProfileError
              ? "Skill data could not be loaded"
              : isProfileLoading
                ? "Loading verified skills"
                : skillGraphCount === 0
                  ? "No linked demonstrations"
                  : "Verified in your SkillGraph"
          }
          icon={CheckCircle2}
        />
        <KpiCard
          label="Active Applications"
          value={`${activeApplicationsCount} Positions`}
          detail={
            totalApplicationsCount === 0
              ? "No active applications"
              : `${totalApplicationsCount} total submitted`
          }
          icon={Briefcase}
        />
      </section>

      <section className="min-w-0 space-y-3 sm:space-y-5">
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-5">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#090D16] dark:text-white">
              Applications
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
              Follow each application from submission through its latest status.
            </p>
          </div>
          <div
            aria-label="Application counts"
            className="flex w-full max-w-sm items-center gap-1 rounded-lg border border-slate-200 bg-[#F8FAFC] p-1 dark:border-white/[0.08] dark:bg-[#0B0C0E]"
            role="group"
          >
            <span className="flex-1 rounded-md bg-white px-2 py-2 text-center text-xs font-semibold text-[#090D16] shadow-sm dark:bg-[#121417] dark:text-white">
              All{" "}
              <span className="ml-1 text-slate-500 dark:text-zinc-400">
                {totalApplicationsCount}
              </span>
            </span>
            <span className="flex-1 px-2 py-2 text-center text-xs font-medium text-slate-600 dark:text-zinc-400">
              Active <span className="ml-1">{activeApplicationsCount}</span>
            </span>
            <span className="flex-1 px-2 py-2 text-center text-xs font-medium text-slate-600 dark:text-zinc-400">
              Shortlisted <span className="ml-1">{interviewStageCount}</span>
            </span>
          </div>
        </div>
        {applicationsList.length > 0 ? (
          <div className={`${cardClassName} space-y-3`}>
            <ul className="divide-y divide-slate-200 dark:divide-white/[0.08]">
              {applicationsList.slice(0, 5).map((app) => (
                <li
                  key={app.id}
                  className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#090D16] dark:text-white">
                      {app.job.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      {app.job.company.name} · Applied{" "}
                      {new Date(app.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-mono text-xs font-bold text-[#D4621A]">
                      {Math.round(app.matchScore)}% Match
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-800 dark:bg-[#0B0C0E] dark:text-zinc-200">
                      {app.status.replaceAll("_", " ")}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex justify-end border-t border-slate-200 pt-3 dark:border-white/[0.08]">
              <Button
                size="sm"
                variant="outline"
                render={<Link href="/candidate/applications" />}
                nativeButton={false}
                className="gap-1.5 border-slate-200 bg-white text-xs text-[#090D16] dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:text-white"
              >
                <span>View all applications</span>
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Button>
            </div>
          </div>
        ) : (
          <div
            className={`${cardClassName} flex flex-col items-center text-center`}
          >
            <span className="flex size-10 items-center justify-center rounded-full border border-slate-200 bg-[#F8FAFC] text-slate-600 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:text-zinc-400">
              <Briefcase aria-hidden="true" className="size-5" />
            </span>
            <h3 className="mt-3 text-sm font-semibold text-[#090D16] dark:text-white">
              No active job applications yet — explore verified roles to apply
            </h3>
            <p className="mt-1 max-w-lg text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              Applications you submit will be listed here with their current
              status and next steps.
            </p>
            <Button
              size="sm"
              render={<Link href="/candidate/jobs" />}
              nativeButton={false}
              className="mt-4 gap-1.5 bg-[#D4621A] text-xs font-semibold text-[#18181B] hover:bg-[#B94F0B] dark:hover:bg-[#E47735]"
            >
              <span>Explore verified roles</span>
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Button>
          </div>
        )}
      </section>

      <section aria-labelledby="skillgraph-title" className={cardClassName}>
        <div className="flex min-w-0 items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/[0.08]">
          <div className="min-w-0">
            <h2
              id="skillgraph-title"
              className="text-sm font-bold text-[#090D16] dark:text-white"
            >
              Grounded SkillGraph Summary
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
              Skill evidence is populated from analyzed CV and repository data.
            </p>
          </div>
          <GitBranch
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-[#D4621A]"
          />
        </div>
        <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 sm:mt-5 sm:gap-5 xl:grid-cols-3">
          {isProfileError ? (
            <div
              role="status"
              className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:text-zinc-400"
            >
              SkillGraph data is unavailable.
            </div>
          ) : isProfileLoading ? (
            <div
              role="status"
              className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:text-zinc-400"
            >
              Loading verified skill evidence...
            </div>
          ) : verifiedSkills.length > 0 ? (
            verifiedSkills.slice(0, 3).map((skill) => {
              const score = Math.max(
                0,
                Math.min(100, Math.round(skill.overallScore)),
              );

              return (
                <article
                  key={skill.id}
                  className="min-w-0 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#0B0C0E]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="min-w-0 break-words text-xs font-semibold text-[#090D16] dark:text-white">
                      {skill.name}
                    </h3>
                    <span className="shrink-0 font-mono text-xs font-bold text-[#D4621A]">
                      {score}%
                    </span>
                  </div>
                  <div
                    aria-label={`${skill.name} evidence score: ${score} percent`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={score}
                    className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-[#252528]"
                    role="progressbar"
                  >
                    <span
                      className="block h-full rounded-full bg-[#D4621A]"
                      style={{ width: `${score}%` }}
                    />
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                    {skill.evidenceCount} verified{" "}
                    {skill.evidenceCount === 1 ? "source" : "sources"}
                    {skill.category ? ` · ${skill.category}` : ""}
                  </p>
                </article>
              );
            })
          ) : (
            <article className="min-w-0 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#090D16] dark:text-white">
                  Verified skill evidence
                </h3>
                <span className="font-mono text-xs font-bold text-[#D4621A]">
                  0%
                </span>
              </div>
              <div
                aria-label="SkillGraph evidence completeness: 0 percent"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={0}
                className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-[#252528]"
                role="progressbar"
              >
                <span className="block h-full w-0 rounded-full bg-[#D4621A]" />
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                No verified repository commits linked yet.
              </p>
            </article>
          )}
          <article className="flex min-w-0 items-start gap-2.5 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
            <Info
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-[#D4621A]"
            />
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-[#090D16] dark:text-white">
                AST Grounded Recommendation
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                Grounded recommendations will appear when analysis identifies
                evidence-based next steps.
              </p>
            </div>
          </article>
          <article className="flex min-w-0 items-start gap-2.5 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
            <ShieldCheck
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400"
            />
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-[#090D16] dark:text-white">
                TalentGraph Merit Guarantee
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                Payments never boost candidate SkillGraph scores, percentiles,
                or hiring rank.
              </p>
            </div>
          </article>
        </div>
      </section>

      <section
        aria-labelledby="assessment-station-title"
        className={cardClassName}
      >
        <div className="flex min-w-0 items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/[0.08]">
          <div className="min-w-0">
            <h2
              id="assessment-station-title"
              className="text-sm font-bold text-[#090D16] dark:text-white"
            >
              Mobile Assessment Station
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
              The timed assessment runs in the TalentGraph Mobile App.
            </p>
          </div>
          <Smartphone
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-[#D4621A]"
          />
        </div>
        <div className="mt-3 grid min-w-0 grid-cols-1 items-center gap-3 sm:mt-5 sm:gap-5 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col items-center rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-center dark:border-white/[0.08] dark:bg-[#0B0C0E] sm:p-5">
            <div className="flex size-36 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-slate-500 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-400 sm:size-44">
              <QrCode aria-hidden="true" className="size-12 text-[#D4621A]" />
              <span className="mt-2 text-xs font-medium">
                QR appears when assigned
              </span>
            </div>
            <p className="mt-3 text-xs font-medium text-[#090D16] dark:text-white">
              Exam slot:{" "}
              <span className="font-mono text-[#D4621A]">
                #EXAM-UNASSIGNED
              </span>
            </p>
          </div>
          <div className="flex min-w-0 flex-col gap-3 sm:gap-5">
            <div className="flex min-w-0 items-start gap-2.5 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
              <UserRound
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-[#D4621A]"
              />
              <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                Assessment invitations and launch instructions will appear
                here. The website does not run timed assessments.
              </p>
            </div>
            <form className="min-w-0 space-y-2" onSubmit={handleSendLink}>
              <label
                htmlFor="candidate-mobile-number"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400"
              >
                SMS Mobile App Magic Link
              </label>
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
                <input
                  id="candidate-mobile-number"
                  autoComplete="tel"
                  className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-[#090D16] placeholder:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4621A] dark:border-white/[0.08] dark:bg-[#121417] dark:text-white dark:placeholder:text-zinc-500"
                  onChange={(event) => {
                    setPhoneNumber(event.target.value);
                    setSendLinkMessage("");
                  }}
                  placeholder="+880 1XXX-XXXXXX"
                  type="tel"
                  value={phoneNumber}
                />
                <Button
                  type="submit"
                  variant="outline"
                  className="h-10 shrink-0 gap-1.5 border-slate-200 bg-white text-xs text-[#090D16] dark:border-white/[0.08] dark:bg-[#121417] dark:text-white"
                >
                  <Send aria-hidden="true" className="size-3.5" />
                  <span>Send Link</span>
                </Button>
              </div>
              <p
                aria-live="polite"
                className="min-h-4 text-xs text-slate-600 dark:text-zinc-400"
                role="status"
              >
                {sendLinkMessage}
              </p>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
