"use client";

import {
  ArrowLeft,
  Calculator,
  Download,
  ExternalLink,
  FileText,
  GitBranch,
  Info,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { downloadApplicationCv, openApplicationCv } from "@/api/application.api";
import { UserAvatar } from "@/components/common/UserAvatar";
import { gooeyToast } from "@/components/ui/goey-toaster";
import {
  useRecruiterApplicationById,
  useUpdateApplicationStatus,
} from "@/hooks";
import { getApiErrorMessage } from "@/hooks/hookUtils";
import { useAuth } from "@/providers/authProvider";
import type { RecruiterPipelineStatus } from "@/types";
import {
  CandidateIntegrityBadge,
  CandidateIntegrityHistoryPanel,
} from "./CandidateIntegrityComponents";

interface CandidateEvaluationViewProps {
  jobId?: string;
  candidateId?: string;
}

const panelClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#121417] sm:p-5";

export default function CandidateEvaluationView({
  jobId,
  candidateId,
}: CandidateEvaluationViewProps) {
  const { user } = useAuth();
  const applicationId = candidateId || "";
  const { data: appRes, isLoading, isError } = useRecruiterApplicationById(
    applicationId || null,
    Boolean(user && applicationId),
  );
  const { mutate: updateStatus, isPending: isUpdating } =
    useUpdateApplicationStatus();
  const [cvAction, setCvAction] = useState<"preview" | "download" | null>(null);

  const detail = appRes?.data;
  const effectiveJobId = jobId || detail?.jobId;
  const hasIntegrityIncidents =
    (detail?.integrityHistory?.incidents.length ?? 0) > 0;

  const handleCvAction = async (mode: "preview" | "download") => {
    if (!detail) return;
    setCvAction(mode);
    try {
      if (mode === "preview") {
        await openApplicationCv("recruiter", detail.id);
      } else {
        await downloadApplicationCv("recruiter", detail.id);
      }
    } catch (error) {
      gooeyToast.error("CV Access Failed", {
        description: getApiErrorMessage(error, "Could not load submitted CV."),
      });
    } finally {
      setCvAction(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-slate-600 dark:text-zinc-400">
        <LoaderCircle className="size-5 animate-spin text-[#F97316]" />
        Loading candidate evaluation dossier...
      </div>
    );
  }

  if (isError || !detail) {
    return (
      <div className={panelClass}>
        <p className="text-sm font-semibold text-red-600 dark:text-red-400">
          Application dossier could not be loaded.
        </p>
        <Link
          href={
            effectiveJobId
              ? `/recruiter/jobs/${effectiveJobId}/applicants`
              : "/recruiter/applicants"
          }
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#F97316] hover:underline"
        >
          <ArrowLeft className="size-3.5" />
          Back to Applicants
        </Link>
      </div>
    );
  }

  const pipelineButtons: Array<{
    status: RecruiterPipelineStatus;
    label: string;
  }> = [
    { status: "UNDER_REVIEW", label: "Under Review" },
    { status: "SHORTLISTED", label: "Shortlist" },
    { status: "INTERVIEW", label: "Interview" },
    { status: "REJECTED", label: "Reject" },
  ];

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-4 dark:border-white/[0.08] lg:flex-row lg:items-center lg:justify-between">
        <div>
          <Link
            href={
              effectiveJobId
                ? `/recruiter/jobs/${effectiveJobId}/applicants`
                : "/recruiter/applicants"
            }
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#F97316] dark:text-zinc-400"
          >
            <ArrowLeft className="size-3.5" />
            Back to Ranked Applicants
          </Link>
          <div className="mt-2 flex min-w-0 items-center gap-3.5">
            <UserAvatar
              name={detail.candidate.name}
              imageUrl={detail.candidate.user.imageUrl}
              size="xl"
              shape="rounded"
              className="size-14"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-[#090D16] dark:text-white">
                  {detail.candidate.name}
                </h1>
                <CandidateIntegrityBadge
                  context="platform"
                  summary={detail.integrityHistory?.summary}
                />
              </div>
              <p className="text-sm text-slate-600 dark:text-zinc-400">
                {detail.candidate.headline || detail.candidate.user.email} ·{" "}
                {detail.job.title}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pipelineButtons.map((btn) => (
            <button
              key={btn.status}
              type="button"
              disabled={isUpdating || detail.status === btn.status}
              onClick={() =>
                updateStatus({
                  applicationId: detail.id,
                  status: btn.status,
                })
              }
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                detail.status === btn.status
                  ? "bg-[#F97316] text-[#18181B]"
                  : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:bg-[#171A1F] dark:text-white dark:hover:bg-[#1F242D]"
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <article className={panelClass}>
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-zinc-400">
            <span>Deterministic Match Score</span>
            <Calculator className="size-4 text-[#F97316]" />
          </div>
          <p className="mt-2 font-mono text-3xl font-bold text-[#090D16] dark:text-white">
            {Math.round(detail.matchScore)}%
          </p>
        </article>
        <article className={panelClass}>
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-zinc-400">
            <span>Verified Skills With Evidence</span>
            <ShieldCheck className="size-4 text-emerald-500" />
          </div>
          <p className="mt-2 font-mono text-3xl font-bold text-[#090D16] dark:text-white">
            {detail.candidate.skills.length}
          </p>
        </article>
        <article className={panelClass}>
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-zinc-400">
            <span>Immutable CV Snapshot</span>
            <FileText className="size-4 text-sky-500" />
          </div>
          {detail.cvSnapshotUrl ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={cvAction !== null}
                onClick={() => handleCvAction("preview")}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-[#171A1F] dark:text-white dark:hover:bg-[#1F242D]"
              >
                {cvAction === "preview" ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : (
                  <FileText className="size-3.5 text-[#F97316]" />
                )}
                Preview CV
              </button>
              <button
                type="button"
                disabled={cvAction !== null}
                onClick={() => handleCvAction("download")}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3 py-1.5 text-xs font-bold text-[#18181B] transition-colors hover:bg-[#EA580C] disabled:opacity-50"
              >
                {cvAction === "download" ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : (
                  <Download className="size-3.5" />
                )}
                Download CV
              </button>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500 dark:text-zinc-400">
              No CV snapshot attached
            </p>
          )}
        </article>
      </section>

      {hasIntegrityIncidents && (
        <CandidateIntegrityHistoryPanel
          emptyMessage="No assessment integrity flags or violations on record for this candidate."
          history={detail.integrityHistory}
          subtitle="Flags, confirmed violations, and proctoring evidence across all assessments on TalentGraph"
          title="Platform-Wide Assessment Integrity History"
        />
      )}

      <section className={`${panelClass} space-y-3`}>
        <h2 className="text-base font-bold">Per-Skill Weighted Breakdown</h2>
        <div className="space-y-2.5">
          {detail.perSkillBreakdown.map((item) => (
            <div
              key={item.skillId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-[#0B0C0E]"
            >
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  {item.skillName} ({item.weight}% weight)
                </p>
                <p className="text-slate-600 dark:text-zinc-400">
                  Score: {Math.round(item.candidateScore)} / 100 ·{" "}
                  {item.evidenceCount}{" "}
                  {item.evidenceCount === 1 ? "evidence item" : "evidence items"}{" "}
                  · {item.status === "UNVERIFIED" ? "Unverified" : "Verified"}
                </p>
              </div>
              <span className="font-mono font-bold text-[#F97316]">
                +{item.contribution.toFixed(1)} /{" "}
                {item.maxContribution.toFixed(1)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {!hasIntegrityIncidents && (
        <CandidateIntegrityHistoryPanel
          emptyMessage="No assessment integrity flags or violations on record for this candidate."
          history={detail.integrityHistory}
          subtitle="Flags, confirmed violations, and proctoring evidence across all assessments on TalentGraph"
          title="Platform-Wide Assessment Integrity History"
        />
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className={`${panelClass} space-y-3`}>
          <h2 className="text-base font-bold">
            Verified SkillGraph Evidence Provenance
          </h2>
          {detail.candidate.skills.length === 0 ? (
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              No verified skill evidence linked yet.
            </p>
          ) : (
            <div className="space-y-3">
              {detail.candidate.skills.map((cs) => (
                <div
                  key={cs.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#0B0C0E]"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold">{cs.skill.name}</span>
                    <span className="font-mono text-xs font-bold text-[#F97316]">
                      {Math.round(cs.overallScore)} / 100
                    </span>
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-zinc-400">
                    {cs.evidence.map((ev) => (
                      <li
                        key={ev.id}
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="min-w-0 flex-1">
                          [{ev.type}] {ev.description}
                        </span>
                        {ev.sourceUrl && (
                          <a
                            href={ev.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#F97316] hover:underline"
                          >
                            Source <ExternalLink className="size-3" />
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={`${panelClass} space-y-4`}>
          <h2 className="text-base font-bold">Selected GitHub Repositories</h2>
          {detail.candidate.githubRepos.length === 0 ? (
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              No GitHub repositories selected by this candidate.
            </p>
          ) : (
            <ul className="space-y-2">
              {detail.candidate.githubRepos.map((repo) => (
                <li
                  key={repo.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-[#0B0C0E]"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <GitBranch className="size-4 shrink-0 text-[#F97316]" />
                    <span className="truncate font-semibold">
                      {repo.repoName}
                    </span>
                  </div>
                  <a
                    href={repo.repoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 text-[#F97316] hover:underline"
                  >
                    Repo <ExternalLink className="size-3" />
                  </a>
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-400">
            <Info className="mt-0.5 size-4 shrink-0 text-sky-500" />
            <span>
              Interactive AI GraphRAG Q&amp;A probes and panel consensus voting
              are unavailable (no dedicated recruiter AI-probe endpoint exists).
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
