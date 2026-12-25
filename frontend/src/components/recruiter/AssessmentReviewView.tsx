"use client";

import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Clock3,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  Flag,
  Gavel,
  History,
  LoaderCircle,
  Maximize2,
  Mic,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  useCreateRecruiterIntegrityFlag,
  useDeleteRecruiterIntegrityFlag,
  usePublishAttemptScore,
  useRecruiterAttemptDetail,
  useReviewAttemptIntegrity,
} from "@/hooks";
import { getApiErrorMessage } from "@/hooks/hookUtils";
import type {
  AttemptStatus,
  CreateRecruiterIntegrityFlagPayload,
  IntegrityReviewVerdict,
  RecruiterAttemptDetail,
  RecruiterAttemptSnapshot,
  RecruiterIntegrityFlagItem,
  RecruiterQuestionBreakdownItem,
} from "@/types";
import {
  CandidateIntegrityBadge,
  CandidateIntegrityHistoryPanel,
} from "./CandidateIntegrityComponents";

interface AssessmentReviewViewProps {
  attemptId?: string;
  assessmentId?: string;
  templateId?: string;
}

type ReviewVerdictChoice = Exclude<IntegrityReviewVerdict, "PENDING">;

type FlagTypeOption = {
  value: string;
  label: string;
};

const FLAG_TYPE_OPTIONS: FlagTypeOption[] = [
  { value: "SUSPICIOUS_SNAPSHOT", label: "Suspicious Snapshot" },
  { value: "MULTIPLE_FACES", label: "Multiple Faces Detected" },
  { value: "LOOKING_AWAY", label: "Looking Away Repeatedly" },
  { value: "SUSPICIOUS_AUDIO", label: "Suspicious Audio" },
  { value: "BACKGROUND_VOICE", label: "Background Voice Detected" },
  { value: "TAB_OR_APP_SWITCH", label: "Tab or App Switch" },
  { value: "OTHER", label: "Other Integrity Concern" },
];

const FLAG_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  FLAG_TYPE_OPTIONS.map((option) => [option.value, option.label]),
);

const panelClass =
  "min-w-0 rounded-[12px] border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417] p-5";
const subSurfaceClass =
  "rounded-[8px] border border-slate-200 bg-[#F8FAFC] dark:border-white/[0.08] dark:bg-[#161619]";

const ATTEMPT_STATUS_BADGES: Record<AttemptStatus, string> = {
  STARTED:
    "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-300",
  COMPLETED:
    "border-amber-300/80 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200",
  REVIEWED:
    "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]",
};

const VERDICT_BADGES: Record<
  IntegrityReviewVerdict,
  { label: string; className: string }
> = {
  PENDING: {
    label: "Pending Review",
    className:
      "border-amber-300/80 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200",
  },
  NO_VIOLATION: {
    label: "No Violation",
    className:
      "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]",
  },
  CONFIRMED_VIOLATION: {
    label: "Confirmed Violation",
    className:
      "border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300",
  },
};

