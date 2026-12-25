"use client";

import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookmarkCheck,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  LoaderCircle,
  PencilLine,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  useCvBuilderBootstrap,
  useExportCvFile,
  useGenerateCvDraft,
  useSaveGeneratedCvToProfile,
} from "@/hooks";
import {
  createInitialWizardState,
  formatQuotaResetDate,
  isValidHttpUrl,
  normalizeOptionalHttpUrl,
  syncEditedDraftToWizardState,
  type CvWizardState,
} from "@/lib/cvBuilder";
import type {
  CvDraft,
  CvExportFormat,
  CvGenerateRequestInput,
  CvLanguageItem,
} from "@/types";
import { CvA4Preview } from "./CvA4Preview";
import { CvBuilderIntakeWizard } from "./CvBuilderIntakeWizard";
import { CvDraftEditor } from "./CvDraftEditor";

type ViewTab = "setup" | "generated";
type MobileWorkspacePane = "editor" | "preview";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const cardClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/[0.08] dark:bg-[#121417]";
const secondaryButtonClass =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#090D16] transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:border-white/10 dark:bg-[#121417] dark:text-white dark:hover:bg-[#1B1E22]";
const primaryButtonClass =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-3.5 py-2 text-xs font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:text-[#0B0C0E] dark:focus-visible:ring-offset-[#121417]";
const quietTextClass = "text-sm text-slate-600 dark:text-zinc-400";

function prepareDraftForExport(draft: CvDraft): {
  cleaned: CvDraft;
  errors: string[];
} {
  const errors: string[] = [];

  const fullName = draft.header.fullName.trim();
  if (!fullName) {
    errors.push("Header full name is required.");
  }

  const email = draft.header.email.trim();
  if (!email || !EMAIL_RE.test(email)) {
    errors.push("Header email must be a valid email address.");
  }

  const headerLinks = draft.header.links
    .map((link, idx) => {
      const label = link.label.trim();
      const rawUrl = link.url.trim();
      if (!label && !rawUrl) return null;
      if (!label) {
        errors.push(`Header link #${idx + 1} needs a label.`);
        return null;
      }
      const normalized = normalizeOptionalHttpUrl(rawUrl);
      if (!normalized || !isValidHttpUrl(normalized)) {
        errors.push(
          `Header link "${label}" has an invalid URL (use http:// or https://).`,
        );
        return null;
      }
      return { label, url: normalized };
    })
    .filter((item): item is { label: string; url: string } => item !== null);

  const skillGroups = draft.skillGroups
    .map((group) => ({
      category: group.category.trim() || "Technical Skills",
      skills: group.skills.map((skill) => skill.trim()).filter(Boolean),
    }))
    .filter((group) => group.skills.length > 0);

  const experience = draft.experience
    .map((exp, idx) => {
      const company = exp.company.trim();
      const role = exp.role.trim();
      const bullets = exp.bullets.map((b) => b.trim()).filter(Boolean);
      if (!company && !role && bullets.length === 0) return null;
      if (!company || !role) {
        errors.push(
          `Experience #${idx + 1} requires both role title and company name.`,
        );
        return null;
      }
      return {
        company,
        role,
        ...(exp.location?.trim() ? { location: exp.location.trim() } : {}),
        ...(exp.startDate?.trim() ? { startDate: exp.startDate.trim() } : {}),
        ...(!exp.current && exp.endDate?.trim()
          ? { endDate: exp.endDate.trim() }
          : {}),
        ...(exp.current ? { current: true } : {}),
        bullets,
      };
    })
    .filter((item): item is CvDraft["experience"][number] => item !== null);

  const projects = draft.projects
    .map((project, idx) => {
      const name = project.name.trim();
      const description = (project.description ?? "").trim().slice(0, 300);
      const techStack = project.techStack.map((t) => t.trim()).filter(Boolean);
      const highlights = project.highlights.map((h) => h.trim()).filter(Boolean);
      const rawRepoUrl = (project.repoUrl ?? "").trim();
      const rawDemoUrl = (project.liveDemoUrl ?? "").trim();

      if (
        !name &&
        !description &&
        !rawRepoUrl &&
        !rawDemoUrl &&
        techStack.length === 0 &&
        highlights.length === 0
      ) {
        return null;
      }

      if (!name) {
        errors.push(`Project #${idx + 1} requires a project name.`);
        return null;
      }

      let repoUrl: string | undefined;
      if (rawRepoUrl) {
        repoUrl = normalizeOptionalHttpUrl(rawRepoUrl);
        if (!repoUrl) {
          errors.push(
            `Project "${name}" has an invalid GitHub URL (use http:// or https://).`,
          );
        }
      }

      let liveDemoUrl: string | undefined;
      if (rawDemoUrl) {
        liveDemoUrl = normalizeOptionalHttpUrl(rawDemoUrl);
        if (!liveDemoUrl) {
          errors.push(
            `Project "${name}" has an invalid Live Demo URL (use http:// or https://).`,
          );
        }
      }

      return {
        name,
        ...(description ? { description } : {}),
        ...(repoUrl ? { repoUrl } : {}),
        ...(liveDemoUrl ? { liveDemoUrl } : {}),
        techStack,
        highlights,
      };
    })
    .filter((item): item is CvDraft["projects"][number] => item !== null);

  const education = draft.education
    .map((edu, idx) => {
      const institution = edu.institution.trim();
      const hasOtherData = Boolean(
        edu.degree?.trim() ||
          edu.fieldOfStudy?.trim() ||
          edu.result?.trim() ||
          edu.description?.trim(),
      );
      if (!institution && !hasOtherData) return null;
      if (!institution) {
        errors.push(`Education #${idx + 1} requires an institution name.`);
        return null;
      }
      return {
        institution,
        ...(edu.degree?.trim() ? { degree: edu.degree.trim() } : {}),
        ...(edu.fieldOfStudy?.trim()
          ? { fieldOfStudy: edu.fieldOfStudy.trim() }
          : {}),
        ...(edu.startDate?.trim() ? { startDate: edu.startDate.trim() } : {}),
        ...(!edu.current && edu.endDate?.trim()
          ? { endDate: edu.endDate.trim() }
          : {}),
        ...(edu.current ? { current: true } : {}),
        ...(edu.result?.trim() ? { result: edu.result.trim() } : {}),
        ...(edu.description?.trim()
          ? { description: edu.description.trim() }
          : {}),
      };
    })
    .filter((item): item is CvDraft["education"][number] => item !== null);

  const achievements = draft.achievements
    .map((ach, idx) => {
      const title = ach.title.trim();
      const rawProofUrl = (ach.proofUrl ?? "").trim();
      const hasOtherData = Boolean(
        ach.issuer?.trim() ||
          ach.date?.trim() ||
          ach.description?.trim() ||
          rawProofUrl,
      );
      if (!title && !hasOtherData) return null;
      if (!title) {
        errors.push(`Achievement #${idx + 1} requires a title.`);
        return null;
      }

      let proofUrl: string | undefined;
      if (rawProofUrl) {
        proofUrl = normalizeOptionalHttpUrl(rawProofUrl);
        if (!proofUrl) {
          errors.push(
            `Achievement "${title}" has an invalid Proof URL (use http:// or https://).`,
          );
        }
      }

      return {
        title,
        ...(ach.issuer?.trim() ? { issuer: ach.issuer.trim() } : {}),
        ...(ach.date?.trim() ? { date: ach.date.trim() } : {}),
        ...(ach.description?.trim()
          ? { description: ach.description.trim() }
          : {}),
        ...(proofUrl ? { proofUrl } : {}),
      };
    })
    .filter((item): item is CvDraft["achievements"][number] => item !== null);

  const seenLanguages = new Set<string>();
  const languages: CvLanguageItem[] = [];
  (draft.languages ?? []).forEach((item, idx) => {
    const language = item.language.trim().slice(0, 60);
    const proficiency = (item.proficiency ?? "").trim().slice(0, 80);
    if (!language && !proficiency) return;
    if (!language) {
      errors.push(`Language #${idx + 1} requires a language name.`);
      return;
    }
    const key = language.toLowerCase();
    if (seenLanguages.has(key) || languages.length >= 15) return;
    seenLanguages.add(key);
    languages.push({
      language,
      ...(proficiency ? { proficiency } : {}),
    });
  });

  const extraLinks = draft.extraLinks
    .map((link, idx) => {
      const label = link.label.trim();
      const rawUrl = link.url.trim();
      if (!label && !rawUrl) return null;
      if (!label) {
        errors.push(`Additional link #${idx + 1} needs a label.`);
        return null;
      }
      const normalized = normalizeOptionalHttpUrl(rawUrl);
      if (!normalized || !isValidHttpUrl(normalized)) {
        errors.push(
          `Additional link "${label}" has an invalid URL (use http:// or https://).`,
        );
        return null;
      }
      return { label, url: normalized };
    })
    .filter((item): item is { label: string; url: string } => item !== null);

  const cleaned: CvDraft = {
    header: {
      fullName,
      email,
      ...(draft.header.headline?.trim()
        ? { headline: draft.header.headline.trim() }
        : {}),
      ...(draft.header.phone?.trim()
        ? { phone: draft.header.phone.trim() }
        : {}),
      ...(draft.header.location?.trim()
        ? { location: draft.header.location.trim() }
        : {}),
      links: headerLinks,
    },
    summary: draft.summary.trim(),
    skillGroups,
    experience,
    projects,
    education,
    achievements,
    languages,
    extraLinks,
  };

  return { cleaned, errors };
}

export function CvBuilderView() {
  const {
    data: bootstrapRes,
    isLoading,
    isError,
    refetch,
  } = useCvBuilderBootstrap();
  const { mutateAsync: generateDraft, isPending: isGenerating } =
    useGenerateCvDraft();
  const { mutateAsync: exportCv, isPending: isExporting } = useExportCvFile();
  const { mutateAsync: saveToProfile, isPending: isSavingToProfile } =
    useSaveGeneratedCvToProfile();

  const [activeTab, setActiveTab] = useState<ViewTab>("setup");
  const [mobilePane, setMobilePane] = useState<MobileWorkspacePane>("preview");
  const [wizardOverride, setWizardOverride] = useState<CvWizardState | null>(
    null,
  );
  const [baseGeneratedDraft, setBaseGeneratedDraft] = useState<CvDraft | null>(
    null,
  );
  const [editedDraft, setEditedDraft] = useState<CvDraft | null>(null);
  const [usedFallback, setUsedFallback] = useState(false);
  const [exportFormatActive, setExportFormatActive] =
    useState<CvExportFormat | null>(null);
  const [saveFormat, setSaveFormat] = useState<CvExportFormat>("pdf");
  const [savedFormatLabel, setSavedFormatLabel] =
    useState<CvExportFormat | null>(null);
  const [exportErrors, setExportErrors] = useState<string[]>([]);

  const bootstrap = bootstrapRes?.data;
  const initialWizardState = useMemo(
    () => (bootstrap ? createInitialWizardState(bootstrap) : null),
    [bootstrap],
  );
  const wizardState = wizardOverride ?? initialWizardState;
  const sourceDraft = baseGeneratedDraft ?? bootstrap?.latestDraft ?? null;
  const activeDraft = editedDraft ?? sourceDraft;
  const hasLocalEdits = editedDraft !== null;

  const handleGenerate = async (payload: CvGenerateRequestInput) => {
    try {
      const response = await generateDraft(payload);
      if (response?.data?.draft) {
        const nextDraft = response.data.draft;
        setBaseGeneratedDraft(nextDraft);
        setEditedDraft(null);
        setUsedFallback(Boolean(response.data.usedFallback));
        setSavedFormatLabel(null);
        setExportErrors([]);
        if (bootstrap) {
          setWizardOverride((prev) =>
            syncEditedDraftToWizardState(
              prev ?? createInitialWizardState(bootstrap),
              nextDraft,
              bootstrap.repos,
            ),
          );
        }
        setActiveTab("generated");
        setMobilePane("preview");
      }
    } catch {
      // Errors are surfaced via gooeyToast inside useGenerateCvDraft
    }
  };

  const handleExport = async (format: CvExportFormat) => {
    if (!activeDraft || isExporting) return;
    const { cleaned, errors } = prepareDraftForExport(activeDraft);
    if (errors.length > 0) {
      setExportErrors(errors);
      return;
    }

    setExportErrors([]);
    setExportFormatActive(format);
    try {
      await exportCv({ draft: cleaned, format });
    } catch {
      // Errors are surfaced via gooeyToast inside useExportCvFile
    } finally {
      setExportFormatActive(null);
    }
  };

  const handleSaveToProfile = async () => {
    if (!activeDraft || isSavingToProfile) return;
    const { cleaned, errors } = prepareDraftForExport(activeDraft);
    if (errors.length > 0) {
      setExportErrors(errors);
      return;
    }

    setExportErrors([]);
    try {
      await saveToProfile({ draft: cleaned, format: saveFormat });
      setSavedFormatLabel(saveFormat);
    } catch {
      // Errors are surfaced via gooeyToast inside useSaveGeneratedCvToProfile
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[calc(100svh-4rem)] w-full min-w-0 overflow-x-clip">
        <div className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-5">
          <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]" />
          <div className="h-12 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]" />
          <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]" />
        </div>
      </div>
    );
  }

  if (isError || !bootstrap) {
    return (
      <div className="min-h-[calc(100svh-4rem)] w-full min-w-0 overflow-x-clip text-[#090D16] dark:text-white">
        <div className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-4">
          <div className={cardClass} role="alert">
            <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300">
                  <AlertCircle aria-hidden="true" className="size-5" />
                </span>
                <div>
                  <h1 className="text-base font-semibold">
                    Could not load CV Builder
                  </h1>
                  <p className={`mt-0.5 ${quietTextClass}`}>
                    We failed to retrieve your profile, synced skills, and
                    repositories. Please try again.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void refetch()}
                className={secondaryButtonClass}
              >
                <RefreshCw aria-hidden="true" className="size-4" />
                Retry
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const { quota } = bootstrap;
  const resetDateText = formatQuotaResetDate(quota.resetAt);
  const quotaBadgeClass =
    quota.remaining <= 0
      ? "border-red-300 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200"
      : quota.remaining === 1
        ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
        : "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200";

  return (
    <div className="min-h-[calc(100svh-4rem)] w-full min-w-0 overflow-x-clip text-[#090D16] dark:text-white">
      <div className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-5 sm:gap-6">
        <header
          className="flex min-w-0 flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-white/10"
          data-tour="candidate-cv-builder"
        >
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-[#090D16] sm:text-3xl dark:text-white">
              ATS CV Builder
            </h1>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600 dark:text-zinc-400">
              Build a clean, recruiter-ready CV from your profile, synced GitHub
              work, and custom links — without platform scores.
            </p>
          </div>

          <div
            className={`inline-flex w-fit shrink-0 flex-col rounded-xl border px-3.5 py-2 sm:items-end ${quotaBadgeClass}`}
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums">
              <Sparkles aria-hidden="true" className="size-3.5 shrink-0" />
              {quota.remaining} / {quota.limit} AI generations left this month
            </span>
            <span className="mt-0.5 text-[11px] opacity-85">
              {quota.tier} plan
              {resetDateText ? ` · Resets ${resetDateText}` : ""}
            </span>
          </div>
        </header>

        {/* Top View Tabs */}
        <div
          role="tablist"
          aria-label="CV Builder views"
          className="inline-flex w-full max-w-md rounded-xl border border-slate-200 bg-[#F8FAFC] p-1 dark:border-white/[0.08] dark:bg-[#0B0C0E]"
          data-tour="candidate-cv-builder-tabs"
        >
          <button
            type="button"
            role="tab"
            data-tour="cv-tab-setup"
            aria-selected={activeTab === "setup"}
            onClick={() => setActiveTab("setup")}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              activeTab === "setup"
                ? "bg-white text-[#090D16] shadow-sm dark:bg-[#121417] dark:text-white"
                : "text-slate-600 hover:text-[#090D16] dark:text-zinc-400 dark:hover:text-white"
            }`}
          >
            <Sparkles aria-hidden="true" className="size-4 shrink-0" />
            1. Setup &amp; Inputs
          </button>
          <button
            type="button"
            role="tab"
            data-tour="cv-tab-generate"
            aria-selected={activeTab === "generated"}
            disabled={!activeDraft}
            onClick={() => {
              if (activeDraft) setActiveTab("generated");
            }}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${
              activeTab === "generated"
                ? "bg-white text-[#090D16] shadow-sm dark:bg-[#121417] dark:text-white"
                : "text-slate-600 hover:text-[#090D16] dark:text-zinc-400 dark:hover:text-white"
            }`}
          >
            <FileText aria-hidden="true" className="size-4 shrink-0" />
            2. Generated CV
          </button>
        </div>

        <div data-tour="cv-builder-workspace" className="min-w-0">
        {activeTab === "setup" && wizardState ? (
          <CvBuilderIntakeWizard
            bootstrap={bootstrap}
            state={wizardState}
            onChange={setWizardOverride}
            isGenerating={isGenerating}
            onGenerate={handleGenerate}
          />
        ) : activeDraft ? (
          <div className="flex min-w-0 flex-col gap-4">
            {/* Sticky Export & Save Action Bar */}
            <div className="sticky top-2 z-20 flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white/95 p-3.5 shadow-sm backdrop-blur lg:flex-row lg:items-center lg:justify-between dark:border-white/10 dark:bg-[#121417]/95">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("setup")}
                  className={secondaryButtonClass}
                >
                  <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
                  Back to Setup
                </button>
                {hasLocalEdits && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditedDraft(null);
                      setExportErrors([]);
                      if (sourceDraft) {
                        setWizardOverride((prev) =>
                          syncEditedDraftToWizardState(
                            prev ?? createInitialWizardState(bootstrap),
                            sourceDraft,
                            bootstrap.repos,
                          ),
                        );
                      }
                    }}
                    className={secondaryButtonClass}
                  >
                    <RotateCcw aria-hidden="true" className="size-3.5 shrink-0" />
                    Reset to Generated
                  </button>
                )}
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                  Unlimited free edits &amp; downloads — no quota used
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-tour="cv-download-pdf-btn"
                  disabled={isExporting}
                  onClick={() => void handleExport("pdf")}
                  className={secondaryButtonClass}
                >
                  {isExporting && exportFormatActive === "pdf" ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="size-4 animate-spin shrink-0"
                    />
                  ) : (
                    <Download aria-hidden="true" className="size-4 shrink-0" />
                  )}
                  Download PDF
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => void handleExport("docx")}
                  className={secondaryButtonClass}
                >
                  {isExporting && exportFormatActive === "docx" ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="size-4 animate-spin shrink-0"
                    />
                  ) : (
                    <Download aria-hidden="true" className="size-4 shrink-0" />
                  )}
                  Download DOCX
                </button>

                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    aria-label="Profile CV save format"
                    value={saveFormat}
                    onChange={(e) => {
                      const { value } = e.target;
                      setSaveFormat(value === "docx" ? "docx" : "pdf");
                    }}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-[#090D16] outline-none focus:border-[#F97316] dark:border-white/10 dark:bg-[#0B0C0E] dark:text-white"
                  >
                    <option value="pdf">PDF</option>
                    <option value="docx">DOCX</option>
                  </select>
                  <button
                    type="button"
                    data-tour="cv-save-profile-btn"
                    disabled={isSavingToProfile}
                    onClick={() => void handleSaveToProfile()}
                    className={primaryButtonClass}
                  >
                    {isSavingToProfile ? (
                      <LoaderCircle
                        aria-hidden="true"
                        className="size-4 animate-spin shrink-0"
                      />
                    ) : (
                      <BookmarkCheck
                        aria-hidden="true"
                        className="size-4 shrink-0"
                      />
                    )}
                    Save as My Profile CV
                  </button>
                </div>
              </div>
            </div>

            {savedFormatLabel && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-100"
              >
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
                  Saved as your active profile CV ({savedFormatLabel.toUpperCase()}).
                </span>
                <Link
                  href="/candidate/profile"
                  className="inline-flex items-center gap-1 font-semibold text-emerald-900 underline underline-offset-2 hover:text-emerald-700 dark:text-emerald-200 dark:hover:text-white"
                >
                  View on My Profile
                  <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                </Link>
              </div>
            )}

            {usedFallback && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-100">
                <AlertTriangle
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300"
                />
                <p>
                  AI polishing was temporarily unavailable, so this clean ATS
                  draft was assembled directly from your profile, synced
                  repositories, and custom inputs. You can edit every section
                  below before exporting.
                </p>
              </div>
            )}

            {exportErrors.length > 0 && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-200"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-red-700 dark:text-red-300"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold">
                      Please fix these issues before exporting or saving:
                    </p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
                      {exportErrors.map((err, idx) => (
                        <li key={idx}>{err}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {/* Mobile / Tablet Pane Toggle (< xl) */}
            <div
              role="tablist"
              aria-label="CV workspace pane"
              className="inline-flex w-full rounded-xl border border-slate-200 bg-[#F8FAFC] p-1 xl:hidden dark:border-white/[0.08] dark:bg-[#0B0C0E]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mobilePane === "editor"}
                onClick={() => setMobilePane("editor")}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  mobilePane === "editor"
                    ? "bg-white text-[#090D16] shadow-sm dark:bg-[#121417] dark:text-white"
                    : "text-slate-600 hover:text-[#090D16] dark:text-zinc-400 dark:hover:text-white"
                }`}
              >
                <PencilLine aria-hidden="true" className="size-4 shrink-0" />
                Edit Draft
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobilePane === "preview"}
                onClick={() => setMobilePane("preview")}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  mobilePane === "preview"
                    ? "bg-white text-[#090D16] shadow-sm dark:bg-[#121417] dark:text-white"
                    : "text-slate-600 hover:text-[#090D16] dark:text-zinc-400 dark:hover:text-white"
                }`}
              >
                <Eye aria-hidden="true" className="size-4 shrink-0" />
                Live A4 Preview
              </button>
            </div>

            {/* Split-Screen Editor + Live A4 Preview */}
            <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-12 xl:items-start xl:gap-6">
              <div
                className={`min-w-0 xl:col-span-5 xl:block ${
                  mobilePane === "editor" ? "block" : "hidden"
                }`}
              >
                <CvDraftEditor
                  draft={activeDraft}
                  onChange={(next) => {
                    setEditedDraft(next);
                    setWizardOverride((prev) =>
                      syncEditedDraftToWizardState(
                        prev ?? createInitialWizardState(bootstrap),
                        next,
                        bootstrap.repos,
                      ),
                    );
                    if (exportErrors.length > 0) setExportErrors([]);
                  }}
                />
              </div>

              <div
                className={`min-w-0 xl:sticky xl:top-24 xl:col-span-7 xl:block xl:max-h-[calc(100svh-7rem)] xl:overflow-y-auto xl:pr-1 ${
                  mobilePane === "preview" ? "block" : "hidden"
                }`}
              >
                <CvA4Preview draft={activeDraft} />
              </div>
            </div>
          </div>
        ) : null}
        </div>
      </div>
    </div>
  );
}
