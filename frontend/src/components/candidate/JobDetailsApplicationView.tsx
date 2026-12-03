"use client";

import {
  ArrowDown,
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  Check,
  CircleAlert,
  Clock3,
  FileText,
  GitBranch,
  Info,
  LockKeyhole,
  MapPin,
  Network,
  ShieldCheck,
  Target,
  Upload,
  Users,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const cardClassName =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/10 dark:bg-[#141414]";
const secondaryButtonClassName =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:border-white/15 dark:bg-[#141414] dark:text-slate-100 dark:hover:bg-[#1B1E22]";
const primaryButtonClassName =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-bold text-zinc-950 transition-colors hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#0B0C0E] dark:focus-visible:ring-offset-[#141414]";
const quietTextClassName = "text-sm leading-relaxed text-slate-600 dark:text-zinc-400";
const eyebrowClassName =
  "text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-zinc-400";
const maximumCvSize = 10 * 1024 * 1024;
const skillRequirementRows = [
  {
    skill: "Go Concurrency & Channels",
    weight: "35%",
    sourceLabel: "AST Proofline",
    sourceText: "Link repository to verify AST lines",
    sourceClassName: "text-sky-700 dark:text-sky-400",
  },
  {
    skill: "Distributed Consensus & Raft",
    weight: "30%",
    sourceLabel: "Commit Grounding",
    sourceText: "No repository commit linked yet",
    sourceClassName: "text-sky-700 dark:text-sky-400",
  },
  {
    skill: "High-Throughput Network & gRPC",
    weight: "20%",
    sourceLabel: "Protocol Specs",
    sourceText: "Link service definitions to verify",
    sourceClassName: "text-sky-700 dark:text-sky-400",
  },
  {
    skill: "Linux Kernel & eBPF Telemetry",
    weight: "15%",
    sourceLabel: "Partial / Unlinked",
    sourceText:
      "Connect kernel telemetry traces or complete Proctored Mobile Exam",
    sourceClassName: "text-amber-700 dark:text-amber-400",
  },
] as const;
const responsibilityTemplates = [
  "Define role-specific service and system responsibilities when requisition data is synced.",
  "Own implementation and maintenance expectations once the role scope is available.",
  "Contribute to reliability, performance, and quality goals as specified by the hiring team.",
  "Document design decisions, tests, and operational practices for assigned systems.",
] as const;
const technicalExpectationTemplates = [
  "Language and runtime requirements will be provided with the requisition.",
  "Distributed-systems expectations will be provided with the requisition.",
  "Networking and storage requirements will be provided with the requisition.",
  "Testing, observability, and performance criteria will be provided with the requisition.",
] as const;

function getRoleTitle(jobId: string) {
  const normalized = jobId
    .replace(/^(?:job|req)[-_]/i, "")
    .replace(/[-_]+/g, " ")
    .trim();

  if (
    !normalized ||
    /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(normalized) ||
    /^\d+$/.test(normalized)
  ) {
    return "Role details unavailable";
  }

  return normalized
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface JobDetailsApplicationViewProps {
  jobId: string;
}

export function JobDetailsApplicationView({
  jobId,
}: JobDetailsApplicationViewProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [cvError, setCvError] = useState("");
  const [pageMessage, setPageMessage] = useState("");
  const [submissionMessage, setSubmissionMessage] = useState("");
  const cvInputRef = useRef<HTMLInputElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const roleTitle = getRoleTitle(jobId);
  const requisitionId = jobId.trim() || "Unlinked requisition";
  const canSubmit = Boolean(cvFile);

  useEffect(() => {
    if (!isDrawerOpen) return;

    const activeElement = document.activeElement;
    previousFocusRef.current =
      activeElement instanceof HTMLElement ? activeElement : null;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsDrawerOpen(false);
        return;
      }

      if (event.key !== "Tab") return;
      const drawer = drawerRef.current;
      if (!drawer) return;

      const focusableElements = Array.from(
        drawer.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusableElements.length === 0) {
        event.preventDefault();
        return;
      }

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      if (
        event.shiftKey &&
        document.activeElement === firstElement &&
        lastElement
      ) {
        event.preventDefault();
        lastElement.focus();
      } else if (
        !event.shiftKey &&
        document.activeElement === lastElement &&
        firstElement
      ) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousBodyOverflow;
      if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [isDrawerOpen]);

  const handleCvSelection = (file?: File) => {
    if (!file) return;

    const fileExtension = file.name.split(".").pop()?.toLowerCase();
    if (fileExtension !== "pdf" && fileExtension !== "docx") {
      setCvError("Choose a PDF or DOCX file.");
      return;
    }
    if (file.size > maximumCvSize) {
      setCvError("The file is larger than the 10 MB limit.");
      return;
    }

    setCvFile(file);
    setCvError("");
    setSubmissionMessage("");
  };

  const openCvPicker = () => cvInputRef.current?.click();

  const saveForLater = () => {
    setPageMessage("Draft state remains available while this page is open.");
    setIsDrawerOpen(false);
  };

  const submitLocalPreview = () => {
    if (!canSubmit) return;
    setSubmissionMessage(
      "Local preview only: the dossier is ready, but no application was sent to a service.",
    );
  };

  return (
    <div className="min-w-0 overflow-x-clip">
      <div className="flex min-w-0 flex-col gap-3 border-b border-slate-200 bg-slate-50 px-3 py-3 dark:border-white/10 dark:bg-[#0B0C0E] sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Link
            href="/candidate/jobs"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:border-white/10 dark:bg-[#141414] dark:text-slate-100 dark:hover:bg-[#1B1E22]"
          >
            <ArrowRight aria-hidden="true" className="size-4 rotate-180" />
            Back to Jobs
          </Link>
          <span className="h-5 w-px bg-slate-300 dark:bg-white/15" />
          <span className="max-w-full break-all rounded-md bg-sky-50 px-2 py-1 font-mono text-xs font-semibold text-sky-800 dark:bg-sky-500/15 dark:text-sky-300">
            Job ID: {requisitionId}
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
            <CircleAlert aria-hidden="true" className="size-3.5 shrink-0" />
            Requisition details unlinked
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            setPageMessage("");
            setIsDrawerOpen(true);
          }}
          className={`${primaryButtonClassName} w-full shrink-0 sm:w-auto`}
        >
          <FileText aria-hidden="true" className="size-4" />
          Open Application Dossier
        </button>
      </div>

      {pageMessage && (
        <p
          role="status"
          className="mx-3 mt-3 rounded-lg border border-emerald-500/30 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300 sm:mx-4"
        >
          {pageMessage}
        </p>
      )}

      {submissionMessage && (
        <p
          role="status"
          className="mx-3 mt-3 rounded-lg border border-sky-500/30 bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:bg-sky-500/10 dark:text-sky-300 sm:mx-4"
        >
          {submissionMessage}
        </p>
      )}

      <div className="mx-auto grid w-full min-w-0 max-w-[1440px] grid-cols-1 gap-4 px-3 py-4 sm:gap-5 sm:px-4 sm:py-6 lg:grid-cols-12 lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5 lg:col-span-8">
          <section className={`${cardClassName} relative overflow-hidden`}>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-20 -top-20 size-56 rounded-full bg-orange-500/10 blur-3xl"
            />
            <div className="relative flex min-w-0 flex-col gap-5">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-orange-500/30 bg-orange-500/15 text-orange-700 dark:text-orange-400">
                    <BriefcaseBusiness
                      aria-hidden="true"
                      className="size-5"
                    />
                  </span>
                  <div className="min-w-0">
                    <p className={eyebrowClassName}>Job details</p>
                    <h1 className="mt-1 break-words text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
                      {roleTitle}
                    </h1>
                    <p className={`mt-1 ${quietTextClassName}`}>
                      Company details are not available for this requisition.
                    </p>
                  </div>
                </div>
                <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                  <Clock3 aria-hidden="true" className="size-3.5 shrink-0" />
                  Posting details pending
                </span>
              </div>

              <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  {
                    label: "Compensation",
                    value: "Not provided",
                    icon: BriefcaseBusiness,
                    color: "text-slate-600 dark:text-slate-300",
                  },
                  {
                    label: "Location",
                    value: "Not provided",
                    icon: MapPin,
                    color: "text-sky-700 dark:text-sky-400",
                  },
                  {
                    label: "Experience",
                    value: "Not provided",
                    icon: Target,
                    color: "text-indigo-700 dark:text-indigo-400",
                  },
                  {
                    label: "Application sync",
                    value: "0 quota consumed",
                    icon: BadgeCheck,
                    color: "text-emerald-700 dark:text-emerald-400",
                  },
                ].map(({ label, value, icon: Icon, color }) => (
                  <div
                    key={label}
                    className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#0B0C0E]"
                  >
                    <span className={`flex items-center gap-1.5 text-xs font-semibold ${color}`}>
                      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                      {label}
                    </span>
                    <span className="mt-1 block break-words text-sm font-bold text-slate-900 dark:text-slate-100">
                      {value}
                    </span>
                    {label === "Application sync" && (
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-600 dark:text-zinc-400">
                        Cached AST reuse
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="flex min-w-0 items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-50 p-4 dark:bg-amber-500/10 sm:p-5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-400">
              <ShieldCheck aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                Proctored Assessment Requirement
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-amber-900/90 dark:text-amber-200/90">
                Assessment requirements are not linked to this job yet. Any
                required proctored code exam will be shown in the dossier before
                submission.
              </p>
            </div>
          </section>

          <section className={cardClassName}>
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2.5">
                <Target
                  aria-hidden="true"
                  className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400"
                />
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Grounded Evidence-Fit Analysis
                  </h2>
                  <p className={`mt-1 ${quietTextClassName}`}>
                    Algorithmic verification across linked Git repositories
                    and validated unit tests
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-300">
                Uninitialized
              </span>
            </div>

            <div className="mt-4 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-amber-500/30 bg-amber-50 px-3 py-2 dark:bg-amber-500/10">
              <span className="font-mono text-base font-bold tabular-nums text-amber-800 dark:text-amber-300">
                0% Grounded Fit
              </span>
              <span className="text-xs font-medium text-amber-900 dark:text-amber-200">
                (Non-binding screening fit)
              </span>
            </div>

            <div className="mt-4 flex min-w-0 flex-col gap-3">
              {skillRequirementRows.map((row) => (
                <article
                  key={row.skill}
                  className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#0B0C0E] sm:p-4"
                >
                  <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <h3 className="break-words text-sm font-bold text-slate-900 dark:text-slate-100">
                        {row.skill}
                      </h3>
                      <span className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:border-white/10 dark:bg-[#141414] dark:text-slate-300">
                        Weight: {row.weight}
                      </span>
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">
                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                        Candidate: -- / 100
                      </span>
                      <span className="rounded-full border border-amber-500/30 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                        Awaiting Evidence
                      </span>
                    </div>
                  </div>
                  <p
                    className={`mt-2 flex min-w-0 items-start gap-1.5 text-xs leading-relaxed ${row.sourceClassName}`}
                  >
                    <GitBranch
                      aria-hidden="true"
                      className="mt-0.5 size-3.5 shrink-0"
                    />
                    <span className="min-w-0 break-words">
                      <span className="font-semibold">{row.sourceLabel}:</span>{" "}
                      {row.sourceText}
                    </span>
                  </p>
                  <div
                    className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"
                    role="progressbar"
                    aria-label={`${row.skill} evidence, awaiting evidence`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={0}
                  >
                    <div className="h-full w-0 rounded-full bg-emerald-500" />
                  </div>
                  <p className="mt-1 text-right font-mono text-[10px] text-slate-600 dark:text-zinc-400">
                    0%
                  </p>
                </article>
              ))}
            </div>
          </section>

          <section className={cardClassName}>
            <div>
              <div className="flex min-w-0 items-center gap-2">
                <BriefcaseBusiness
                  aria-hidden="true"
                  className="size-5 shrink-0 text-orange-600 dark:text-orange-400"
                />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Role Specifications &amp; Responsibilities
                </h2>
              </div>
              <p className={`mt-1 ${quietTextClassName}`}>
                Role scope and technical expectations will populate once
                requisition metadata is synced.
              </p>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#0B0C0E] sm:p-4">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                    <Network
                      aria-hidden="true"
                      className="size-4 shrink-0 text-sky-600 dark:text-sky-400"
                    />
                    Target Architecture Topology (Sub-5ms Latency SLA)
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                    Illustrative role blueprint only; these targets are not
                    verified against this requisition.
                  </p>
                </div>
                <span className="shrink-0 rounded-md border border-sky-500/30 bg-sky-50 px-2 py-1 font-mono text-xs font-semibold text-sky-800 dark:bg-sky-500/15 dark:text-sky-300">
                  100k req/sec
                </span>
              </div>
              <div className="mt-4 grid min-w-0 grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
                {[
                  {
                    label: "Ingress Gateway",
                    detail: "Entry node · blueprint placeholder",
                  },
                  {
                    label: "Raft Consensus Core",
                    detail: "Core service · blueprint placeholder",
                  },
                  {
                    label: "Storage LSM Engine",
                    detail: "Storage node · blueprint placeholder",
                  },
                ].map(({ label, detail }, index) => (
                  <div key={label} className="contents">
                    <div className="min-w-0 rounded-lg border border-sky-500/20 bg-white p-3 dark:bg-[#141414]">
                      <span className="block break-words text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {label}
                      </span>
                      <span className="mt-1 block text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                        {detail}
                      </span>
                    </div>
                    {index < 2 && (
                      <span
                        aria-hidden="true"
                        className="flex justify-center text-sky-600 dark:text-sky-400"
                      >
                        <ArrowDown className="size-4 sm:hidden" />
                        <ArrowRight className="hidden size-4 sm:block" />
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
              <section className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Core Responsibilities
                </h3>
                <ul className="mt-3 flex min-w-0 flex-col gap-2.5">
                  {responsibilityTemplates.map((item) => (
                    <li
                      key={item}
                      className="flex min-w-0 items-start gap-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
                    >
                      <span className="mt-0.5 shrink-0 font-bold text-orange-600 dark:text-orange-400">
                        •
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Technical Expectations
                </h3>
                <ul className="mt-3 flex min-w-0 flex-col gap-2.5">
                  {technicalExpectationTemplates.map((item) => (
                    <li
                      key={item}
                      className="flex min-w-0 items-start gap-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
                    >
                      <span className="mt-0.5 shrink-0 font-bold text-sky-700 dark:text-sky-400">
                        •
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-4 sm:gap-5 lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
          <section className={cardClassName}>
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-orange-500/30 bg-orange-500/15 text-base font-bold text-orange-700 dark:text-orange-400">
                C
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                  Candidate Account
                </h2>
                <p className="mt-0.5 break-words text-xs text-slate-600 dark:text-zinc-400">
                  @unassigned • Unverified Candidate
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                Unverified
              </span>
            </div>
          </section>

          <section className={cardClassName}>
            <div className="flex min-w-0 items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Candidate Quick-Apply
              </h2>
              <span className="rounded-full border border-amber-500/30 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                Not started
              </span>
            </div>
            <div className="mt-4 flex min-w-0 items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#0B0C0E]">
              <Zap
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-orange-600 dark:text-orange-400"
              />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Zero Sync Quota Drain
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                  Applying can reuse previously indexed AST evidence without
                  starting a new repository sync. This dossier currently has no
                  linked repositories; quota consumed remains 0.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPageMessage("");
                setIsDrawerOpen(true);
              }}
              className={`${primaryButtonClassName} mt-4 w-full`}
            >
              Apply with Stored Dossier
              <ArrowRight aria-hidden="true" className="size-4" />
            </button>
            <p className="mt-3 text-center text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              Review the CV snapshot, evidence, and submission state before
              continuing.
            </p>
          </section>

          <section className={cardClassName}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Grounding Repositories
              </h2>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                0 Linked
              </span>
            </div>
            <div className="mt-3 flex min-w-0 flex-col gap-2">
              {[
                {
                  label: "Primary Repository Slot",
                  description:
                    "Connect a GitHub repository in Profile to parse AST concurrency & core primitives",
                },
                {
                  label: "Secondary Repository Slot",
                  description:
                    "Optional secondary repository for distributed consensus or service proofline grounding",
                },
              ].map(({ label, description }) => (
                <div
                  key={label}
                  className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#0B0C0E]"
                >
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <span className="flex min-w-0 items-start gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <GitBranch
                        aria-hidden="true"
                        className="mt-0.5 size-3.5 shrink-0 text-sky-600 dark:text-sky-400"
                      />
                      <span className="break-words">{label}</span>
                    </span>
                    <span className="shrink-0 rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:border-white/15 dark:bg-[#141414] dark:text-slate-300">
                      Unlinked
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                    {description}
                  </p>
                </div>
              ))}
            </div>
            <Link
              href="/candidate/profile"
              className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-orange-700 hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:text-orange-400 dark:hover:text-orange-300"
            >
              Manage sources in profile
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </section>

          <section className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-[#141414]">
            <div className="flex items-center gap-2">
              <ShieldCheck
                aria-hidden="true"
                className="size-4 shrink-0 text-orange-500"
              />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                TalentGraph Grounded Truth
              </h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              Deterministic scores are mathematical projections based strictly
              on your indexed source code and CV tokens. They do not constitute
              automated hiring decisions; final selections are made directly by
              the hiring leadership.
            </p>
          </section>

          <section className="min-w-0 space-y-2 px-1 py-1 text-xs">
            <div className="flex min-w-0 items-start justify-between gap-3">
              <span className="shrink-0 text-slate-600 dark:text-zinc-400">
                Requisition UUID
              </span>
              <span className="text-right font-semibold text-slate-900 dark:text-slate-100">
                Pending sync
              </span>
            </div>
            <div className="flex min-w-0 items-start justify-between gap-3">
              <span className="shrink-0 text-slate-600 dark:text-zinc-400">
                Posting Hash
              </span>
              <span className="text-right font-semibold text-slate-900 dark:text-slate-100">
                Not verified yet
              </span>
            </div>
            <div className="flex min-w-0 items-start justify-between gap-3">
              <span className="shrink-0 text-slate-600 dark:text-zinc-400">
                Screening SLA
              </span>
              <span className="text-right font-semibold text-emerald-600 dark:text-emerald-400">
                Under 48 Hours
              </span>
            </div>
          </section>
        </aside>

        <section className={`${cardClassName} lg:col-span-12`}>
          <div className="flex items-center gap-2">
            <Users
              aria-hidden="true"
              className="size-5 shrink-0 text-indigo-600 dark:text-indigo-400"
            />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Engineering Team Structure
            </h2>
          </div>
          <p className={`mt-2 ${quietTextClassName}`}>
            Team structure and reporting lines will populate once requisition
            metadata is synced.
          </p>
        </section>
      </div>

      {isDrawerOpen && (
        <>
          <button
            type="button"
            aria-label="Close application dossier"
            onClick={() => setIsDrawerOpen(false)}
            className="fixed inset-0 z-40 cursor-default bg-slate-950/60 backdrop-blur-sm"
          />
          <aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="dossier-title"
            aria-describedby="dossier-description"
            className="fixed inset-y-0 right-0 z-50 flex h-dvh w-full min-w-0 flex-col overflow-hidden border-l border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#0B0C0E] sm:max-w-xl"
          >
            <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-4 dark:border-white/10 dark:bg-[#141414] sm:px-6">
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h2
                      id="dossier-title"
                      className="text-lg font-bold leading-tight text-slate-900 dark:text-slate-100"
                    >
                      Application Dossier Dispatch
                    </h2>
                    <span className="max-w-full break-all rounded-md bg-orange-100 px-2 py-1 font-mono text-[10px] font-bold text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">
                      {requisitionId}
                    </span>
                  </div>
                  <p
                    id="dossier-description"
                    className="mt-1 break-words text-xs leading-relaxed text-slate-600 dark:text-zinc-400"
                  >
                    Target: {roleTitle}
                  </p>
                </div>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  aria-label="Close dossier"
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-200 dark:hover:bg-[#1B1E22]"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              </div>
            </header>

            <nav
              aria-label="Application dossier steps"
              className="grid shrink-0 grid-cols-3 gap-1 border-b border-slate-200 bg-slate-50 px-3 py-3 dark:border-white/10 dark:bg-[#121417] sm:gap-2 sm:px-5"
            >
              {[
                {
                  number: 1,
                  label: "CV Snapshot",
                  status: cvFile ? "Attached" : "Pending",
                  className: cvFile
                    ? "bg-emerald-500 text-zinc-950 dark:text-white"
                    : "bg-amber-500/15 text-amber-800 dark:text-amber-300",
                  statusClassName: cvFile
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-amber-700 dark:text-amber-400",
                },
                {
                  number: 2,
                  label: "Git AST Evidence",
                  status: "0 linked",
                  className:
                    "bg-sky-500/15 text-sky-800 dark:text-sky-300",
                  statusClassName: "text-sky-700 dark:text-sky-400",
                },
                {
                  number: 3,
                  label: "Review & Lock",
                  status: "Uninitialized",
                  className: "bg-orange-500 text-zinc-950 dark:text-[#0B0C0E]",
                  statusClassName: "text-orange-700 dark:text-orange-400",
                },
              ].map(({ number, label, status, className, statusClassName }) => (
                <div
                  key={number}
                  className="flex min-w-0 items-start gap-1.5 sm:gap-2"
                >
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${className}`}
                  >
                    {number === 1 && cvFile ? (
                      <Check aria-hidden="true" className="size-3.5" />
                    ) : (
                      number
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block break-words text-[11px] font-bold leading-tight text-slate-900 dark:text-slate-100 sm:text-xs">
                      {number}. {label}
                    </span>
                    <span
                      className={`mt-1 block break-words text-[10px] font-semibold leading-tight ${statusClassName}`}
                    >
                      {status}
                    </span>
                  </span>
                </div>
              ))}
            </nav>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
              <section aria-labelledby="cv-snapshot-title">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3
                    id="cv-snapshot-title"
                    className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100"
                  >
                    <FileText
                      aria-hidden="true"
                      className="size-4 text-orange-600 dark:text-orange-400"
                    />
                    Step 1: Bound CV Snapshot
                  </h3>
                  <span
                    className={`text-xs font-semibold ${
                      cvFile
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-amber-700 dark:text-amber-400"
                    }`}
                  >
                    {cvFile ? "Attached locally" : "Not attached"}
                  </span>
                </div>
                <div className={`${cardClassName} mt-3 flex items-center gap-3`}>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-orange-500/25 bg-orange-50 text-orange-700 dark:bg-orange-500/10 dark:text-orange-400">
                    <FileText aria-hidden="true" className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    {cvFile ? (
                      <>
                        <p className="break-all text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {cvFile.name}
                        </p>
                        <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                          {formatFileSize(cvFile.size)} · Attached to this page
                          session only
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          No CV snapshot attached yet
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                          PDF or DOCX, up to 10 MB. The file stays in this
                          browser session; no upload or parsing is performed.
                        </p>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={openCvPicker}
                    className={`${secondaryButtonClassName} min-h-9 shrink-0 px-2.5 text-xs sm:px-3`}
                  >
                    <Upload aria-hidden="true" className="size-3.5" />
                    {cvFile ? "Replace File" : "Attach CV"}
                  </button>
                </div>
                <input
                  ref={cvInputRef}
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="sr-only"
                  aria-label="Attach a CV snapshot"
                  onChange={(event) => {
                    handleCvSelection(event.currentTarget.files?.[0]);
                    event.currentTarget.value = "";
                  }}
                />
                {cvError && (
                  <p
                    role="alert"
                    className="mt-2 text-sm font-medium text-red-700 dark:text-red-400"
                  >
                    {cvError}
                  </p>
                )}
              </section>

              <section aria-labelledby="repository-evidence-title">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3
                    id="repository-evidence-title"
                    className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100"
                  >
                    <GitBranch
                      aria-hidden="true"
                      className="size-4 text-sky-600 dark:text-sky-400"
                    />
                    Step 2: Linked Repository Evidence
                  </h3>
                  <span className="rounded-md border border-emerald-500/30 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                    0 Quota Consumed
                  </span>
                </div>
                <div className={`${cardClassName} mt-3`}>
                  <div className="flex items-start gap-2.5">
                    <GitBranch
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        No GitHub repositories linked yet • 0 Quota Consumed
                      </p>
                      <p className={`mt-1 ${quietTextClassName}`}>
                        No repository or commit data is attached to this
                        dossier.
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-sky-500/25 bg-sky-50 p-3 dark:bg-sky-500/10">
                    <Info
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-sky-700 dark:text-sky-400"
                    />
                    <p className="text-xs leading-relaxed text-sky-900 dark:text-sky-200">
                      Zero-quota-drain cached AST reuse: applying can reference
                      previously indexed evidence without starting a new GitHub
                      sync. No repositories are currently available to reuse.
                    </p>
                  </div>
                  <Link
                    href="/candidate/profile"
                    onClick={() => setIsDrawerOpen(false)}
                    className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-orange-700 hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:text-orange-400 dark:hover:text-orange-300"
                  >
                    Manage repositories in profile
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                </div>
              </section>

              <section aria-labelledby="submission-review-title">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3
                    id="submission-review-title"
                    className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100"
                  >
                    <LockKeyhole
                      aria-hidden="true"
                      className="size-4 text-sky-600 dark:text-sky-400"
                    />
                    Step 3: Verification &amp; Submission Review
                  </h3>
                  <span className="rounded-md border border-sky-500/30 bg-sky-50 px-2 py-1 text-[10px] font-semibold text-sky-800 dark:bg-sky-500/15 dark:text-sky-300">
                    Cryptographic integrity
                  </span>
                </div>
                <div className={`${cardClassName} mt-3 space-y-4`}>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#0B0C0E]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Deterministic Fit Projection
                      </span>
                      <span className="font-mono text-lg font-bold tabular-nums text-slate-700 dark:text-slate-300">
                        --%
                      </span>
                    </div>
                    <div
                      className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"
                      role="progressbar"
                      aria-label="Deterministic fit projection, uninitialized"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={0}
                    >
                      <div className="h-full w-0 rounded-full bg-orange-500" />
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                      Projection is unavailable until CV, repository evidence,
                      and job requirements are linked.
                    </p>
                  </div>

                  <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/25 bg-amber-50 p-3 dark:bg-amber-500/10">
                    <LockKeyhole
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400"
                    />
                    <div>
                      <h4 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                        Immutable Snapshot Lock
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-amber-900/90 dark:text-amber-200/90">
                        A submission should reference the selected CV snapshot
                        and linked repository evidence. No snapshot is locked
                        until an application service confirms submission.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-50 px-3 py-2 dark:bg-amber-500/10">
                    <span className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      <ShieldCheck
                        aria-hidden="true"
                        className="size-4 shrink-0 text-amber-700 dark:text-amber-400"
                      />
                      Proctored Code Exam Queue
                    </span>
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                      Requirement details unavailable
                    </span>
                  </div>
                </div>
              </section>
            </div>

            <footer className="shrink-0 border-t border-slate-200 bg-white px-4 py-4 dark:border-white/10 dark:bg-[#141414] sm:px-6">
              <div className="mb-3 flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                <Info
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400"
                />
                <p>
                  AI supports screening and fit explanation. Human hiring
                  managers make final interview and offer decisions.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={saveForLater}
                  className={`${secondaryButtonClassName} w-full sm:w-auto`}
                >
                  Save for Later
                </button>
                <button
                  type="button"
                  onClick={submitLocalPreview}
                  disabled={!canSubmit}
                  className={`${primaryButtonClassName} min-w-0 flex-1 whitespace-normal text-center leading-tight`}
                >
                  Submit Application with Stored Dossier (0 Quota)
                </button>
              </div>
              {!canSubmit && (
                <p className="mt-2 text-center text-xs text-slate-600 dark:text-zinc-400">
                  Attach a CV snapshot to enable this local preview action.
                </p>
              )}
              {submissionMessage && (
                <p
                  role="status"
                  className="mt-2 text-xs leading-relaxed text-sky-800 dark:text-sky-300"
                >
                  {submissionMessage}
                </p>
              )}
            </footer>
          </aside>
        </>
      )}
    </div>
  );
}