function formatElapsedMmSs(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return "00:00";
  }
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return "—";
  }
  const total = Math.round(seconds);
  if (total >= 3600) {
    const hours = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    return `${hours}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  }
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatTimeShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

function computeElapsedSessionSecs(
  startedAt: string,
  completedAt: string | null,
): number | null {
  if (!completedAt) return null;
  const startedMs = new Date(startedAt).getTime();
  const completedMs = new Date(completedAt).getTime();
  if (!Number.isFinite(startedMs) || !Number.isFinite(completedMs)) {
    return null;
  }
  return Math.max(0, Math.round((completedMs - startedMs) / 1000));
}

function formatFlagType(type: string): string {
  return (
    FLAG_TYPE_LABELS[type] ??
    type
      .split("_")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(" ")
  );
}

function getQuestionOutcome(question: RecruiterQuestionBreakdownItem): {
  label: string;
  badgeClass: string;
  tone: "correct" | "partial" | "incorrect" | "unanswered";
} {
  if (!question.answered) {
    return {
      label: "Not Answered",
      badgeClass:
        "border-slate-200 bg-white text-slate-600 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#A1A1AA]",
      tone: "unanswered",
    };
  }
  if (question.maxMarks > 0 && question.score >= question.maxMarks) {
    return {
      label: "Correct",
      badgeClass:
        "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]",
      tone: "correct",
    };
  }
  if (question.score > 0) {
    return {
      label: "Partial Marks",
      badgeClass:
        "border-amber-300/80 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200",
      tone: "partial",
    };
  }
  return {
    label: "Incorrect",
    badgeClass:
      "border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300",
    tone: "incorrect",
  };
}

function exportAssessmentCsv(detail: RecruiterAttemptDetail) {
  const scorePct =
    detail.maxPossibleScore > 0
      ? Math.round((detail.totalScore / detail.maxPossibleScore) * 100)
      : 0;
  const elapsedSecs = computeElapsedSessionSecs(
    detail.startedAt,
    detail.completedAt,
  );

  const rows: string[][] = [
    ["Attempt ID", detail.attemptId],
    ["Candidate Name", detail.candidate.name],
    ["Candidate Email", detail.candidate.email],
    ["Candidate Headline", detail.candidate.headline || "—"],
    ["Job Title", detail.job.title],
    ["Attempt Status", detail.status],
    [
      "Score",
      `${detail.totalScore} / ${detail.maxPossibleScore} (${scorePct}%)`,
    ],
    ["Score Visibility", detail.isScorePublished ? "Published" : "Hidden"],
    ["Review Verdict", VERDICT_BADGES[detail.reviewVerdict].label],
    ["Review Notes", detail.reviewReason ?? "—"],
    ["Started At", formatDateTime(detail.startedAt)],
    ["Completed At", formatDateTime(detail.completedAt)],
    ["Session Duration", formatDuration(elapsedSecs)],
    [],
    [
      "Question #",
      "Question",
      "Score",
      "Max Marks",
      "Outcome",
      "Selected Answer",
      "Time Taken",
      "Time Limit",
    ],
    ...detail.questionBreakdown.map((question, index) => [
      `Q${index + 1}`,
      question.text,
      String(question.score),
      String(question.maxMarks),
      getQuestionOutcome(question).label,
      question.selectedOptionText ?? "Not answered",
      formatDuration(question.timeTakenSecs),
      formatDuration(question.timeLimitSecs),
    ]),
    [],
    [
      "Flag ID",
      "Type",
      "Description",
      "Attribution",
      "Timestamp",
      "Snapshot ID",
      "Audio Snapshot ID",
    ],
    ...detail.proctoring.integrityFlags.map((flag) => [
      flag.id,
      formatFlagType(flag.type),
      flag.description,
      flag.flaggedBy ? `Flagged by ${flag.flaggedBy.name}` : "Proctoring System",
      formatDateTime(flag.timestamp),
      flag.snapshotId ?? "",
      flag.audioSnapshotId ?? "",
    ]),
  ];

  const contents = rows
    .map((row) =>
      row.map((value) => `"${(value ?? "").replaceAll('"', '""')}"`).join(","),
    )
    .join("\r\n");

  const url = URL.createObjectURL(
    new Blob(["\uFEFF", contents], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `assessment-review-${detail.attemptId}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

interface AuditTimelineEvent {
  id: string;
  sortMs: number;
  time: string;
  title: string;
  detail: string;
  status: "neutral" | "verified" | "action";
}

function buildAuditTimeline(detail: RecruiterAttemptDetail): AuditTimelineEvent[] {
  const events: AuditTimelineEvent[] = [];

  const pushEvent = (
    id: string,
    iso: string | null | undefined,
    title: string,
    detailText: string,
    status: AuditTimelineEvent["status"],
  ) => {
    if (!iso) return;
    const ms = new Date(iso).getTime();
    if (!Number.isFinite(ms)) return;
    events.push({
      id,
      sortMs: ms,
      time: formatTimeShort(iso),
      title,
      detail: detailText,
      status,
    });
  };

  pushEvent(
    "started",
    detail.startedAt,
    "Assessment Session Started",
    `${detail.candidate.name} started ${detail.job.title} assessment.`,
    "neutral",
  );

  detail.proctoring.integrityFlags.forEach((flag) => {
    const actor = flag.flaggedBy
      ? `Flagged by ${flag.flaggedBy.name}`
      : "Proctoring System";
    pushEvent(
      `flag-${flag.id}`,
      flag.timestamp,
      `${formatFlagType(flag.type)} (${actor})`,
      flag.description,
      "action",
    );
  });

  pushEvent(
    "completed",
    detail.completedAt,
    "Assessment Submitted",
    `Auto-graded ${detail.totalScore} / ${detail.maxPossibleScore} pts across ${detail.questionBreakdown.length} questions.`,
    "verified",
  );

  if (detail.reviewVerdict !== "PENDING") {
    pushEvent(
      "reviewed",
      detail.reviewedAt,
      `Human Verdict: ${VERDICT_BADGES[detail.reviewVerdict].label}`,
      detail.reviewReason || "Recruiter integrity review recorded.",
      detail.reviewVerdict === "CONFIRMED_VIOLATION" ? "action" : "verified",
    );
  }

  if (detail.isScorePublished) {
    pushEvent(
      "score-published",
      detail.scorePublishedAt,
      "Score Published to Candidate",
      `Candidate can now view ${detail.totalScore} / ${detail.maxPossibleScore}.`,
      "verified",
    );
  }

  return events.sort((a, b) => a.sortMs - b.sortMs);
}

export default function AssessmentReviewView({
  attemptId,
  assessmentId,
  templateId,
}: AssessmentReviewViewProps) {
  const effectiveAttemptId = attemptId ?? assessmentId ?? null;
  const backHref = templateId
    ? `/recruiter/assessments?templateId=${encodeURIComponent(templateId)}`
    : "/recruiter/assessments";

  const attemptQuery = useRecruiterAttemptDetail(effectiveAttemptId);
  const publishMutation = usePublishAttemptScore();
  const createFlagMutation = useCreateRecruiterIntegrityFlag();
  const deleteFlagMutation = useDeleteRecruiterIntegrityFlag();
  const reviewMutation = useReviewAttemptIntegrity();

  const detail = attemptQuery.data?.data ?? null;

  const [query, setQuery] = useState("");
  const [showPolicyNote, setShowPolicyNote] = useState(false);

  // Draft state avoids syncing server props inside useEffect.
  const [draftVerdict, setDraftVerdict] = useState<ReviewVerdictChoice | null>(
    null,
  );
  const [draftNotes, setDraftNotes] = useState<string | null>(null);

  const [lightboxSnapshot, setLightboxSnapshot] =
    useState<RecruiterAttemptSnapshot | null>(null);

  const [flagModalOpen, setFlagModalOpen] = useState(false);
  const [flagType, setFlagType] = useState("TAB_OR_APP_SWITCH");
  const [flagDescription, setFlagDescription] = useState("");
  const [flagSnapshotId, setFlagSnapshotId] = useState("");
  const [flagAudioSnapshotId, setFlagAudioSnapshotId] = useState("");

  const [deletingFlagId, setDeletingFlagId] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!lightboxSnapshot && !flagModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (lightboxSnapshot) {
        setLightboxSnapshot(null);
      } else if (flagModalOpen && !createFlagMutation.isPending) {
        setFlagModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxSnapshot, flagModalOpen, createFlagMutation.isPending]);

  const snapshots = useMemo(
    () => detail?.proctoring.snapshots ?? [],
    [detail?.proctoring.snapshots],
  );
  const audioSnapshots = useMemo(
    () => detail?.proctoring.audioSnapshots ?? [],
    [detail?.proctoring.audioSnapshots],
  );
  const integrityFlags = useMemo(
    () => detail?.proctoring.integrityFlags ?? [],
    [detail?.proctoring.integrityFlags],
  );

  const hasCurrentAttemptFlags = integrityFlags.length > 0;
  const savedVerdict: ReviewVerdictChoice | null =
    detail && detail.reviewVerdict !== "PENDING" ? detail.reviewVerdict : null;
  const rawSelectedVerdict = draftVerdict ?? savedVerdict;
  const selectedVerdict: ReviewVerdictChoice | null =
    rawSelectedVerdict === "CONFIRMED_VIOLATION" && !hasCurrentAttemptFlags
      ? null
      : rawSelectedVerdict;
  const reviewerNotes = draftNotes ?? detail?.reviewReason ?? "";

  const flagCountBySnapshotId = useMemo(() => {
    const map = new Map<string, number>();
    for (const flag of integrityFlags) {
      if (flag.snapshotId) {
        map.set(flag.snapshotId, (map.get(flag.snapshotId) ?? 0) + 1);
      }
    }
    return map;
  }, [integrityFlags]);

  const flagCountByAudioId = useMemo(() => {
    const map = new Map<string, number>();
    for (const flag of integrityFlags) {
      if (flag.audioSnapshotId) {
        map.set(
          flag.audioSnapshotId,
          (map.get(flag.audioSnapshotId) ?? 0) + 1,
        );
      }
    }
    return map;
  }, [integrityFlags]);

  const snapshotIndexById = useMemo(() => {
    const map = new Map<string, number>();
    snapshots.forEach((snap, index) => map.set(snap.id, index + 1));
    return map;
  }, [snapshots]);

  const audioIndexById = useMemo(() => {
    const map = new Map<string, number>();
    audioSnapshots.forEach((clip, index) => map.set(clip.id, index + 1));
    return map;
  }, [audioSnapshots]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredQuestions = useMemo(() => {
    const list = detail?.questionBreakdown ?? [];
    if (!normalizedQuery) return list;
    return list.filter((question, index) =>
      [
        `q${index + 1}`,
        question.text,
        question.selectedOptionText ?? "not answered",
        getQuestionOutcome(question).label,
      ].some((value) => value.toLowerCase().includes(normalizedQuery)),
    );
  }, [detail?.questionBreakdown, normalizedQuery]);

  const filteredFlags = useMemo(() => {
    if (!normalizedQuery) return integrityFlags;
    return integrityFlags.filter((flag) =>
      [
        flag.type,
        formatFlagType(flag.type),
        flag.description,
        flag.flaggedBy?.name ?? "proctoring system",
      ].some((value) => value.toLowerCase().includes(normalizedQuery)),
    );
  }, [integrityFlags, normalizedQuery]);

  const timelineEvents = useMemo(() => {
    if (!detail) return [];
    return buildAuditTimeline(detail);
  }, [detail]);

  const filteredTimelineEvents = useMemo(() => {
    if (!normalizedQuery) return timelineEvents;
    return timelineEvents.filter((event) =>
      [event.time, event.title, event.detail].some((value) =>
        value.toLowerCase().includes(normalizedQuery),
      ),
    );
  }, [timelineEvents, normalizedQuery]);

  const openFlagComposer = (options?: {
    snapshotId?: string;
    audioSnapshotId?: string;
  }) => {
    const nextSnapshotId = options?.snapshotId ?? "";
    const nextAudioId = options?.audioSnapshotId ?? "";
    setFlagSnapshotId(nextSnapshotId);
    setFlagAudioSnapshotId(nextAudioId);
    setFlagDescription("");
    if (nextSnapshotId) {
      setFlagType("SUSPICIOUS_SNAPSHOT");
    } else if (nextAudioId) {
      setFlagType("SUSPICIOUS_AUDIO");
    } else {
      setFlagType("TAB_OR_APP_SWITCH");
    }
    setFlagModalOpen(true);
  };

  const handleSubmitFlag = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detail) return;
    const trimmedDescription = flagDescription.trim();
    if (trimmedDescription.length < 2) return;

    const payload: CreateRecruiterIntegrityFlagPayload = {
      type: flagType,
      description: trimmedDescription,
    };
    if (flagSnapshotId) {
      payload.snapshotId = flagSnapshotId;
    }
    if (flagAudioSnapshotId) {
      payload.audioSnapshotId = flagAudioSnapshotId;
    }

    createFlagMutation.mutate(
      { attemptId: detail.attemptId, payload },
      {
        onSuccess: () => {
          setFlagModalOpen(false);
          setFlagDescription("");
          setFlagSnapshotId("");
          setFlagAudioSnapshotId("");
        },
      },
    );
  };

  const handleDeleteFlag = (flag: RecruiterIntegrityFlagItem) => {
    if (!detail || !flag.flaggedBy) return;
    if (
      detail.reviewVerdict === "CONFIRMED_VIOLATION" &&
      integrityFlags.length <= 1
    ) {
      return;
    }
    const remainingFlagsAfterDelete = integrityFlags.length - 1;
    setDeletingFlagId(flag.id);
    deleteFlagMutation.mutate(
      { attemptId: detail.attemptId, flagId: flag.id },
      {
        onSuccess: () => {
          if (
            remainingFlagsAfterDelete <= 0 &&
            draftVerdict === "CONFIRMED_VIOLATION"
          ) {
            setDraftVerdict(null);
          }
        },
        onSettled: () => {
          setDeletingFlagId((current) => (current === flag.id ? null : current));
        },
      },
    );
  };

  const handleSubmitReview = () => {
    if (!detail || !selectedVerdict) return;
    if (
      selectedVerdict === "CONFIRMED_VIOLATION" &&
      !hasCurrentAttemptFlags
    ) {
      return;
    }
    const trimmedNotes = reviewerNotes.trim();
    if (trimmedNotes.length < 2 || detail.status === "STARTED") return;

    reviewMutation.mutate(
      {
        attemptId: detail.attemptId,
        payload: {
          reviewVerdict: selectedVerdict,
          reviewReason: trimmedNotes,
        },
      },
      {
        onSuccess: () => {
          setDraftVerdict(null);
          setDraftNotes(null);
        },
      },
    );
  };

  const selectedModalSnapshot = useMemo(
    () => snapshots.find((item) => item.id === flagSnapshotId) ?? null,
    [snapshots, flagSnapshotId],
  );

  const selectedModalAudio = useMemo(
    () => audioSnapshots.find((item) => item.id === flagAudioSnapshotId) ?? null,
    [audioSnapshots, flagAudioSnapshotId],
  );

  if (attemptQuery.isPending) {
    return (
      <div className="min-w-0 w-full overflow-x-clip text-slate-700 dark:text-[#D4D4D8]">
        <header className="mb-6 rounded-xl border border-slate-200 bg-white px-4 py-4 dark:border-white/[0.08] dark:bg-[#121417] sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-2">
              <div className="h-3.5 w-52 animate-pulse rounded bg-slate-200 dark:bg-[#222227]" />
              <div className="h-7 w-72 animate-pulse rounded bg-slate-200 dark:bg-[#222227]" />
              <div className="h-3.5 w-80 max-w-full animate-pulse rounded bg-slate-200 dark:bg-[#222227]" />
            </div>
            <Link
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:hover:bg-[#202024]"
              href={backHref}
            >
              <ArrowLeft aria-hidden="true" className="size-3.5" />
              Back to Assessments
            </Link>
          </div>
        </header>

        <div className="mx-auto flex w-full min-w-0 max-w-[1440px] flex-col gap-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                className="h-32 animate-pulse rounded-[12px] border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]"
                key={index}
              />
            ))}
          </div>
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
            <div className="flex flex-col gap-6 xl:col-span-8">
              <div className="h-44 animate-pulse rounded-[12px] border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]" />
              <div className="h-72 animate-pulse rounded-[12px] border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]" />
            </div>
            <div className="flex flex-col gap-6 xl:col-span-4">
              <div className="h-96 animate-pulse rounded-[12px] border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!effectiveAttemptId || attemptQuery.isError || !detail) {
    const errorMessage = !effectiveAttemptId
      ? "No assessment attempt ID was provided in the route."
      : getApiErrorMessage(
          attemptQuery.error,
          "We could not load this assessment attempt.",
        );

    return (
      <div className="min-w-0 w-full overflow-x-clip text-slate-700 dark:text-[#D4D4D8]">
        <div className="mx-auto flex w-full min-w-0 max-w-[1440px] flex-col gap-6">
          <section className={panelClass}>
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <span className="flex size-12 items-center justify-center rounded-xl border border-red-300 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300">
                <ShieldAlert aria-hidden="true" className="size-6" />
              </span>
              <h1 className="text-lg font-bold text-[#090D16] dark:text-white">
                Assessment Attempt Unavailable
              </h1>
              <p className="max-w-md text-xs leading-relaxed text-slate-600 dark:text-[#A1A1AA]">
                {errorMessage}
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
                <Link
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] bg-[#F97316] px-3.5 py-2 text-xs font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04]"
                  href={backHref}
                >
                  <ArrowLeft aria-hidden="true" className="size-3.5" />
                  Back to Assessments
                </Link>
                {effectiveAttemptId && (
                  <button
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-xs font-medium text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:hover:bg-[#202024]"
                    onClick={() => attemptQuery.refetch()}
                    type="button"
                  >
                    <RefreshCw aria-hidden="true" className="size-3.5" />
                    Retry
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

  const scorePct =
    detail.maxPossibleScore > 0
      ? Math.round((detail.totalScore / detail.maxPossibleScore) * 100)
      : 0;
  const questionsAnswered = detail.questionBreakdown.filter(
    (question) => question.answered,
  ).length;
  const elapsedSessionSecs = computeElapsedSessionSecs(
    detail.startedAt,
    detail.completedAt,
  );

  const proctoringStatusBadge =
    integrityFlags.length > 0
      ? {
          label: "Flagged",
          className:
            "border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300",
        }
      : detail.reviewVerdict !== "PENDING"
        ? {
            label: "Reviewed",
            className:
              "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]",
          }
        : detail.status === "COMPLETED"
          ? {
              label: "Action Required",
              className:
                "border-amber-300/80 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200",
            }
          : {
              label: "Clean",
              className:
                "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]",
            };

  const candidateInitials = detail.candidate.name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const verdictBadge = VERDICT_BADGES[detail.reviewVerdict];
  const isAttemptInProgress = detail.status === "STARTED";
  const endsAtMs = detail.endsAt ? new Date(detail.endsAt).getTime() : null;
  const isWindowStillOpen = Boolean(
    endsAtMs !== null && Number.isFinite(endsAtMs) && nowMs < endsAtMs,
  );
  const isPublishBlockedByWindow = !detail.isScorePublished && isWindowStillOpen;
  const crossIntegrity = detail.crossAssessmentIntegrity;
  const crossSummary = crossIntegrity?.summary;
  const hasCrossAssessmentAlert = Boolean(
    crossSummary &&
      (crossSummary.totalFlags > 0 || crossSummary.confirmedViolations > 0),
  );
  const hasConfirmedCrossViolation =
    (crossSummary?.confirmedViolations ?? 0) > 0;

  return (
    <div className="min-w-0 w-full overflow-x-clip text-slate-700 dark:text-[#D4D4D8]">
      <header className="mb-6 rounded-xl border border-slate-200 bg-white px-4 py-4 dark:border-white/[0.08] dark:bg-[#121417] sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <nav
              aria-label="Breadcrumb"
              className="flex flex-wrap items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-[#71717A]"
            >
              <span>Recruiter</span>
              <span aria-hidden="true">/</span>
              <Link
                className="transition-colors hover:text-[#090D16] dark:hover:text-white"
                href={backHref}
              >
                Assessments
              </Link>
              <span aria-hidden="true">/</span>
              <span
                className="text-[#090D16] dark:text-white"
                title={detail.attemptId}
              >
                #{detail.attemptId.slice(0, 8)}
              </span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-[#D4621A] dark:text-[#F97316]">
                Review
              </span>
            </nav>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
              Assessment Review &amp; Snapshot Audit
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#A1A1AA]">
              Human-in-the-loop integrity review for candidate responses and
              proctored sandbox submissions.
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            <Link
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:hover:bg-[#202024]"
              href={backHref}
            >
              <ArrowLeft aria-hidden="true" className="size-3.5" />
              Back to Assessments
            </Link>
            <label className="relative w-full min-w-0 sm:w-64">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-[#71717A]">
                <Activity aria-hidden="true" className="size-4" />
              </span>
              <input
                aria-label="Filter telemetry or query"
                className="min-h-9 w-full rounded-[8px] border border-slate-200 bg-[#F8FAFC] py-1.5 pl-9 pr-3 text-xs text-[#090D16] placeholder:text-slate-500 transition-colors focus:border-[#F97316] focus:outline-none dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:placeholder:text-[#71717A]"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Filter questions, flags, or events..."
                type="search"
                value={query}
              />
            </label>
            <button
              aria-label="Export assessment review"
              className="inline-flex size-9 items-center justify-center rounded-[8px] border border-slate-200 bg-white text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:hover:bg-[#202024]"
              onClick={() => exportAssessmentCsv(detail)}
              title="Export assessment review CSV"
              type="button"
            >
              <Download aria-hidden="true" className="size-4" />
            </button>
            <button
              aria-expanded={showPolicyNote}
              aria-label="Review policy details"
              className="inline-flex size-9 items-center justify-center rounded-[8px] border border-slate-200 bg-white text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:hover:bg-[#202024]"
              onClick={() => setShowPolicyNote((prev) => !prev)}
              title="Review policy details"
              type="button"
            >
              <Settings aria-hidden="true" className="size-4" />
            </button>
          </div>
        </div>
        {showPolicyNote && (
          <p className="mt-3 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300">
            Policy: Periodic front-camera snapshots and audio clips are captured
            for manual human review only. Automated face-recognition verdicts or
            automatic AI bans are disabled by platform policy.
          </p>
        )}
      </header>

      <div className="mx-auto flex w-full min-w-0 max-w-[1440px] flex-col gap-6">
        {hasCrossAssessmentAlert && crossSummary && (
          <div
            role="alert"
            className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
              hasConfirmedCrossViolation
                ? "border-red-300 bg-red-50 text-red-900 dark:border-red-500/40 dark:bg-red-950/35 dark:text-red-200"
                : "border-amber-300/80 bg-amber-50 text-amber-900 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-100"
            }`}
          >
            <div className="flex min-w-0 items-start gap-3">
              {hasConfirmedCrossViolation ? (
                <ShieldAlert
                  aria-hidden="true"
                  className="mt-0.5 size-5 shrink-0 text-red-600 dark:text-red-400"
                />
              ) : (
                <AlertTriangle
                  aria-hidden="true"
                  className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-300"
                />
              )}
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-semibold sm:text-sm">
                    Prior Integrity Record Found Across Other Assessments
                  </p>
                  <CandidateIntegrityBadge
                    context="other-exams"
                    summary={crossSummary}
                  />
                </div>
                <p className="text-xs opacity-90">
                  This candidate has {crossSummary.confirmedViolations}{" "}
                  confirmed{" "}
                  {crossSummary.confirmedViolations === 1
                    ? "violation"
                    : "violations"}{" "}
                  and {crossSummary.totalFlags}{" "}
                  {crossSummary.totalFlags === 1 ? "flag" : "flags"} across{" "}
                  {crossSummary.flaggedAttemptsCount} other{" "}
                  {crossSummary.flaggedAttemptsCount === 1
                    ? "assessment"
                    : "assessments"}{" "}
                  on TalentGraph.
                </p>
              </div>
            </div>

            <button
              className={`inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                hasConfirmedCrossViolation
                  ? "border-red-300 bg-white text-red-800 hover:bg-red-100 dark:border-red-500/40 dark:bg-[#121417] dark:text-red-200 dark:hover:bg-red-950/60"
                  : "border-amber-300 bg-white text-amber-900 hover:bg-amber-100 dark:border-[#44301B] dark:bg-[#121417] dark:text-amber-100 dark:hover:bg-[#1E1A14]"
              }`}
              onClick={() => {
                document
                  .getElementById("cross-assessment-integrity")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              type="button"
            >
              Jump to Prior Evidence
            </button>
          </div>
        )}

        <section
          aria-label="Assessment summary"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {/* Card 1: Assessment Score + Publish Toggle */}
          <article className="flex min-w-0 flex-col justify-between rounded-[12px] border border-slate-200 bg-zinc-50 p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
              <h2 className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Assessment Score
              </h2>
              <span className="flex size-8 items-center justify-center rounded-[8px] border border-zinc-200 bg-white text-[#F97316] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                <FileCode2 aria-hidden="true" className="size-[18px]" />
              </span>
            </div>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-mono text-2xl font-bold text-[#090D16] dark:text-white">
                {detail.totalScore}{" "}
                <span className="text-sm font-normal text-[#71717A]">
                  / {detail.maxPossibleScore}
                </span>
                <span className="ml-2 text-xs font-semibold text-[#D4621A] dark:text-[#F97316]">
                  ({scorePct}%)
                </span>
              </p>
              <span
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                  detail.isScorePublished
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]"
                    : "border-slate-200 bg-white text-slate-600 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#A1A1AA]"
                }`}
              >
                {detail.isScorePublished ? (
                  <>
                    <Eye aria-hidden="true" className="size-3" />
                    Published
                  </>
                ) : (
                  <>
                    <EyeOff aria-hidden="true" className="size-3" />
                    Hidden
                  </>
                )}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-2 text-xs dark:border-[#222227]">
              <span className="text-[#71717A]">
                {questionsAnswered} of {detail.questionBreakdown.length} answered
              </span>
              <button
                className="inline-flex min-h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#090D16] transition-colors hover:border-[#F97316] hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.1] dark:bg-[#161619] dark:text-white dark:hover:border-[#F97316] dark:hover:bg-[#1F1F24]"
                disabled={
                  isAttemptInProgress ||
                  publishMutation.isPending ||
                  isPublishBlockedByWindow
                }
                onClick={() =>
                  publishMutation.mutate({
                    attemptId: detail.attemptId,
                    payload: { publish: !detail.isScorePublished },
                  })
                }
                title={
                  isAttemptInProgress
                    ? "Cannot publish score while attempt is in progress"
                    : isPublishBlockedByWindow
                      ? "Marks can be published after the assessment window ends"
                      : undefined
                }
                type="button"
              >
                {publishMutation.isPending ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-3 animate-spin"
                  />
                ) : detail.isScorePublished ? (
                  <EyeOff aria-hidden="true" className="size-3" />
                ) : (
                  <Eye aria-hidden="true" className="size-3" />
                )}
                {detail.isScorePublished ? "Unpublish Score" : "Publish Score"}
              </button>
            </div>
            {isPublishBlockedByWindow && (
              <p className="mt-2 text-[11px] text-amber-800 dark:text-amber-300">
                Marks can be published after the assessment window ends.
              </p>
            )}
          </article>

          {/* Card 2: Session Timing */}
          <article className="flex min-w-0 flex-col justify-between rounded-[12px] border border-slate-200 bg-zinc-50 p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
              <h2 className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Session Timing
              </h2>
              <span className="flex size-8 items-center justify-center rounded-[8px] border border-zinc-200 bg-white text-sky-700 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#95CCFF]">
                <Timer aria-hidden="true" className="size-[18px]" />
              </span>
            </div>
            <p className="mb-2 font-mono text-2xl font-bold text-[#090D16] dark:text-white">
              {elapsedSessionSecs !== null
                ? formatDuration(elapsedSessionSecs)
                : "In Progress"}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-2 text-xs dark:border-[#222227]">
              <span className="truncate text-[#71717A]" title={`Started ${formatDateTime(detail.startedAt)} | Completed ${formatDateTime(detail.completedAt)}`}>
                {detail.completedAt
                  ? `Done ${formatTimeShort(detail.completedAt)}`
                  : `Started ${formatTimeShort(detail.startedAt)}`}
              </span>
              <span
                className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-medium ${ATTEMPT_STATUS_BADGES[detail.status]}`}
              >
                {detail.status}
              </span>
            </div>
          </article>

          {/* Card 3: Proctoring & Flags */}
          <article className="flex min-w-0 flex-col justify-between rounded-[12px] border border-slate-200 bg-zinc-50 p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
              <h2 className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Proctoring &amp; Flags
              </h2>
              <span className="flex size-8 items-center justify-center rounded-[8px] border border-zinc-200 bg-white text-amber-800 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#E5933A]">
                <Camera aria-hidden="true" className="size-[18px]" />
              </span>
            </div>
            <div className="mb-2 flex flex-wrap items-center gap-2 font-mono text-sm font-bold text-[#090D16] dark:text-white">
              <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs dark:border-white/[0.08] dark:bg-[#161619]">
                <Camera aria-hidden="true" className="size-3.5 text-[#F97316]" />
                {snapshots.length} Photos
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs dark:border-white/[0.08] dark:bg-[#161619]">
                <Mic aria-hidden="true" className="size-3.5 text-sky-600 dark:text-sky-400" />
                {audioSnapshots.length} Audio
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs ${
                  integrityFlags.length > 0
                    ? "border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300"
                    : "border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#161619]"
                }`}
              >
                <Flag aria-hidden="true" className="size-3.5" />
                {integrityFlags.length} Flags
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-2 text-xs dark:border-[#222227]">
              <span className="text-[#71717A]">Manual review evidence</span>
              <span
                className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${proctoringStatusBadge.className}`}
              >
                {proctoringStatusBadge.label}
              </span>
            </div>
          </article>

          {/* Card 4: Candidate Card */}
          <article className="flex min-w-0 flex-col justify-between rounded-[12px] border border-slate-200 bg-zinc-50 p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
              <h2 className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Candidate
              </h2>
              <span className="flex size-8 items-center justify-center rounded-[8px] border border-zinc-200 bg-white text-emerald-700 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#4ADE80]">
                <UserRound aria-hidden="true" className="size-[18px]" />
              </span>
            </div>
            <div className="mb-2 min-w-0">
              <p className="truncate text-base font-bold text-[#090D16] dark:text-white">
                {detail.candidate.name}
              </p>
              <p className="truncate font-mono text-[11px] text-[#71717A]">
                {detail.candidate.email}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-2 text-xs dark:border-[#222227]">
              <span
                className="min-w-0 truncate text-[#71717A]"
                title={detail.candidate.headline || "Candidate"}
              >
                {detail.candidate.headline || "Candidate"}
              </span>
              <span
                className="max-w-full truncate rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-zinc-700 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#A1A1AA]"
                title={detail.job.title}
              >
                {detail.job.title}
              </span>
            </div>
          </article>
        </section>

        <section className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-6 xl:col-span-8">
            {/* Candidate & Session Metadata */}
            <section
              aria-label="Candidate and session metadata"
              className={panelClass}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-4 dark:border-[#222227] sm:gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-[8px] border border-zinc-200 bg-white font-mono text-sm font-bold text-[#090D16] dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-white">
                    {candidateInitials || (
                      <UserRound aria-hidden="true" className="size-5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-[#090D16] dark:text-white">
                        {detail.candidate.name}
                      </h2>
                      <span className="font-mono text-xs text-[#71717A]">
                        {detail.candidate.email}
                      </span>
                      <span className="rounded border border-emerald-300 bg-emerald-100 px-1.5 py-0.5 text-xs font-medium text-emerald-700 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]">
                        {detail.applicationStatus}
                      </span>
                    </div>
                    <p className="mt-0.5 break-words text-xs text-zinc-600 dark:text-[#A1A1AA]">
                      Role Applied: {detail.job.title}
                      {detail.candidate.headline
                        ? ` • ${detail.candidate.headline}`
                        : ""}
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded border px-2 py-1 text-xs font-medium ${verdictBadge.className}`}
                >
                  {verdictBadge.label}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 pt-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ["Started Time", formatDateTime(detail.startedAt)],
                  ["Completed Time", formatDateTime(detail.completedAt)],
                  ["Review Verdict", verdictBadge.label],
                  [
                    "Score Visibility",
                    detail.isScorePublished
                      ? `Published (${formatDateTime(detail.scorePublishedAt)})`
                      : "Hidden from candidate",
                  ],
                ].map(([label, value]) => (
                  <div className="min-w-0" key={label}>
                    <p className="text-xs text-[#71717A]">{label}</p>
                    <p
                      className={`mt-0.5 break-words font-mono ${
                        label === "Score Visibility"
                          ? "text-[#D4621A] dark:text-[#F97316]"
                          : "text-[#090D16] dark:text-white"
                      }`}
                    >
                      {value}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Real Camera Snapshots Gallery */}
            <section
              aria-labelledby="biometric-validation-title"
              className={panelClass}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-4 dark:border-[#222227] sm:gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h2
                    className="text-sm font-semibold tracking-tight text-[#090D16] dark:text-white"
                    id="biometric-validation-title"
                  >
                    Front-Camera Snapshot Trail
                  </h2>
                  <span className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-xs text-slate-600 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#B3B3B3]">
                    {snapshots.length} Captures
                  </span>
                </div>
                <span className="flex flex-wrap items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-0.5 text-xs font-medium text-zinc-600 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#A1A1AA]">
                  {snapshots.length > 0 ? (
                    <CheckCircle2
                      aria-hidden="true"
                      className="size-[13px] text-emerald-700 dark:text-[#4ADE80]"
                    />
                  ) : (
                    <Clock3
                      aria-hidden="true"
                      className="size-[13px] text-[#71717A]"
                    />
                  )}
                  {snapshots.length > 0
                    ? `${snapshots.length} Snapshots Ready for Review`
                    : "No Snapshots Captured"}
                </span>
              </div>

              {snapshots.length === 0 ? (
                <div
                  className={`mt-4 flex flex-col items-center gap-2 border-dashed px-4 py-8 text-center ${subSurfaceClass}`}
                >
                  <Camera
                    aria-hidden="true"
                    className="size-6 text-[#71717A]"
                  />
                  <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                    No camera snapshots were uploaded for this attempt.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 pt-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                  {snapshots.map((snap, index) => {
                    const snapFlagCount =
                      flagCountBySnapshotId.get(snap.id) ?? 0;
                    const isFlagged = snapFlagCount > 0;

                    return (
                      <article
                        className={`flex min-w-0 flex-col rounded-[8px] border p-2 transition-colors ${
                          isFlagged
                            ? "border-red-400 bg-red-50/40 dark:border-red-500/60 dark:bg-red-950/20"
                            : "border-slate-200 bg-zinc-100 dark:border-white/[0.08] dark:bg-[#17171B]"
                        }`}
                        key={snap.id}
                      >
                        <button
                          aria-label={`Inspect snapshot #${index + 1} at ${formatElapsedMmSs(snap.elapsedSecs)}`}
                          className="group relative mb-2 block aspect-video w-full overflow-hidden rounded-[6px] border border-zinc-200 bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:border-[#2B2B32] dark:bg-[#0B0C0E]"
                          onClick={() => setLightboxSnapshot(snap)}
                          type="button"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            alt={`Candidate snapshot #${index + 1} captured at ${formatElapsedMmSs(snap.elapsedSecs)}`}
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                            loading="lazy"
                            src={snap.imageUrl}
                          />
                          <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                            #{index + 1}
                          </span>
                          {isFlagged && (
                            <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                              <Flag aria-hidden="true" className="size-2.5" />
                              Flagged{snapFlagCount > 1 ? ` (${snapFlagCount})` : ""}
                            </span>
                          )}
                          <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 p-1 text-white opacity-85 transition-opacity group-hover:opacity-100">
                            <Maximize2 aria-hidden="true" className="size-3" />
                          </span>
                        </button>

                        <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-xs">
                          <span className="font-semibold text-[#090D16] dark:text-white">
                            {formatElapsedMmSs(snap.elapsedSecs)}
                          </span>
                          <span className="text-[11px] text-[#71717A]">
                            {formatTimeShort(snap.timestamp)}
                          </span>
                        </div>

                        <button
                          className="mt-2 inline-flex min-h-7 w-full items-center justify-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-[#090D16] transition-colors hover:border-[#F97316] hover:bg-orange-50 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-200 dark:hover:border-[#F97316] dark:hover:bg-[#1F1F24]"
                          onClick={() =>
                            openFlagComposer({ snapshotId: snap.id })
                          }
                          type="button"
                        >
                          <Flag
                            aria-hidden="true"
                            className="size-3 text-[#F97316]"
                          />
                          Flag Snapshot
                        </button>
                      </article>
                    );
                  })}
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-start gap-2.5 rounded-[8px] border border-slate-200 bg-zinc-100 p-2.5 text-xs text-zinc-600 dark:border-white/[0.08] dark:bg-[#17171B] dark:text-[#A1A1AA] sm:gap-3">
                <ShieldCheck
                  aria-hidden="true"
                  className="mt-0.5 size-[18px] shrink-0 text-emerald-700 dark:text-[#4ADE80]"
                />
                <p className="min-w-0 break-words">
                  <strong className="font-medium text-[#090D16] dark:text-white">
                    Audit note:
                  </strong>{" "}
                  Click any camera snapshot to inspect full resolution or attach
                  an evidence-linked integrity flag.
                </p>
              </div>
            </section>

            {/* Real Audio Snapshots Section */}
            <section
              aria-labelledby="audio-snapshots-title"
              className={panelClass}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-4 dark:border-[#222227] sm:gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h2
                    className="text-sm font-semibold tracking-tight text-[#090D16] dark:text-white"
                    id="audio-snapshots-title"
                  >
                    Audio Snapshots
                  </h2>
                  <span className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-xs text-slate-600 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#B3B3B3]">
                    {audioSnapshots.length} Clips
                  </span>
                </div>
                <span className="text-xs text-[#71717A]">
                  Ambient microphone verification clips
                </span>
              </div>

              {audioSnapshots.length === 0 ? (
                <div
                  className={`mt-4 flex flex-col items-center gap-2 border-dashed px-4 py-8 text-center ${subSurfaceClass}`}
                >
                  <Mic aria-hidden="true" className="size-6 text-[#71717A]" />
                  <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                    No audio snapshots were recorded for this attempt.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 pt-4 md:grid-cols-2">
                  {audioSnapshots.map((clip, index) => {
                    const clipFlagCount = flagCountByAudioId.get(clip.id) ?? 0;
                    const isFlagged = clipFlagCount > 0;

                    return (
                      <article
                        className={`flex min-w-0 flex-col rounded-[8px] border p-3 ${
                          isFlagged
                            ? "border-red-400 bg-red-50/40 dark:border-red-500/60 dark:bg-red-950/20"
                            : "border-slate-200 bg-[#F8FAFC] dark:border-white/[0.08] dark:bg-[#161619]"
                        }`}
                        key={clip.id}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#090D16] dark:text-white">
                              <Mic
                                aria-hidden="true"
                                className="size-3.5 text-sky-600 dark:text-sky-400"
                              />
                              Clip #{index + 1}
                            </span>
                            <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-600 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-300">
                              {formatElapsedMmSs(clip.elapsedSecs)} •{" "}
                              {clip.durationSecs}s
                            </span>
                            {isFlagged && (
                              <span className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-800 dark:border-red-500/40 dark:bg-red-950/60 dark:text-red-300">
                                <Flag aria-hidden="true" className="size-2.5" />
                                Flagged{clipFlagCount > 1 ? ` (${clipFlagCount})` : ""}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-[#71717A]">
                            {formatTimeShort(clip.timestamp)}
                          </span>
                        </div>

                        <audio
                          className="mt-2.5 w-full max-w-full"
                          controls
                          preload="none"
                          src={clip.audioUrl}
                        />

                        <div className="mt-2.5 flex justify-end">
                          <button
                            className="inline-flex min-h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#090D16] transition-colors hover:border-[#F97316] hover:bg-orange-50 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-200 dark:hover:border-[#F97316] dark:hover:bg-[#1F1F24]"
                            onClick={() =>
                              openFlagComposer({ audioSnapshotId: clip.id })
                            }
                            type="button"
                          >
                            <Flag
                              aria-hidden="true"
                              className="size-3 text-[#F97316]"
                            />
                            Flag Audio
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Integrity Flags & Linked Cheating Evidence Panel */}
            <section
              aria-labelledby="integrity-flags-title"
              className={panelClass}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-4 dark:border-[#222227] sm:gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      className="text-sm font-semibold tracking-tight text-[#090D16] dark:text-white"
                      id="integrity-flags-title"
                    >
                      Integrity Flags &amp; Linked Evidence
                    </h2>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-xs font-medium ${
                        integrityFlags.length > 0
                          ? "border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300"
                          : "border-zinc-200 bg-white text-slate-600 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#B3B3B3]"
                      }`}
                    >
                      {integrityFlags.length} Flags
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#71717A]">
                    Shared across all recruiters in your company with attached
                    snapshot or audio proof.
                  </p>
                </div>
                <button
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-[8px] bg-[#F97316] px-3 py-1.5 text-xs font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04]"
                  onClick={() => openFlagComposer()}
                  type="button"
                >
                  <Plus aria-hidden="true" className="size-3.5" />
                  Raise General Flag
                </button>
              </div>

              <div className="flex flex-col gap-3 pt-4">
                {filteredFlags.length === 0 ? (
                  <div
                    className={`flex flex-col items-center gap-2 border-dashed px-4 py-8 text-center ${subSurfaceClass}`}
                  >
                    <ShieldCheck
                      aria-hidden="true"
                      className="size-6 text-emerald-600 dark:text-[#4ADE80]"
                    />
                    <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                      {integrityFlags.length === 0
                        ? "No integrity flags raised yet"
                        : "No integrity flags match your search filter"}
                    </p>
                  </div>
                ) : (
                  filteredFlags.map((flag) => {
                    const isDeleting =
                      deleteFlagMutation.isPending && deletingFlagId === flag.id;

                    return (
                      <article
                        className="flex min-w-0 flex-col gap-3 rounded-[8px] border border-slate-200 bg-[#F8FAFC] p-3.5 dark:border-white/[0.08] dark:bg-[#161619] sm:flex-row sm:items-start sm:justify-between"
                        key={flag.id}
                      >
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300">
                              <Flag aria-hidden="true" className="size-3" />
                              {formatFlagType(flag.type)}
                            </span>
                            <span
                              className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${
                                flag.flaggedBy
                                  ? "border-amber-300/80 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200"
                                  : "border-slate-200 bg-white text-slate-700 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-300"
                              }`}
                            >
                              {flag.flaggedBy
                                ? `Flagged by ${flag.flaggedBy.name}`
                                : "Proctoring System"}
                            </span>
                            <span className="font-mono text-[11px] text-[#71717A]">
                              {formatDateTime(flag.timestamp)}
                            </span>
                          </div>

                          <p className="break-words text-xs leading-relaxed text-[#090D16] dark:text-zinc-200">
                            {flag.description}
                          </p>

                          {flag.flaggedBy !== null && (() => {
                            const isLastFlagOfConfirmedViolation =
                              detail.reviewVerdict === "CONFIRMED_VIOLATION" &&
                              integrityFlags.length <= 1;

                            return (
                              <div>
                                <button
                                  className="inline-flex min-h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 transition-colors hover:border-red-300 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#121417] dark:text-red-300 dark:hover:border-red-500/40 dark:hover:bg-red-950/40"
                                  disabled={
                                    isDeleting || isLastFlagOfConfirmedViolation
                                  }
                                  onClick={() => handleDeleteFlag(flag)}
                                  title={
                                    isLastFlagOfConfirmedViolation
                                      ? "Cannot remove the last flag while verdict is Confirmed Violation. Update the verdict first."
                                      : undefined
                                  }
                                  type="button"
                                >
                                  {isDeleting ? (
                                    <LoaderCircle
                                      aria-hidden="true"
                                      className="size-3 animate-spin"
                                    />
                                  ) : (
                                    <Trash2
                                      aria-hidden="true"
                                      className="size-3"
                                    />
                                  )}
                                  Remove Flag
                                </button>
                              </div>
                            );
                          })()}
                        </div>

                        {(flag.snapshot || flag.audioSnapshot) && (
                          <div className="flex w-full shrink-0 flex-col gap-2 sm:w-56">
                            {flag.snapshot && (
                              <div className="rounded-[6px] border border-slate-200 bg-white p-1.5 dark:border-white/[0.08] dark:bg-[#121417]">
                                <button
                                  aria-label={`Open linked snapshot at ${formatElapsedMmSs(flag.snapshot.elapsedSecs)}`}
                                  className="group relative block aspect-video w-full overflow-hidden rounded-[4px] bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
                                  onClick={() =>
                                    setLightboxSnapshot(flag.snapshot)
                                  }
                                  type="button"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    alt={`Flagged snapshot at ${formatElapsedMmSs(flag.snapshot.elapsedSecs)}`}
                                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                    loading="lazy"
                                    src={flag.snapshot.imageUrl}
                                  />
                                  <span className="absolute bottom-1 right-1 rounded bg-black/70 p-1 text-white">
                                    <Maximize2
                                      aria-hidden="true"
                                      className="size-2.5"
                                    />
                                  </span>
                                </button>
                                <p className="mt-1 flex items-center justify-between font-mono text-[10px] text-[#71717A]">
                                  <span>
                                    Snapshot{" "}
                                    {snapshotIndexById.get(flag.snapshot.id)
                                      ? `#${snapshotIndexById.get(flag.snapshot.id)}`
                                      : ""}
                                  </span>
                                  <span>
                                    {formatElapsedMmSs(
                                      flag.snapshot.elapsedSecs,
                                    )}
                                  </span>
                                </p>
                              </div>
                            )}

                            {flag.audioSnapshot && (
                              <div className="rounded-[6px] border border-slate-200 bg-white p-2 dark:border-white/[0.08] dark:bg-[#121417]">
                                <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-[#71717A]">
                                  <span>
                                    Audio{" "}
                                    {audioIndexById.get(flag.audioSnapshot.id)
                                      ? `#${audioIndexById.get(flag.audioSnapshot.id)}`
                                      : ""}
                                  </span>
                                  <span>
                                    {formatElapsedMmSs(
                                      flag.audioSnapshot.elapsedSecs,
                                    )}{" "}
                                    • {flag.audioSnapshot.durationSecs}s
                                  </span>
                                </div>
                                <audio
                                  className="w-full max-w-full"
                                  controls
                                  preload="none"
                                  src={flag.audioSnapshot.audioUrl}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            </section>

            {/* Cross-Assessment Integrity History Panel */}
            <CandidateIntegrityHistoryPanel
              emptyMessage="No prior integrity flags or violations found in this candidate's other assessments."
              history={detail.crossAssessmentIntegrity}
              sectionId="cross-assessment-integrity"
              subtitle="Platform-wide flags, confirmed violations, and attached evidence from this candidate's other exams"
              title="Cross-Assessment Integrity History"
            />

            {/* Real Question Breakdown */}
            <section
              aria-labelledby="technical-proofline-title"
              className={panelClass}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-4 dark:border-[#222227] sm:gap-3">
                <div className="min-w-0">
                  <h2
                    className="text-sm font-semibold tracking-tight text-[#090D16] dark:text-white"
                    id="technical-proofline-title"
                  >
                    Technical Response Proofline (
                    {detail.questionBreakdown.length} Questions)
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#71717A]">
                    Candidate question selections, marks awarded, and time taken
                    per question.
                  </p>
                </div>
                <span className="rounded border border-emerald-300 bg-emerald-100 px-2 py-0.5 font-mono text-xs text-emerald-700 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]">
                  {detail.totalScore} / {detail.maxPossibleScore} Total Points
                </span>
              </div>
              <div className="flex flex-col gap-4 pt-4">
                {filteredQuestions.length === 0 ? (
                  <div className="rounded-[8px] border border-dashed border-slate-200 bg-zinc-100 px-4 py-8 text-center dark:border-white/[0.08] dark:bg-[#17171B]">
                    <FileCode2
                      aria-hidden="true"
                      className="mx-auto size-6 text-[#71717A]"
                    />
                    <p className="mt-2 text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                      {detail.questionBreakdown.length === 0
                        ? "No technical responses recorded yet"
                        : "No matching technical responses"}
                    </p>
                  </div>
                ) : (
                  filteredQuestions.map((question) => {
                    const questionNumber =
                      detail.questionBreakdown.findIndex(
                        (item) => item.questionId === question.questionId,
                      ) + 1;
                    const outcome = getQuestionOutcome(question);

                    return (
                      <article
                        className="flex min-w-0 flex-col gap-2.5 rounded-[8px] border border-slate-200 bg-zinc-100 p-3.5 dark:border-white/[0.08] dark:bg-[#17171B]"
                        key={question.questionId}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-2">
                            <span className="font-mono text-xs font-semibold text-[#D4621A] dark:text-[#F97316]">
                              Q{questionNumber}
                            </span>
                            <span className="break-words text-xs font-medium text-[#090D16] dark:text-white">
                              {question.text}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                            <span className="font-semibold text-[#090D16] dark:text-white">
                              {question.score} / {question.maxMarks} pts
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${outcome.badgeClass}`}
                            >
                              {outcome.label}
                            </span>
                          </div>
                        </div>

                        <div className="ml-1 flex min-w-0 flex-col gap-1.5 border-l border-zinc-300 pl-3 text-xs dark:border-[#3F3F46]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-mono text-xs text-[#71717A]">
                              Selected Option:
                            </p>
                            <span className="font-mono text-[11px] text-[#71717A]">
                              Time:{" "}
                              {question.timeTakenSecs !== null
                                ? formatDuration(question.timeTakenSecs)
                                : "—"}{" "}
                              / {formatDuration(question.timeLimitSecs)}
                            </span>
                          </div>
                          <div className="break-words rounded border border-zinc-200 bg-white p-2 font-mono text-xs text-[#090D16] dark:border-[#222226] dark:bg-[#0B0C0E] dark:text-white">
                            {question.selectedOptionText ?? "Not answered"}
                          </div>
                          <p className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-[#A1A1AA]">
                            {outcome.tone === "correct" ? (
                              <Check
                                aria-hidden="true"
                                className="size-3.5 shrink-0 text-emerald-700 dark:text-[#4ADE80]"
                              />
                            ) : outcome.tone === "partial" ? (
                              <AlertTriangle
                                aria-hidden="true"
                                className="size-3.5 shrink-0 text-amber-700 dark:text-amber-300"
                              />
                            ) : (
                              <Clock3
                                aria-hidden="true"
                                className="size-3.5 shrink-0 text-[#71717A]"
                              />
                            )}
                            <span>
                              {question.answered
                                ? `Awarded ${question.score} of ${question.maxMarks} marks`
                                : "Candidate did not submit an answer for this question."}
                            </span>
                          </p>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          </div>

          {/* Right Column: Human Integrity Verdict & Dynamic Audit Timeline */}
          <div className="flex min-w-0 flex-col gap-6 xl:col-span-4">
            <section
              aria-labelledby="human-verdict-title"
              className={panelClass}
            >
              <div className="border-b border-zinc-200 pb-3 dark:border-[#222227]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Gavel
                      aria-hidden="true"
                      className="size-5 shrink-0 text-[#F97316]"
                    />
                    <h2
                      className="text-sm font-semibold tracking-tight text-[#090D16] dark:text-white"
                      id="human-verdict-title"
                    >
                      Human Integrity Verdict (Mandatory)
                    </h2>
                  </div>
                  <span
                    className={`rounded border px-2 py-0.5 text-[11px] font-medium ${verdictBadge.className}`}
                  >
                    {verdictBadge.label}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-[#A1A1AA]">
                  Platform policy: AI and camera snapshots are clues only.
                  Cheating verdicts require explicit human confirmation with
                  written justification.
                </p>
                {detail.reviewedAt && (
                  <p className="mt-1.5 font-mono text-[11px] text-[#71717A]">
                    Last reviewed: {formatDateTime(detail.reviewedAt)}
                  </p>
                )}
              </div>

              <fieldset className="flex min-w-0 flex-col gap-2.5 pt-4">
                <legend className="mb-2 text-xs font-medium text-[#090D16] dark:text-white">
                  Select a human review decision
                </legend>
                {(
                  [
                    {
                      value: "NO_VIOLATION",
                      title: "No Violation",
                      detail:
                        "Ratify the score and clear the attempt for next hiring stages.",
                    },
                    {
                      value: "CONFIRMED_VIOLATION",
                      title: "Confirmed Cheating Violation",
                      detail:
                        "Mark attempt as confirmed integrity violation with audit trail.",
                    },
                  ] as const
                ).map((option) => {
                  const isOptionDisabled =
                    option.value === "CONFIRMED_VIOLATION" &&
                    !hasCurrentAttemptFlags;

                  return (
                    <label
                      className={`flex min-w-0 items-start gap-3 rounded-[8px] border p-3 transition-colors ${
                        isOptionDisabled
                          ? "cursor-not-allowed border-slate-200 bg-[#F8FAFC] opacity-60 dark:border-white/[0.08] dark:bg-[#17171B]"
                          : selectedVerdict === option.value
                            ? "cursor-pointer border-[#F97316] bg-orange-50/40 dark:bg-[#17171B]"
                            : "cursor-pointer border-slate-200 bg-[#F8FAFC] hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#17171B] dark:hover:border-[#3A3A40]"
                      }`}
                      key={option.value}
                    >
                      <input
                        checked={selectedVerdict === option.value}
                        className="mt-0.5 shrink-0 border-zinc-300 bg-white text-[#F97316] focus:ring-0 focus:ring-offset-0 disabled:cursor-not-allowed dark:border-[#3F3F46] dark:bg-[#0B0C0E]"
                        disabled={isOptionDisabled}
                        name="assessment-verdict"
                        onChange={() => {
                          if (!isOptionDisabled) {
                            setDraftVerdict(option.value);
                          }
                        }}
                        type="radio"
                        value={option.value}
                      />
                      <span className="flex min-w-0 flex-col">
                        <span
                          className={`text-xs font-semibold ${
                            option.value === "CONFIRMED_VIOLATION"
                              ? "text-red-700 dark:text-[#F87171]"
                              : "text-[#090D16] dark:text-white"
                          }`}
                        >
                          {option.title}
                        </span>
                        <span className="mt-0.5 break-words text-xs text-zinc-600 dark:text-[#A1A1AA]">
                          {option.detail}
                        </span>
                        {isOptionDisabled && (
                          <span className="mt-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                            Raise at least 1 integrity flag with evidence above
                            before confirming a violation.
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </fieldset>

              <div className="mt-4 flex min-w-0 flex-col gap-1.5">
                <label
                  className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[#090D16] dark:text-white"
                  htmlFor="reviewer-notes"
                >
                  <span>Reviewer Notes &amp; Justification</span>
                  <span className="font-mono text-xs text-[#71717A]">
                    Min 2 chars
                  </span>
                </label>
                <textarea
                  className="w-full resize-y rounded-[8px] border border-slate-200 bg-[#F8FAFC] p-2.5 text-xs leading-relaxed text-[#090D16] placeholder:text-[#71717A] transition-colors focus:border-[#F97316] focus:outline-none dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#D4D4D8]"
                  id="reviewer-notes"
                  onChange={(event) => setDraftNotes(event.target.value)}
                  placeholder="Document the evidence and reasoning behind your verdict..."
                  required
                  rows={4}
                  value={reviewerNotes}
                />
              </div>

              {isAttemptInProgress && (
                <p className="mt-3 rounded-lg border border-amber-300/80 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200">
                  Candidate session is still in progress (`STARTED`). Verdict
                  submission unlocks once the attempt is completed.
                </p>
              )}

              <div className="mt-4 flex flex-col gap-2 border-t border-zinc-200 pt-4 dark:border-[#222227]">
                <button
                  className="inline-flex w-full items-center justify-center gap-2 rounded-[8px] bg-[#F97316] px-4 py-2.5 text-xs font-semibold text-[#090D16] shadow-sm transition-colors hover:bg-[#E85D04] disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={
                    isAttemptInProgress ||
                    !selectedVerdict ||
                    (selectedVerdict === "CONFIRMED_VIOLATION" &&
                      !hasCurrentAttemptFlags) ||
                    reviewerNotes.trim().length < 2 ||
                    reviewMutation.isPending
                  }
                  onClick={handleSubmitReview}
                  type="button"
                >
                  {reviewMutation.isPending ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="size-4 animate-spin"
                    />
                  ) : (
                    <CheckCircle2 aria-hidden="true" className="size-4" />
                  )}
                  {detail.reviewVerdict === "PENDING"
                    ? "Submit Integrity Verdict"
                    : "Update Integrity Verdict"}
                </button>
              </div>
            </section>

            {/* Dynamic Audit Timeline */}
            <section
              aria-labelledby="audit-timeline-title"
              className={panelClass}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-[#222227] sm:gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <History
                    aria-hidden="true"
                    className="size-[18px] shrink-0 text-zinc-600 dark:text-[#A1A1AA]"
                  />
                  <h2
                    className="text-xs font-semibold uppercase tracking-tight text-[#090D16] dark:text-white"
                    id="audit-timeline-title"
                  >
                    Audit Timeline
                  </h2>
                </div>
                <span className="font-mono text-xs text-[#71717A]">
                  {timelineEvents.length} Events Logged
                </span>
              </div>
              {filteredTimelineEvents.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
                  <Clock3
                    aria-hidden="true"
                    className="size-6 text-[#71717A]"
                  />
                  <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                    {timelineEvents.length === 0
                      ? "No audit events logged yet"
                      : "No matching audit events"}
                  </p>
                </div>
              ) : (
                <ol className="relative ml-2 flex min-w-0 flex-col gap-4 border-l border-slate-200 pl-4 pt-4 dark:border-white/[0.08]">
                  {filteredTimelineEvents.map((event) => (
                    <li
                      className="relative flex min-w-0 flex-col gap-0.5"
                      key={event.id}
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute -left-[21px] top-1 size-2.5 rounded-full border border-white dark:border-[#121417] ${
                          event.status === "verified"
                            ? "bg-[#4ADE80]"
                            : event.status === "action"
                              ? "bg-[#F97316]"
                              : "bg-zinc-300 dark:bg-[#3F3F46]"
                        }`}
                      />
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <time className="font-mono text-xs text-zinc-600 dark:text-[#A1A1AA]">
                          {event.time}
                        </time>
                        <span className="break-words text-xs font-medium text-[#090D16] dark:text-white">
                          {event.title}
                        </span>
                      </div>
                      <p className="break-words text-xs text-[#71717A]">
                        {event.detail}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </section>
      </div>

      <footer className="mt-6 border-t border-slate-200 px-1 py-4 text-xs text-slate-600 dark:border-white/[0.08] dark:text-[#71717A]">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="size-1.5 rounded-full bg-[#4ADE80]" />
            <span>
              TalentGraph Ground Truth Protocol • Attempt:{" "}
              <span className="font-mono text-zinc-700 dark:text-[#A1A1AA]">
                {detail.attemptId}
              </span>{" "}
              • All integrity decisions are audited
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span>Human-in-the-Loop Proctoring</span>
          </div>
        </div>
      </footer>

      {/* Snapshot Lightbox Modal */}
      {lightboxSnapshot && (
        <div
          aria-labelledby="snapshot-lightbox-title"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setLightboxSnapshot(null)}
          role="dialog"
        >
          <div
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#121417]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-white/[0.08]">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h3
                  className="text-sm font-semibold text-[#090D16] dark:text-white"
                  id="snapshot-lightbox-title"
                >
                  Camera Snapshot{" "}
                  {snapshotIndexById.get(lightboxSnapshot.id)
                    ? `#${snapshotIndexById.get(lightboxSnapshot.id)}`
                    : ""}
                </h3>
                <span className="rounded border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-mono text-xs text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300">
                  {formatElapsedMmSs(lightboxSnapshot.elapsedSecs)}
                </span>
                <span className="font-mono text-xs text-[#71717A]">
                  {formatDateTime(lightboxSnapshot.timestamp)}
                </span>
                {(flagCountBySnapshotId.get(lightboxSnapshot.id) ?? 0) > 0 && (
                  <span className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300">
                    <Flag aria-hidden="true" className="size-3" />
                    Flagged
                  </span>
                )}
              </div>
              <button
                aria-label="Close snapshot preview"
                className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:hover:bg-[#202024]"
                onClick={() => setLightboxSnapshot(null)}
                type="button"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-black/90 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                alt={`Full-size snapshot at ${formatElapsedMmSs(lightboxSnapshot.elapsedSecs)}`}
                className="max-h-[68vh] w-auto max-w-full rounded object-contain"
                src={lightboxSnapshot.imageUrl}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 dark:border-white/[0.08]">
              <span className="font-mono text-xs text-[#71717A]">
                ID: {lightboxSnapshot.id}
              </span>
              <div className="flex items-center gap-2">
                <button
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:hover:bg-[#202024]"
                  onClick={() => setLightboxSnapshot(null)}
                  type="button"
                >
                  Close
                </button>
                <button
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] bg-[#F97316] px-3.5 py-1.5 text-xs font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04]"
                  onClick={() => {
                    const targetId = lightboxSnapshot.id;
                    setLightboxSnapshot(null);
                    openFlagComposer({ snapshotId: targetId });
                  }}
                  type="button"
                >
                  <Flag aria-hidden="true" className="size-3.5" />
                  Flag This Snapshot
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Evidence-Linked Integrity Flag Composer Modal */}
      {flagModalOpen && (
        <div
          aria-labelledby="flag-composer-title"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!createFlagMutation.isPending) setFlagModalOpen(false);
          }}
          role="dialog"
        >
          <div
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#121417]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <Flag aria-hidden="true" className="size-4 text-[#F97316]" />
                <h3
                  className="text-sm font-semibold text-[#090D16] dark:text-white"
                  id="flag-composer-title"
                >
                  Raise Integrity Flag
                </h3>
              </div>
              <button
                aria-label="Close integrity flag modal"
                className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-[#090D16] transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:hover:bg-[#202024]"
                disabled={createFlagMutation.isPending}
                onClick={() => setFlagModalOpen(false)}
                type="button"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>

            <form
              className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5"
              onSubmit={handleSubmitFlag}
            >
              <div className="flex flex-col gap-1.5">
                <label
                  className="text-xs font-medium text-[#090D16] dark:text-white"
                  htmlFor="flag-type-select"
                >
                  Flag Type
                </label>
                <select
                  className="min-h-9 w-full rounded-[8px] border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-[#090D16] focus:border-[#F97316] focus:outline-none dark:border-white/[0.08] dark:bg-[#161619] dark:text-white"
                  id="flag-type-select"
                  onChange={(event) => setFlagType(event.target.value)}
                  value={flagType}
                >
                  {FLAG_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              {snapshots.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <label
                    className="text-xs font-medium text-[#090D16] dark:text-white"
                    htmlFor="flag-snapshot-select"
                  >
                    Attach Camera Snapshot (optional)
                  </label>
                  <select
                    className="min-h-9 w-full rounded-[8px] border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-[#090D16] focus:border-[#F97316] focus:outline-none dark:border-white/[0.08] dark:bg-[#161619] dark:text-white"
                    id="flag-snapshot-select"
                    onChange={(event) => setFlagSnapshotId(event.target.value)}
                    value={flagSnapshotId}
                  >
                    <option value="">None</option>
                    {snapshots.map((snap, index) => (
                      <option key={snap.id} value={snap.id}>
                        Snapshot #{index + 1} ({formatElapsedMmSs(snap.elapsedSecs)} •{" "}
                        {formatTimeShort(snap.timestamp)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {selectedModalSnapshot && (
                <div className={`p-2.5 ${subSurfaceClass}`}>
                  <p className="mb-1.5 font-mono text-[11px] text-[#71717A]">
                    Attached Snapshot Preview •{" "}
                    {formatElapsedMmSs(selectedModalSnapshot.elapsedSecs)}
                  </p>
                  <div className="overflow-hidden rounded border border-slate-200 bg-black/10 dark:border-white/[0.08]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      alt="Attached snapshot preview"
                      className="max-h-40 w-full object-contain"
                      src={selectedModalSnapshot.imageUrl}
                    />
                  </div>
                </div>
              )}

              {audioSnapshots.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <label
                    className="text-xs font-medium text-[#090D16] dark:text-white"
                    htmlFor="flag-audio-select"
                  >
                    Attach Audio Clip (optional)
                  </label>
                  <select
                    className="min-h-9 w-full rounded-[8px] border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-[#090D16] focus:border-[#F97316] focus:outline-none dark:border-white/[0.08] dark:bg-[#161619] dark:text-white"
                    id="flag-audio-select"
                    onChange={(event) =>
                      setFlagAudioSnapshotId(event.target.value)
                    }
                    value={flagAudioSnapshotId}
                  >
                    <option value="">None</option>
                    {audioSnapshots.map((clip, index) => (
                      <option key={clip.id} value={clip.id}>
                        Audio Clip #{index + 1} ({formatElapsedMmSs(clip.elapsedSecs)} •{" "}
                        {clip.durationSecs}s)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {selectedModalAudio && (
                <div className={`p-2.5 ${subSurfaceClass}`}>
                  <p className="mb-1.5 font-mono text-[11px] text-[#71717A]">
                    Attached Audio Preview •{" "}
                    {formatElapsedMmSs(selectedModalAudio.elapsedSecs)} (
                    {selectedModalAudio.durationSecs}s)
                  </p>
                  <audio
                    className="w-full"
                    controls
                    preload="none"
                    src={selectedModalAudio.audioUrl}
                  />
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label
                  className="flex items-center justify-between text-xs font-medium text-[#090D16] dark:text-white"
                  htmlFor="flag-description-input"
                >
                  <span>Cheating Evidence Note</span>
                  <span className="font-mono text-[11px] text-[#71717A]">
                    Min 2 chars
                  </span>
                </label>
                <textarea
                  className="w-full resize-y rounded-[8px] border border-slate-200 bg-[#F8FAFC] p-2.5 text-xs leading-relaxed text-[#090D16] placeholder:text-[#71717A] focus:border-[#F97316] focus:outline-none dark:border-white/[0.08] dark:bg-[#161619] dark:text-white"
                  id="flag-description-input"
                  onChange={(event) => setFlagDescription(event.target.value)}
                  placeholder="Describe what is visible or audible in the evidence..."
                  required
                  rows={3}
                  value={flagDescription}
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-white/[0.08]">
                <button
                  className="inline-flex min-h-9 items-center rounded-[8px] border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#090D16] transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:hover:bg-[#202024]"
                  disabled={createFlagMutation.isPending}
                  onClick={() => setFlagModalOpen(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] bg-[#F97316] px-4 py-1.5 text-xs font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04] disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={
                    flagDescription.trim().length < 2 ||
                    createFlagMutation.isPending
                  }
                  type="submit"
                >
                  {createFlagMutation.isPending ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="size-3.5 animate-spin"
                    />
                  ) : (
                    <Flag aria-hidden="true" className="size-3.5" />
                  )}
                  Submit Integrity Flag
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
