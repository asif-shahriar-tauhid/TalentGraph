"use client";

import { ArrowLeft, GitCompare, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useJobApplicants } from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import { UserAvatar } from "@/components/common/UserAvatar";
import type { RecruiterApplicantItem } from "@/types";

interface CandidateComparisonViewProps {
  jobId: string;
}

const panelClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#121417] sm:p-5";

function ComparisonSlot({
  slotNumber,
  applicant,
  allApplicants,
  selectedId,
  onSelect,
}: {
  slotNumber: 1 | 2;
  applicant?: RecruiterApplicantItem;
  allApplicants: RecruiterApplicantItem[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <article
      className={`${panelClass} ${
        slotNumber === 1 ? "border-[#F97316]" : ""
      } space-y-4`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold dark:bg-[#0B0C0E]">
          Slot {slotNumber}
        </span>
        <select
          aria-label={`Select candidate for Slot ${slotNumber}`}
          value={selectedId}
          onChange={(e) => onSelect(e.target.value)}
          className="min-h-9 max-w-[240px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#0B0C0E]"
        >
          <option value="">Choose candidate...</option>
          {allApplicants.map((a) => (
            <option key={a.id} value={a.id}>
              #{a.rank} {a.candidate.name} ({Math.round(a.matchScore)}%)
            </option>
          ))}
        </select>
      </div>

      {!applicant ? (
        <p className="py-8 text-center text-xs text-slate-500 dark:text-zinc-400">
          Select a ranked applicant above to compare.
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex min-w-0 items-center gap-3">
            <UserAvatar
              name={applicant.candidate.name}
              imageUrl={applicant.candidate.user.imageUrl}
              size="lg"
              shape="rounded"
            />
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-slate-900 dark:text-white">
                {applicant.candidate.name}
              </h2>
              <p className="truncate text-xs text-slate-600 dark:text-zinc-400">
                {applicant.candidate.headline || applicant.candidate.user.email}
              </p>
            </div>
          </div>

          <div className="flex items-baseline justify-between rounded-lg bg-slate-50 p-3 dark:bg-[#0B0C0E]">
            <span className="text-xs text-slate-600 dark:text-zinc-400">
              Deterministic Match
            </span>
            <span className="font-mono text-2xl font-bold text-[#F97316]">
              {Math.round(applicant.matchScore)}%
            </span>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase text-slate-500">
              Skill Contributions
            </h3>
            {applicant.perSkillBreakdown.map((skill) => (
              <div
                key={skill.skillId}
                className="flex items-center justify-between rounded border border-slate-200 px-3 py-2 text-xs dark:border-white/10"
              >
                <span className="font-medium">
                  {skill.skillName}{" "}
                  <span className="text-slate-500 dark:text-zinc-400">
                    ({skill.weight}%)
                  </span>
                </span>
                <span className="font-mono">
                  Score {Math.round(skill.candidateScore)} (+
                  {skill.contribution.toFixed(1)})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}

export default function CandidateComparisonView({
  jobId,
}: CandidateComparisonViewProps) {
  const { user } = useAuth();
  const { data: res, isLoading } = useJobApplicants(
    jobId,
    { limit: 50 },
    Boolean(user && jobId),
  );
  const applicants = useMemo(
    () => res?.data?.applicants ?? [],
    [res?.data?.applicants],
  );
  const [slot1Override, setSlot1Override] = useState("");
  const [slot2Override, setSlot2Override] = useState("");

  const slot1Id = slot1Override || applicants[0]?.id || "";
  const slot2Id = slot2Override || applicants[1]?.id || "";

  const slot1Applicant = applicants.find((a) => a.id === slot1Id);
  const slot2Applicant = applicants.find((a) => a.id === slot2Id);

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/10">
        <div>
          <Link
            href={`/recruiter/jobs/${jobId}/applicants`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#F97316] dark:text-zinc-400"
          >
            <ArrowLeft className="size-3.5" />
            Back to Ranked Applicants
          </Link>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold text-[#090D16] dark:text-white">
            <GitCompare className="size-5 text-[#F97316]" />
            Side-by-Side Candidate Comparison
            {res?.data?.job?.title ? ` — ${res.data.job.title}` : ""}
          </h1>
        </div>
      </header>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-600 dark:text-zinc-400">
          <LoaderCircle className="size-5 animate-spin text-[#F97316]" />
          Loading applicants...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <ComparisonSlot
            slotNumber={1}
            applicant={slot1Applicant}
            allApplicants={applicants}
            selectedId={slot1Id}
            onSelect={setSlot1Override}
          />
          <ComparisonSlot
            slotNumber={2}
            applicant={slot2Applicant}
            allApplicants={applicants}
            selectedId={slot2Id}
            onSelect={setSlot2Override}
          />
        </div>
      )}
    </div>
  );
}
