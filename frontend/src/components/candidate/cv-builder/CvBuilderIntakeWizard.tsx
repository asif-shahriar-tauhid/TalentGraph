"use client";

import {
  AlertCircle,
  AlertTriangle,
  Award,
  BriefcaseBusiness,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  GraduationCap,
  Info,
  Languages,
  Link2,
  LoaderCircle,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { GithubIcon } from "@/asset/svg/GithubIcon";
import {
  createEmptyPendingDrafts,
  formatCvMissingFields,
  formatQuotaResetDate,
  isValidHttpUrl,
  mergePendingInputsIntoWizardState,
  normalizeOptionalHttpUrl,
  type CvWizardPendingDrafts,
  type CvWizardState,
} from "@/lib/cvBuilder";
import type {
  CvAchievementInput,
  CvBootstrapData,
  CvEducationItem,
  CvExperienceItem,
  CvExtraLinkInput,
  CvGenerateRequestInput,
  CvLanguageItem,
  CvProjectInput,
  CvRepoOverrideInput,
} from "@/types";

export interface CvBuilderIntakeWizardProps {
  bootstrap: CvBootstrapData;
  state: CvWizardState;
  onChange: (next: CvWizardState) => void;
  isGenerating: boolean;
  onGenerate: (payload: CvGenerateRequestInput) => Promise<void>;
}

type WizardSection = "profile" | "background" | "projects";

const MAX_CV_REPOS = 30;
const MAX_EDUCATION_ITEMS = 30;
const MAX_EXTRA_SKILLS = 50;
const MAX_EXPERIENCE_ITEMS = 15;
const MAX_EXPERIENCE_BULLETS = 10;
const MAX_ACHIEVEMENTS = 20;
const MAX_LANGUAGES = 15;
const MAX_EXTRA_LINKS = 15;
const MAX_EXTRA_PROJECTS = 20;
const MAX_PROJECT_TECH = 25;

const cardClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/[0.08] dark:bg-[#121417]";
const subCardClass =
  "min-w-0 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 sm:p-4 dark:border-white/[0.08] dark:bg-[#0B0C0E]";
const inputClass =
  "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#090D16] outline-none placeholder:text-slate-500 focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-[#F97316]";
const textareaClass = `${inputClass} min-h-[84px] resize-y`;
const secondaryButtonClass =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#090D16] transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-[#121417] dark:text-white dark:hover:bg-[#1B1E22]";
const primaryButtonClass =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-4 py-2 text-sm font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#0B0C0E] dark:focus-visible:ring-offset-[#121417]";
const fieldLabelClass =
  "mb-1.5 block text-xs font-semibold text-slate-700 dark:text-zinc-300";
const quietTextClass = "text-sm text-slate-600 dark:text-zinc-400";
const eyebrowClass =
  "text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-zinc-400";

function formatProfileLinkLabel(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "Link";
  const lower = trimmed.toLowerCase();
  if (lower === "github") return "GitHub";
  if (lower === "linkedin") return "LinkedIn";
  if (lower === "portfolio") return "Portfolio";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function CvBuilderIntakeWizard({
  bootstrap,
  state,
  onChange,
  isGenerating,
  onGenerate,
}: CvBuilderIntakeWizardProps) {
  const [activeSection, setActiveSection] = useState<WizardSection>("profile");
  const [repoSearch, setRepoSearch] = useState("");

  // Inline validation errors (transient UI state only)
  const [educationError, setEducationError] = useState("");
  const [extraSkillError, setExtraSkillError] = useState("");
  const [experienceError, setExperienceError] = useState("");
  const [achievementError, setAchievementError] = useState("");
  const [languageError, setLanguageError] = useState("");
  const [extraLinkError, setExtraLinkError] = useState("");
  const [repoSelectionError, setRepoSelectionError] = useState("");
  const [extraProjectError, setExtraProjectError] = useState("");
  const [submitErrors, setSubmitErrors] = useState<string[]>([]);

  const emptyPending = createEmptyPendingDrafts();
  const {
    targetRole,
    phone,
    location,
    customSummaryNote,
    education: educationList,
    educationDirty,
    extraSkills,
    experience: experienceList,
    achievements,
    languages,
    extraLinks,
    selectedRepoUrls,
    repoOverrides,
    extraProjects,
    pending,
  } = state;
  const {
    educationDraft,
    experienceDraft,
    achievementDraft,
    languageDraft,
    extraLinkDraft,
    extraProjectDraft,
    extraSkillInput,
  } = pending;

  const updateState = (patch: Partial<CvWizardState>) => {
    onChange({ ...state, ...patch });
  };

  const updatePending = (patch: Partial<CvWizardPendingDrafts>) => {
    onChange({
      ...state,
      pending: { ...state.pending, ...patch },
    });
  };

  const missingFieldLabels = useMemo(
    () => formatCvMissingFields(bootstrap.profileReadiness.missingFields),
    [bootstrap.profileReadiness.missingFields],
  );

  const profileLinkEntries = useMemo(
    () =>
      Object.entries(bootstrap.profile.links).filter(([, url]) =>
        isValidHttpUrl(url),
      ),
    [bootstrap.profile.links],
  );

  const selectedRepoSet = useMemo(
    () => new Set(selectedRepoUrls),
    [selectedRepoUrls],
  );

  const selectedRepoCount = selectedRepoSet.size;
  const isAtRepoCap = selectedRepoCount >= MAX_CV_REPOS;
  const syncedRepoCount = useMemo(
    () => bootstrap.repos.filter((repo) => repo.hasSyncedAnalysis).length,
    [bootstrap.repos],
  );

  const visibleRepos = useMemo(() => {
    const query = repoSearch.trim().toLowerCase();
    if (!query) return bootstrap.repos;
    return bootstrap.repos.filter(
      (repo) =>
        repo.repoName.toLowerCase().includes(query) ||
        repo.repoUrl.toLowerCase().includes(query) ||
        repo.languages.some((lang) => lang.toLowerCase().includes(query)) ||
        repo.dependencies.some((dep) => dep.toLowerCase().includes(query)),
    );
  }, [bootstrap.repos, repoSearch]);

  const resetDateText = formatQuotaResetDate(bootstrap.quota.resetAt);
  const isQuotaExhausted = bootstrap.quota.remaining <= 0;
  const isFreeTier = bootstrap.quota.tier === "FREE";

  // --- Section 1 handlers ---
  const handleAddEducation = () => {
    const institution = educationDraft.institution.trim();
    if (!institution) {
      setEducationError("Institution name is required.");
      return;
    }
    if (educationList.length >= MAX_EDUCATION_ITEMS) {
      setEducationError(
        `You can add at most ${MAX_EDUCATION_ITEMS} academic entries.`,
      );
      return;
    }

    const entry: CvEducationItem = {
      institution,
      ...(educationDraft.degree.trim()
        ? { degree: educationDraft.degree.trim() }
        : {}),
      ...(educationDraft.fieldOfStudy.trim()
        ? { fieldOfStudy: educationDraft.fieldOfStudy.trim() }
        : {}),
      ...(educationDraft.startDate.trim()
        ? { startDate: educationDraft.startDate.trim() }
        : {}),
      ...(!educationDraft.current && educationDraft.endDate.trim()
        ? { endDate: educationDraft.endDate.trim() }
        : {}),
      ...(educationDraft.current ? { current: true } : {}),
      ...(educationDraft.result.trim()
        ? { result: educationDraft.result.trim() }
        : {}),
      ...(educationDraft.description.trim()
        ? { description: educationDraft.description.trim() }
        : {}),
    };

    onChange({
      ...state,
      education: [...educationList, entry],
      educationDirty: true,
      pending: { ...pending, educationDraft: emptyPending.educationDraft },
    });
    setEducationError("");
  };

  const handleRemoveEducation = (index: number) => {
    updateState({
      education: educationList.filter((_, idx) => idx !== index),
      educationDirty: true,
    });
  };

  // --- Section 2 handlers ---
  const handleAddExtraSkill = () => {
    const raw = extraSkillInput.trim();
    if (!raw) {
      setExtraSkillError("Enter a skill name to add.");
      return;
    }
    const candidates = raw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (candidates.length === 0) {
      setExtraSkillError("Enter a skill name to add.");
      return;
    }
    if (candidates.some((item) => item.length > 60)) {
      setExtraSkillError("Skill name cannot exceed 60 characters.");
      return;
    }

    const existingKeys = new Set([
      ...bootstrap.syncedSkills.map((s) => s.name.trim().toLowerCase()),
      ...extraSkills.map((s) => s.trim().toLowerCase()),
    ]);
    const additions: string[] = [];
    for (const candidate of candidates) {
      if (extraSkills.length + additions.length >= MAX_EXTRA_SKILLS) {
        setExtraSkillError(`You can add at most ${MAX_EXTRA_SKILLS} extra skills.`);
        break;
      }
      const key = candidate.toLowerCase();
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      additions.push(candidate);
    }

    if (additions.length === 0) {
      setExtraSkillError(`"${raw}" is already included in your skills.`);
      return;
    }

    onChange({
      ...state,
      extraSkills: [...extraSkills, ...additions],
      pending: { ...pending, extraSkillInput: "" },
    });
    setExtraSkillError("");
  };

  const handleAddExperience = () => {
    const company = experienceDraft.company.trim();
    const role = experienceDraft.role.trim();
    if (!company || !role) {
      setExperienceError("Company name and role title are required.");
      return;
    }
    if (experienceList.length >= MAX_EXPERIENCE_ITEMS) {
      setExperienceError(
        `You can add at most ${MAX_EXPERIENCE_ITEMS} experience entries.`,
      );
      return;
    }

    const bullets = experienceDraft.bulletsText
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•]\s*/, "").trim())
      .filter(Boolean)
      .slice(0, MAX_EXPERIENCE_BULLETS)
      .map((line) => line.slice(0, 320));

    const entry: CvExperienceItem = {
      company,
      role,
      ...(experienceDraft.location.trim()
        ? { location: experienceDraft.location.trim() }
        : {}),
      ...(experienceDraft.startDate.trim()
        ? { startDate: experienceDraft.startDate.trim() }
        : {}),
      ...(!experienceDraft.current && experienceDraft.endDate.trim()
        ? { endDate: experienceDraft.endDate.trim() }
        : {}),
      ...(experienceDraft.current ? { current: true } : {}),
      bullets,
    };

    onChange({
      ...state,
      experience: [...experienceList, entry],
      pending: { ...pending, experienceDraft: emptyPending.experienceDraft },
    });
    setExperienceError("");
  };

  const handleAddAchievement = () => {
    const title = achievementDraft.title.trim();
    if (!title) {
      setAchievementError("Achievement or certification title is required.");
      return;
    }
    if (achievements.length >= MAX_ACHIEVEMENTS) {
      setAchievementError(
        `You can add at most ${MAX_ACHIEVEMENTS} achievements.`,
      );
      return;
    }

    const rawProofUrl = achievementDraft.proofUrl.trim();
    let normalizedProofUrl: string | undefined;
    if (rawProofUrl) {
      normalizedProofUrl = normalizeOptionalHttpUrl(rawProofUrl);
      if (!normalizedProofUrl) {
        setAchievementError(
          "Proof URL must be a valid http:// or https:// link.",
        );
        return;
      }
    }

    const entry: CvAchievementInput = {
      title,
      ...(achievementDraft.issuer.trim()
        ? { issuer: achievementDraft.issuer.trim() }
        : {}),
      ...(achievementDraft.date.trim()
        ? { date: achievementDraft.date.trim() }
        : {}),
      ...(achievementDraft.description.trim()
        ? { description: achievementDraft.description.trim() }
        : {}),
      ...(normalizedProofUrl ? { proofUrl: normalizedProofUrl } : {}),
    };

    onChange({
      ...state,
      achievements: [...achievements, entry],
      pending: { ...pending, achievementDraft: emptyPending.achievementDraft },
    });
    setAchievementError("");
  };

  const handleAddLanguage = () => {
    const language = languageDraft.language.trim();
    const proficiency = languageDraft.proficiency.trim();
    if (!language) {
      setLanguageError("Language name is required.");
      return;
    }
    if (languages.length >= MAX_LANGUAGES) {
      setLanguageError(`You can add at most ${MAX_LANGUAGES} languages.`);
      return;
    }
    const lower = language.toLowerCase();
    if (languages.some((item) => item.language.trim().toLowerCase() === lower)) {
      setLanguageError(`"${language}" is already in your languages list.`);
      return;
    }

    const entry: CvLanguageItem = {
      language: language.slice(0, 60),
      ...(proficiency ? { proficiency: proficiency.slice(0, 80) } : {}),
    };

    onChange({
      ...state,
      languages: [...languages, entry],
      pending: { ...pending, languageDraft: emptyPending.languageDraft },
    });
    setLanguageError("");
  };

  const handleAddExtraLink = () => {
    const label = extraLinkDraft.label.trim();
    const rawUrl = extraLinkDraft.url.trim();
    if (!label || !rawUrl) {
      setExtraLinkError("Both link label and URL are required.");
      return;
    }
    if (extraLinks.length >= MAX_EXTRA_LINKS) {
      setExtraLinkError(`You can add at most ${MAX_EXTRA_LINKS} extra links.`);
      return;
    }

    const normalizedUrl = normalizeOptionalHttpUrl(rawUrl);
    if (!normalizedUrl || !isValidHttpUrl(normalizedUrl)) {
      setExtraLinkError("Enter a valid http:// or https:// URL.");
      return;
    }

    onChange({
      ...state,
      extraLinks: [...extraLinks, { label, url: normalizedUrl }],
      pending: { ...pending, extraLinkDraft: emptyPending.extraLinkDraft },
    });
    setExtraLinkError("");
  };

  // --- Section 3 handlers ---
  const handleToggleRepo = (repoUrl: string) => {
    const currentlySelected = selectedRepoSet.has(repoUrl);
    if (!currentlySelected && selectedRepoCount >= MAX_CV_REPOS) {
      setRepoSelectionError(
        `You can attach up to ${MAX_CV_REPOS} GitHub repositories per CV. Deselect one to add another.`,
      );
      return;
    }
    setRepoSelectionError("");
    const nextUrls = currentlySelected
      ? selectedRepoUrls.filter((url) => url !== repoUrl)
      : [...selectedRepoUrls, repoUrl];
    updateState({ selectedRepoUrls: nextUrls });
  };

  const handleSelectSyncedRepos = () => {
    const nextUrls = bootstrap.repos
      .filter((repo) => repo.hasSyncedAnalysis)
      .slice(0, MAX_CV_REPOS)
      .map((repo) => repo.repoUrl);
    setRepoSelectionError("");
    updateState({ selectedRepoUrls: nextUrls });
  };

  const handleClearRepos = () => {
    setRepoSelectionError("");
    updateState({ selectedRepoUrls: [] });
  };

  const updateRepoOverride = (
    repoUrl: string,
    field: keyof CvRepoOverrideInput,
    value: string,
  ) => {
    updateState({
      repoOverrides: {
        ...repoOverrides,
        [repoUrl]: {
          ...(repoOverrides[repoUrl] ?? {}),
          [field]: value,
        },
      },
    });
  };

  const handleAddExtraProject = () => {
    const repoName = extraProjectDraft.repoName.trim();
    if (!repoName) {
      setExtraProjectError("Project name is required.");
      return;
    }
    if (extraProjects.length >= MAX_EXTRA_PROJECTS) {
      setExtraProjectError(
        `You can add at most ${MAX_EXTRA_PROJECTS} additional projects.`,
      );
      return;
    }

    const rawRepoUrl = extraProjectDraft.repoUrl.trim();
    let normalizedRepoUrl: string | undefined;
    if (rawRepoUrl) {
      normalizedRepoUrl = normalizeOptionalHttpUrl(rawRepoUrl);
      if (!normalizedRepoUrl) {
        setExtraProjectError(
          "Repository URL must be a valid http:// or https:// link.",
        );
        return;
      }
    }

    const rawLiveDemoUrl = extraProjectDraft.liveDemoUrl.trim();
    let normalizedLiveDemoUrl: string | undefined;
    if (rawLiveDemoUrl) {
      normalizedLiveDemoUrl = normalizeOptionalHttpUrl(rawLiveDemoUrl);
      if (!normalizedLiveDemoUrl) {
        setExtraProjectError(
          "Live demo URL must be a valid http:// or https:// link.",
        );
        return;
      }
    }

    const techStack = extraProjectDraft.techStackText
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, MAX_PROJECT_TECH)
      .map((item) => item.slice(0, 60));

    const entry: CvProjectInput = {
      repoName,
      ...(normalizedRepoUrl ? { repoUrl: normalizedRepoUrl } : {}),
      ...(normalizedLiveDemoUrl ? { liveDemoUrl: normalizedLiveDemoUrl } : {}),
      ...(techStack.length > 0 ? { techStack } : {}),
      ...(extraProjectDraft.customNote.trim()
        ? { customNote: extraProjectDraft.customNote.trim() }
        : {}),
    };

    onChange({
      ...state,
      extraProjects: [...extraProjects, entry],
      pending: { ...pending, extraProjectDraft: emptyPending.extraProjectDraft },
    });
    setExtraProjectError("");
  };

  // --- Submit handler ---
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isGenerating || isQuotaExhausted) return;

    // Auto-capture any typed-but-unadded pending inputs before validating/sending
    const syncedSkillNames = bootstrap.syncedSkills.map((s) => s.name);
    const { merged, errors: pendingErrors } = mergePendingInputsIntoWizardState(
      state,
      syncedSkillNames,
    );
    if (pendingErrors.length > 0) {
      setSubmitErrors(pendingErrors);
      return;
    }

    onChange(merged);

    const errors: string[] = [];
    const mergedSelectedRepoUrls = Array.from(
      new Set(merged.selectedRepoUrls),
    ).slice(0, MAX_CV_REPOS);

    // Validate selected repo overrides
    const normalizedRepoOverrides: Record<string, CvRepoOverrideInput> = {};
    for (const repoUrl of mergedSelectedRepoUrls) {
      const override = merged.repoOverrides[repoUrl];
      if (!override) continue;

      const rawLiveDemo = override.liveDemoUrl?.trim() ?? "";
      const rawNote = override.customNote?.trim() ?? "";
      let liveDemoUrl: string | undefined;

      if (rawLiveDemo) {
        liveDemoUrl = normalizeOptionalHttpUrl(rawLiveDemo);
        if (!liveDemoUrl) {
          const repoLabel =
            bootstrap.repos.find((r) => r.repoUrl === repoUrl)?.repoName ??
            repoUrl;
          errors.push(
            `Repository "${repoLabel}" has an invalid Live Demo URL. Use a valid http:// or https:// URL.`,
          );
        }
      }

      if (liveDemoUrl || rawNote) {
        normalizedRepoOverrides[repoUrl] = {
          ...(liveDemoUrl ? { liveDemoUrl } : {}),
          ...(rawNote ? { customNote: rawNote } : {}),
        };
      }
    }

    // Validate extraProjects URLs
    const normalizedExtraProjects: CvProjectInput[] = [];
    for (const project of merged.extraProjects) {
      let repoUrl: string | undefined;
      if (project.repoUrl?.trim()) {
        repoUrl = normalizeOptionalHttpUrl(project.repoUrl);
        if (!repoUrl) {
          errors.push(
            `Project "${project.repoName}" has an invalid Repository URL.`,
          );
        }
      }

      let liveDemoUrl: string | undefined;
      if (project.liveDemoUrl?.trim()) {
        liveDemoUrl = normalizeOptionalHttpUrl(project.liveDemoUrl);
        if (!liveDemoUrl) {
          errors.push(
            `Project "${project.repoName}" has an invalid Live Demo URL.`,
          );
        }
      }

      normalizedExtraProjects.push({
        repoName: project.repoName.trim(),
        ...(repoUrl ? { repoUrl } : {}),
        ...(liveDemoUrl ? { liveDemoUrl } : {}),
        ...(project.techStack && project.techStack.length > 0
          ? { techStack: project.techStack }
          : {}),
        ...(project.customNote?.trim()
          ? { customNote: project.customNote.trim() }
          : {}),
      });
    }

    // Validate achievements proofUrl
    const normalizedAchievements: CvAchievementInput[] = [];
    for (const item of merged.achievements) {
      let proofUrl: string | undefined;
      if (item.proofUrl?.trim()) {
        proofUrl = normalizeOptionalHttpUrl(item.proofUrl);
        if (!proofUrl) {
          errors.push(
            `Achievement "${item.title}" has an invalid Proof URL.`,
          );
        }
      }
      normalizedAchievements.push({
        title: item.title.trim(),
        ...(item.issuer?.trim() ? { issuer: item.issuer.trim() } : {}),
        ...(item.date?.trim() ? { date: item.date.trim() } : {}),
        ...(item.description?.trim()
          ? { description: item.description.trim() }
          : {}),
        ...(proofUrl ? { proofUrl } : {}),
      });
    }

    // Validate extraLinks URLs
    const normalizedExtraLinks: CvExtraLinkInput[] = [];
    for (const link of merged.extraLinks) {
      const normalizedUrl = normalizeOptionalHttpUrl(link.url);
      if (!normalizedUrl || !isValidHttpUrl(normalizedUrl)) {
        errors.push(`Extra link "${link.label}" has an invalid URL.`);
      } else {
        normalizedExtraLinks.push({
          label: link.label.trim(),
          url: normalizedUrl,
        });
      }
    }

    if (errors.length > 0) {
      setSubmitErrors(errors);
      return;
    }

    setSubmitErrors([]);

    const payload: CvGenerateRequestInput = {
      ...(merged.targetRole.trim()
        ? { targetRole: merged.targetRole.trim() }
        : {}),
      ...(merged.phone.trim() ? { phone: merged.phone.trim() } : {}),
      ...(merged.location.trim() ? { location: merged.location.trim() } : {}),
      ...(merged.customSummaryNote.trim()
        ? { customSummaryNote: merged.customSummaryNote.trim() }
        : {}),
      selectedRepoUrls: mergedSelectedRepoUrls,
      extraProjects: normalizedExtraProjects,
      repoOverrides: normalizedRepoOverrides,
      experience: merged.experience,
      ...(merged.educationDirty || merged.education.length > 0
        ? { educationOverride: merged.education }
        : {}),
      extraSkills: merged.extraSkills,
      achievements: normalizedAchievements,
      languages: merged.languages,
      extraLinks: normalizedExtraLinks,
    };

    await onGenerate(payload);
  };

  const sectionTabs: Array<{
    id: WizardSection;
    title: string;
    subtitle: string;
    badge?: string;
  }> = [
    {
      id: "profile",
      title: "1. Profile & Academics",
      subtitle: "Readiness, education & role",
      badge: `${educationList.length}`,
    },
    {
      id: "background",
      title: "2. Experience & Links",
      subtitle: "Skills, languages & proof",
      badge: `${
        extraSkills.length +
        experienceList.length +
        achievements.length +
        languages.length +
        extraLinks.length
      }`,
    },
    {
      id: "projects",
      title: "3. Repos & Projects",
      subtitle: `Up to ${MAX_CV_REPOS} GitHub repos`,
      badge: `${selectedRepoCount + extraProjects.length}`,
    },
  ];

  return (
    <form className="flex min-w-0 flex-col gap-5" onSubmit={handleSubmit}>
      {/* Section navigation */}
      <nav
        aria-label="CV Builder intake sections"
        className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3"
        data-tour="cv-builder-sections"
      >
        {sectionTabs.map((tab) => {
          const isActive = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              aria-current={isActive ? "step" : undefined}
              className={`flex min-w-0 items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] ${
                isActive
                  ? "border-[#F97316] bg-orange-50/70 text-[#090D16] dark:border-[#F97316] dark:bg-orange-950/25 dark:text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-300 dark:hover:bg-[#1B1E22]"
              }`}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{tab.title}</p>
                <p className="truncate text-xs text-slate-600 dark:text-zinc-400">
                  {tab.subtitle}
                </p>
              </div>
              {tab.badge !== undefined && (
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                    isActive
                      ? "bg-[#F97316] text-[#090D16] dark:text-[#0B0C0E]"
                      : "bg-slate-100 text-slate-700 dark:bg-[#1B1E22] dark:text-zinc-300"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* SECTION 1: Profile Readiness & Academic Background */}
      {activeSection === "profile" && (
        <div className="flex min-w-0 flex-col gap-5">
          <section
            aria-labelledby="cv-profile-readiness-heading"
            className={cardClass}
          >
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/10">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#E85D04] dark:bg-orange-950/50 dark:text-[#F97316]">
                  <UserCheck aria-hidden="true" className="size-5" />
                </span>
                <div className="min-w-0">
                  <h2
                    id="cv-profile-readiness-heading"
                    className="text-base font-semibold"
                  >
                    Profile Readiness Summary
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-zinc-400">
                    Auto-pulled from your TalentGraph account (read-only)
                  </p>
                </div>
              </div>
              <Link
                href="/candidate/profile"
                className={secondaryButtonClass}
              >
                Edit in My Profile
                <ExternalLink aria-hidden="true" className="size-3.5" />
              </Link>
            </div>

            {!bootstrap.profileReadiness.isComplete &&
              missingFieldLabels.length > 0 && (
                <div
                  role="status"
                  className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-100"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        Complete these items on My Profile for best results
                      </p>
                      <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs">
                        {missingFieldLabels.map((label) => (
                          <li key={label}>{label}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}

            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className={subCardClass}>
                <p className={eyebrowClass}>Full name</p>
                <p className="mt-1 break-words text-sm font-semibold">
                  {bootstrap.profile.fullName || "Not set"}
                </p>
              </div>
              <div className={subCardClass}>
                <p className={eyebrowClass}>Email</p>
                <p className="mt-1 break-all text-sm font-semibold">
                  {bootstrap.profile.email || "Not set"}
                </p>
              </div>
              <div className={`${subCardClass} sm:col-span-2 lg:col-span-1`}>
                <p className={eyebrowClass}>Professional headline</p>
                <p className="mt-1 break-words text-sm font-semibold">
                  {bootstrap.profile.headline || "Not set"}
                </p>
              </div>
            </div>

            {profileLinkEntries.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className={eyebrowClass}>Profile links:</span>
                {profileLinkEntries.map(([key, url]) => (
                  <a
                    key={key}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex max-w-full items-center gap-1 rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-[#B94F0B] hover:underline dark:border-white/10 dark:bg-[#0B0C0E] dark:text-orange-300"
                  >
                    <span className="truncate">
                      {formatProfileLinkLabel(key)}
                    </span>
                    <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </section>

          <section
            aria-labelledby="cv-target-role-heading"
            className={cardClass}
          >
            <div className="mb-4 border-b border-slate-200 pb-3 dark:border-white/10">
              <h2 id="cv-target-role-heading" className="text-base font-semibold">
                Target Role &amp; Contact Extras
              </h2>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Optional details to tailor your CV header and summary
              </p>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0 sm:col-span-2">
                <label className={fieldLabelClass} htmlFor="cv-target-role">
                  Target role
                </label>
                <input
                  id="cv-target-role"
                  type="text"
                  maxLength={150}
                  className={inputClass}
                  placeholder="e.g. Full-Stack Software Engineer"
                  value={targetRole}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateState({ targetRole: value });
                  }}
                />
              </div>
              <div className="min-w-0">
                <label className={fieldLabelClass} htmlFor="cv-phone">
                  Phone (optional)
                </label>
                <input
                  id="cv-phone"
                  type="tel"
                  maxLength={40}
                  className={inputClass}
                  placeholder="e.g. +880 1XXX-XXXXXX"
                  value={phone}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateState({ phone: value });
                  }}
                />
              </div>
              <div className="min-w-0">
                <label className={fieldLabelClass} htmlFor="cv-location">
                  Location (optional)
                </label>
                <input
                  id="cv-location"
                  type="text"
                  maxLength={120}
                  className={inputClass}
                  placeholder="e.g. Dhaka, Bangladesh"
                  value={location}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateState({ location: value });
                  }}
                />
              </div>
              <div className="min-w-0 sm:col-span-2">
                <label className={fieldLabelClass} htmlFor="cv-summary-note">
                  Custom summary focus note (optional)
                </label>
                <textarea
                  id="cv-summary-note"
                  maxLength={600}
                  className={textareaClass}
                  placeholder="e.g. Emphasize TypeScript backend architecture, PostgreSQL, and production REST APIs."
                  value={customSummaryNote}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateState({ customSummaryNote: value });
                  }}
                />
              </div>
            </div>
          </section>

          <section aria-labelledby="cv-education-heading" className={cardClass}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#E85D04] dark:bg-orange-950/50 dark:text-[#F97316]">
                  <GraduationCap aria-hidden="true" className="size-5" />
                </span>
                <div>
                  <h2
                    id="cv-education-heading"
                    className="text-base font-semibold"
                  >
                    Academic Background
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-zinc-400">
                    Add multiple institutions and exact results (pre-filled from
                    My Profile)
                  </p>
                </div>
              </div>
              {educationDirty && (
                <button
                  type="button"
                  onClick={() => {
                    updateState({
                      education: bootstrap.profile.education.map((entry) => ({
                        ...entry,
                      })),
                      educationDirty: false,
                    });
                    setEducationError("");
                  }}
                  className={secondaryButtonClass}
                >
                  <RotateCcw aria-hidden="true" className="size-3.5" />
                  Reset to profile
                </button>
              )}
            </div>

            <div className={subCardClass}>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  aria-label="Institution name"
                  maxLength={200}
                  className={inputClass}
                  placeholder="Institution *"
                  value={educationDraft.institution}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      educationDraft: { ...educationDraft, institution: value },
                    });
                  }}
                />
                <input
                  aria-label="Degree"
                  maxLength={150}
                  className={inputClass}
                  placeholder="Degree (e.g. B.Sc.)"
                  value={educationDraft.degree}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      educationDraft: { ...educationDraft, degree: value },
                    });
                  }}
                />
                <input
                  aria-label="Field of study"
                  maxLength={150}
                  className={inputClass}
                  placeholder="Field of study (e.g. Computer Science)"
                  value={educationDraft.fieldOfStudy}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      educationDraft: {
                        ...educationDraft,
                        fieldOfStudy: value,
                      },
                    });
                  }}
                />
                <input
                  aria-label="Result or CGPA"
                  maxLength={100}
                  className={inputClass}
                  placeholder="Result (e.g. CGPA 3.85 / 4.00)"
                  value={educationDraft.result}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      educationDraft: { ...educationDraft, result: value },
                    });
                  }}
                />
                <input
                  aria-label="Start date"
                  maxLength={50}
                  className={inputClass}
                  placeholder="Start date (e.g. 2021)"
                  value={educationDraft.startDate}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      educationDraft: { ...educationDraft, startDate: value },
                    });
                  }}
                />
                <div className="flex min-w-0 flex-col gap-2">
                  <input
                    aria-label="End date"
                    maxLength={50}
                    disabled={educationDraft.current}
                    className={`${inputClass} disabled:opacity-60`}
                    placeholder={
                      educationDraft.current
                        ? "Present"
                        : "End date (e.g. 2025)"
                    }
                    value={educationDraft.current ? "" : educationDraft.endDate}
                    onChange={(e) => {
                      const { value } = e.target;
                      updatePending({
                        educationDraft: { ...educationDraft, endDate: value },
                      });
                    }}
                  />
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={educationDraft.current}
                      className="size-4 accent-[#E85D04] dark:accent-[#F97316]"
                      onChange={(e) => {
                        const { checked } = e.target;
                        updatePending({
                          educationDraft: {
                            ...educationDraft,
                            current: checked,
                          },
                        });
                      }}
                    />
                    Currently studying here
                  </label>
                </div>
                <textarea
                  aria-label="Academic description or honors"
                  maxLength={1000}
                  className={`${textareaClass} sm:col-span-2`}
                  placeholder="Description, relevant coursework, or honors (optional)"
                  value={educationDraft.description}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      educationDraft: { ...educationDraft, description: value },
                    });
                  }}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                {educationError ? (
                  <p
                    role="alert"
                    className="text-xs font-medium text-red-700 dark:text-red-300"
                  >
                    {educationError}
                  </p>
                ) : (
                  <span className="text-xs text-slate-600 dark:text-zinc-400">
                    {educationList.length} / {MAX_EDUCATION_ITEMS} entries
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleAddEducation}
                  className={secondaryButtonClass}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  Add education
                </button>
              </div>
            </div>

            {educationList.length === 0 ? (
              <p className={`mt-3 ${quietTextClass}`}>
                No academic entries yet. Add your institution details above.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {educationList.map((entry, idx) => (
                  <li
                    key={`${entry.institution}-${idx}`}
                    className="flex min-w-0 items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#0B0C0E]"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="break-words text-sm font-semibold">
                          {entry.institution}
                        </p>
                        {entry.result?.trim() && (
                          <span className="inline-flex items-center rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                            {entry.result.trim()}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 break-words text-xs text-slate-600 dark:text-zinc-400">
                        {[
                          entry.degree,
                          entry.fieldOfStudy,
                          entry.startDate || entry.endDate || entry.current
                            ? `${entry.startDate ?? ""}${
                                entry.startDate &&
                                (entry.endDate || entry.current)
                                  ? " – "
                                  : ""
                              }${entry.current ? "Present" : (entry.endDate ?? "")}`
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Details not specified"}
                      </p>
                      {entry.description?.trim() && (
                        <p className="mt-1 break-words text-xs text-slate-600 dark:text-zinc-400">
                          {entry.description.trim()}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${entry.institution}`}
                      onClick={() => handleRemoveEducation(idx)}
                      className="shrink-0 rounded-md p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-zinc-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* SECTION 2: Experience, Achievements & Extra Skills/Links */}
      {activeSection === "background" && (
        <div className="flex min-w-0 flex-col gap-5">
          {/* Synced & Extra Skills (Strictly Score-Free) */}
          <section aria-labelledby="cv-skills-heading" className={cardClass}>
            <div className="mb-4 border-b border-slate-200 pb-3 dark:border-white/10">
              <h2 id="cv-skills-heading" className="text-base font-semibold">
                Technical Skills (Score-Free)
              </h2>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Only skill names are included on your CV — never scores,
                percentages, or ratings
              </p>
            </div>

            <div>
              <p className={fieldLabelClass}>
                Synced skills from your profile ({bootstrap.syncedSkills.length})
              </p>
              {bootstrap.syncedSkills.length === 0 ? (
                <p className={quietTextClass}>
                  No synced skills yet. Add skills manually below.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {bootstrap.syncedSkills.map((skill, idx) => (
                    <span
                      key={`${skill.name}-${skill.category}-${idx}`}
                      className="rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-slate-800 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-200"
                    >
                      {skill.name}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-4 border-t border-slate-200 pt-4 dark:border-white/10">
              <label className={fieldLabelClass} htmlFor="cv-extra-skill">
                Extra skills ({extraSkills.length} / {MAX_EXTRA_SKILLS})
              </label>
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
                <input
                  id="cv-extra-skill"
                  type="text"
                  maxLength={60}
                  className={inputClass}
                  placeholder="e.g. Docker, GraphQL, Redis"
                  value={extraSkillInput}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({ extraSkillInput: value });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddExtraSkill();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddExtraSkill}
                  className={`${secondaryButtonClass} shrink-0`}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  Add skill
                </button>
              </div>
              {extraSkillError && (
                <p
                  role="alert"
                  className="mt-2 text-xs font-medium text-red-700 dark:text-red-300"
                >
                  {extraSkillError}
                </p>
              )}
              {extraSkills.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {extraSkills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-1.5 rounded-md border border-orange-300 bg-orange-50 px-2.5 py-1 text-xs font-medium text-[#090D16] dark:border-orange-500/40 dark:bg-orange-950/30 dark:text-orange-100"
                    >
                      {skill}
                      <button
                        type="button"
                        aria-label={`Remove skill ${skill}`}
                        onClick={() =>
                          updateState({
                            extraSkills: extraSkills.filter(
                              (item) => item !== skill,
                            ),
                          })
                        }
                        className="rounded text-slate-600 hover:text-red-700 dark:text-zinc-300 dark:hover:text-red-300"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Work Experience */}
          <section
            aria-labelledby="cv-experience-heading"
            className={cardClass}
          >
            <div className="mb-4 flex items-center gap-2.5 border-b border-slate-200 pb-3 dark:border-white/10">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#E85D04] dark:bg-orange-950/50 dark:text-[#F97316]">
                <BriefcaseBusiness aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2
                  id="cv-experience-heading"
                  className="text-base font-semibold"
                >
                  Work Experience (Optional)
                </h2>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Internships, freelance roles, or full-time positions
                </p>
              </div>
            </div>

            <div className={subCardClass}>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  aria-label="Company name"
                  maxLength={150}
                  className={inputClass}
                  placeholder="Company *"
                  value={experienceDraft.company}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      experienceDraft: { ...experienceDraft, company: value },
                    });
                  }}
                />
                <input
                  aria-label="Role title"
                  maxLength={150}
                  className={inputClass}
                  placeholder="Role title *"
                  value={experienceDraft.role}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      experienceDraft: { ...experienceDraft, role: value },
                    });
                  }}
                />
                <input
                  aria-label="Job location"
                  maxLength={120}
                  className={inputClass}
                  placeholder="Location (optional)"
                  value={experienceDraft.location}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      experienceDraft: { ...experienceDraft, location: value },
                    });
                  }}
                />
                <input
                  aria-label="Experience start date"
                  maxLength={50}
                  className={inputClass}
                  placeholder="Start date (e.g. Jan 2024)"
                  value={experienceDraft.startDate}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      experienceDraft: { ...experienceDraft, startDate: value },
                    });
                  }}
                />
                <input
                  aria-label="Experience end date"
                  maxLength={50}
                  disabled={experienceDraft.current}
                  className={`${inputClass} disabled:opacity-60`}
                  placeholder={
                    experienceDraft.current
                      ? "Present"
                      : "End date (e.g. Dec 2025)"
                  }
                  value={experienceDraft.current ? "" : experienceDraft.endDate}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      experienceDraft: { ...experienceDraft, endDate: value },
                    });
                  }}
                />
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={experienceDraft.current}
                    className="size-4 accent-[#E85D04] dark:accent-[#F97316]"
                    onChange={(e) => {
                      const { checked } = e.target;
                      updatePending({
                        experienceDraft: {
                          ...experienceDraft,
                          current: checked,
                        },
                      });
                    }}
                  />
                  Currently working here
                </label>
                <textarea
                  aria-label="Experience bullet points"
                  className={`${textareaClass} sm:col-span-2`}
                  placeholder="Highlights (one bullet per line, up to 10 lines)"
                  value={experienceDraft.bulletsText}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      experienceDraft: {
                        ...experienceDraft,
                        bulletsText: value,
                      },
                    });
                  }}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                {experienceError ? (
                  <p
                    role="alert"
                    className="text-xs font-medium text-red-700 dark:text-red-300"
                  >
                    {experienceError}
                  </p>
                ) : (
                  <span className="text-xs text-slate-600 dark:text-zinc-400">
                    {experienceList.length} / {MAX_EXPERIENCE_ITEMS} entries
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleAddExperience}
                  className={secondaryButtonClass}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  Add experience
                </button>
              </div>
            </div>

            {experienceList.length > 0 && (
              <ul className="mt-3 space-y-2">
                {experienceList.map((exp, idx) => (
                  <li
                    key={`${exp.company}-${exp.role}-${idx}`}
                    className="flex min-w-0 items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#0B0C0E]"
                  >
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold">
                        {exp.role} · {exp.company}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                        {[
                          exp.location,
                          exp.startDate || exp.endDate || exp.current
                            ? `${exp.startDate ?? ""}${
                                exp.startDate && (exp.endDate || exp.current)
                                  ? " – "
                                  : ""
                              }${exp.current ? "Present" : (exp.endDate ?? "")}`
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Dates not specified"}
                      </p>
                      {exp.bullets.length > 0 && (
                        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-slate-700 dark:text-zinc-300">
                          {exp.bullets.map((bullet, bIdx) => (
                            <li key={bIdx} className="break-words">
                              {bullet}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${exp.role} at ${exp.company}`}
                      onClick={() =>
                        updateState({
                          experience: experienceList.filter(
                            (_, i) => i !== idx,
                          ),
                        })
                      }
                      className="shrink-0 rounded-md p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-zinc-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Achievements & Certifications */}
          <section
            aria-labelledby="cv-achievements-heading"
            className={cardClass}
          >
            <div className="mb-4 flex items-center gap-2.5 border-b border-slate-200 pb-3 dark:border-white/10">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#E85D04] dark:bg-orange-950/50 dark:text-[#F97316]">
                <Award aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2
                  id="cv-achievements-heading"
                  className="text-base font-semibold"
                >
                  Achievements &amp; Certifications (Optional)
                </h2>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Include awards, contests, and Google Drive or certificate
                  proof links
                </p>
              </div>
            </div>

            <div className={subCardClass}>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  aria-label="Achievement title"
                  maxLength={200}
                  className={inputClass}
                  placeholder="Title *"
                  value={achievementDraft.title}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      achievementDraft: { ...achievementDraft, title: value },
                    });
                  }}
                />
                <input
                  aria-label="Achievement issuer"
                  maxLength={150}
                  className={inputClass}
                  placeholder="Issuer / Organization (optional)"
                  value={achievementDraft.issuer}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      achievementDraft: { ...achievementDraft, issuer: value },
                    });
                  }}
                />
                <input
                  aria-label="Achievement date"
                  maxLength={50}
                  className={inputClass}
                  placeholder="Date (e.g. Nov 2025)"
                  value={achievementDraft.date}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      achievementDraft: { ...achievementDraft, date: value },
                    });
                  }}
                />
                <input
                  aria-label="Achievement proof URL"
                  type="text"
                  inputMode="url"
                  maxLength={500}
                  className={inputClass}
                  placeholder="Google Drive / Certificate / Proof URL (https://...)"
                  value={achievementDraft.proofUrl}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      achievementDraft: {
                        ...achievementDraft,
                        proofUrl: value,
                      },
                    });
                  }}
                />
                <textarea
                  aria-label="Achievement description"
                  maxLength={500}
                  className={`${textareaClass} sm:col-span-2`}
                  placeholder="Short description (optional)"
                  value={achievementDraft.description}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      achievementDraft: {
                        ...achievementDraft,
                        description: value,
                      },
                    });
                  }}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                {achievementError ? (
                  <p
                    role="alert"
                    className="text-xs font-medium text-red-700 dark:text-red-300"
                  >
                    {achievementError}
                  </p>
                ) : (
                  <span className="text-xs text-slate-600 dark:text-zinc-400">
                    {achievements.length} / {MAX_ACHIEVEMENTS} entries
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleAddAchievement}
                  className={secondaryButtonClass}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  Add achievement
                </button>
              </div>
            </div>

            {achievements.length > 0 && (
              <ul className="mt-3 space-y-2">
                {achievements.map((item, idx) => (
                  <li
                    key={`${item.title}-${idx}`}
                    className="flex min-w-0 items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#0B0C0E]"
                  >
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                        {[item.issuer, item.date].filter(Boolean).join(" · ")}
                      </p>
                      {item.description && (
                        <p className="mt-1 break-words text-xs text-slate-700 dark:text-zinc-300">
                          {item.description}
                        </p>
                      )}
                      {item.proofUrl && isValidHttpUrl(item.proofUrl) && (
                        <a
                          href={item.proofUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex max-w-full items-center gap-1 break-all text-xs font-medium text-[#B94F0B] hover:underline dark:text-orange-300"
                        >
                          View proof link
                          <ExternalLink
                            aria-hidden="true"
                            className="size-3 shrink-0"
                          />
                        </a>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${item.title}`}
                      onClick={() =>
                        updateState({
                          achievements: achievements.filter(
                            (_, i) => i !== idx,
                          ),
                        })
                      }
                      className="shrink-0 rounded-md p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-zinc-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Languages */}
          <section
            aria-labelledby="cv-languages-heading"
            className={cardClass}
          >
            <div className="mb-4 flex items-center gap-2.5 border-b border-slate-200 pb-3 dark:border-white/10">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#E85D04] dark:bg-orange-950/50 dark:text-[#F97316]">
                <Languages aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2
                  id="cv-languages-heading"
                  className="text-base font-semibold"
                >
                  Languages (Optional)
                </h2>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Add spoken languages and proficiency levels
                </p>
              </div>
            </div>

            <div className={subCardClass}>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <input
                  aria-label="Language name"
                  maxLength={60}
                  className={inputClass}
                  placeholder="Language (e.g. Bangla, English) *"
                  value={languageDraft.language}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      languageDraft: { ...languageDraft, language: value },
                    });
                  }}
                />
                <input
                  aria-label="Language proficiency"
                  maxLength={80}
                  className={inputClass}
                  placeholder="Proficiency (e.g. Native, Fluent)"
                  value={languageDraft.proficiency}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      languageDraft: { ...languageDraft, proficiency: value },
                    });
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddLanguage}
                  className={`${secondaryButtonClass} shrink-0`}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  Add language
                </button>
              </div>
              {languageError ? (
                <p
                  role="alert"
                  className="mt-2 text-xs font-medium text-red-700 dark:text-red-300"
                >
                  {languageError}
                </p>
              ) : (
                <p className="mt-2 text-xs text-slate-600 dark:text-zinc-400">
                  {languages.length} / {MAX_LANGUAGES} entries
                </p>
              )}
            </div>

            {languages.length > 0 && (
              <ul className="mt-3 space-y-2">
                {languages.map((item, idx) => (
                  <li
                    key={`${item.language}-${idx}`}
                    className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#0B0C0E]"
                  >
                    <p className="min-w-0 break-words text-sm">
                      <span className="font-semibold">{item.language}</span>
                      {item.proficiency ? (
                        <span className="text-slate-600 dark:text-zinc-400">
                          {" "}
                          · {item.proficiency}
                        </span>
                      ) : null}
                    </p>
                    <button
                      type="button"
                      aria-label={`Remove ${item.language}`}
                      onClick={() =>
                        updateState({
                          languages: languages.filter((_, i) => i !== idx),
                        })
                      }
                      className="shrink-0 rounded-md p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-zinc-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Extra Links */}
          <section
            aria-labelledby="cv-extra-links-heading"
            className={cardClass}
          >
            <div className="mb-4 flex items-center gap-2.5 border-b border-slate-200 pb-3 dark:border-white/10">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#E85D04] dark:bg-orange-950/50 dark:text-[#F97316]">
                <Link2 aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2
                  id="cv-extra-links-heading"
                  className="text-base font-semibold"
                >
                  Extra Links (Optional)
                </h2>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Codeforces, LeetCode, Google Drive portfolio, blog, or
                  research links
                </p>
              </div>
            </div>

            <div className={subCardClass}>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[1fr_2fr_auto]">
                <input
                  aria-label="Extra link label"
                  maxLength={60}
                  className={inputClass}
                  placeholder="Label (e.g. LeetCode)"
                  value={extraLinkDraft.label}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      extraLinkDraft: { ...extraLinkDraft, label: value },
                    });
                  }}
                />
                <input
                  aria-label="Extra link URL"
                  type="text"
                  inputMode="url"
                  maxLength={500}
                  className={inputClass}
                  placeholder="https://..."
                  value={extraLinkDraft.url}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      extraLinkDraft: { ...extraLinkDraft, url: value },
                    });
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddExtraLink}
                  className={`${secondaryButtonClass} shrink-0`}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  Add link
                </button>
              </div>
              {extraLinkError && (
                <p
                  role="alert"
                  className="mt-2 text-xs font-medium text-red-700 dark:text-red-300"
                >
                  {extraLinkError}
                </p>
              )}
            </div>

            {extraLinks.length > 0 && (
              <ul className="mt-3 space-y-2">
                {extraLinks.map((link, idx) => (
                  <li
                    key={`${link.label}-${idx}`}
                    className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#0B0C0E]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {link.label}
                      </p>
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex max-w-full items-center gap-1 break-all text-xs text-[#B94F0B] hover:underline dark:text-orange-300"
                      >
                        {link.url}
                        <ExternalLink
                          aria-hidden="true"
                          className="size-3 shrink-0"
                        />
                      </a>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${link.label}`}
                      onClick={() =>
                        updateState({
                          extraLinks: extraLinks.filter((_, i) => i !== idx),
                        })
                      }
                      className="shrink-0 rounded-md p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-zinc-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* SECTION 3: GitHub Repositories & Custom Projects */}
      {activeSection === "projects" && (
        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950 dark:border-sky-500/30 dark:bg-sky-950/30 dark:text-sky-100">
            <Info
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-sky-700 dark:text-sky-300"
            />
            <p className="text-xs leading-5 sm:text-sm">
              AI writes deep technical bullets strictly from your already-synced
              GitHub analysis. Unsynced repos and extra projects are included
              cleanly using their link, stack, and your notes—nothing is
              fabricated.
            </p>
          </div>

          <section aria-labelledby="cv-repos-heading" className={cardClass}>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/10">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#E85D04] dark:bg-orange-950/50 dark:text-[#F97316]">
                  <GithubIcon aria-hidden="true" className="size-5" />
                </span>
                <div className="min-w-0">
                  <h2 id="cv-repos-heading" className="text-base font-semibold">
                    GitHub Repositories
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-zinc-400">
                    Attach up to {MAX_CV_REPOS} repositories ({syncedRepoCount}{" "}
                    with synced analysis)
                  </p>
                </div>
              </div>
              <span
                className={`rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums ${
                  isAtRepoCap
                    ? "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300"
                    : "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300"
                }`}
              >
                Selected: {selectedRepoCount} / {MAX_CV_REPOS}
              </span>
            </div>

            {bootstrap.repos.length > 0 && (
              <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative min-w-0 flex-1">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-500 dark:text-zinc-500"
                  />
                  <input
                    type="search"
                    aria-label="Search GitHub repositories"
                    className={`${inputClass} pl-9`}
                    placeholder="Search repos by name, language, or dependency..."
                    value={repoSearch}
                    onChange={(e) => {
                      const { value } = e.target;
                      setRepoSearch(value);
                    }}
                  />
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {syncedRepoCount > 0 && (
                    <button
                      type="button"
                      onClick={handleSelectSyncedRepos}
                      className={secondaryButtonClass}
                    >
                      Select synced
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClearRepos}
                    className={secondaryButtonClass}
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}

            {repoSelectionError && (
              <p
                role="alert"
                className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200"
              >
                {repoSelectionError}
              </p>
            )}

            {bootstrap.repos.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-[#F8FAFC] px-4 py-6 text-center dark:border-white/15 dark:bg-[#0B0C0E]">
                <GithubIcon
                  aria-hidden="true"
                  className="mx-auto size-6 text-slate-500 dark:text-zinc-400"
                />
                <p className="mt-2 text-sm font-semibold">
                  No GitHub repositories found
                </p>
                <p className={`mt-1 ${quietTextClass}`}>
                  Connect GitHub in{" "}
                  <Link
                    href="/candidate/profile"
                    className="font-semibold text-[#B94F0B] hover:underline dark:text-orange-300"
                  >
                    My Profile
                  </Link>{" "}
                  or add custom projects below.
                </p>
              </div>
            ) : visibleRepos.length === 0 ? (
              <p className="rounded-lg border border-slate-200 p-4 text-center text-sm text-slate-600 dark:border-white/10 dark:text-zinc-400">
                No repositories match &ldquo;{repoSearch.trim()}&rdquo;.
              </p>
            ) : (
              <ul className="max-h-[34rem] space-y-2.5 overflow-y-auto pr-1">
                {visibleRepos.map((repo) => {
                  const isChecked = selectedRepoSet.has(repo.repoUrl);
                  const isDisabled = !isChecked && isAtRepoCap;
                  const override = repoOverrides[repo.repoUrl];
                  const liveDemoValue = override?.liveDemoUrl ?? "";
                  const liveDemoInvalid =
                    liveDemoValue.trim().length > 0 &&
                    !normalizeOptionalHttpUrl(liveDemoValue);
                  const customNoteValue = override?.customNote ?? "";

                  return (
                    <li
                      key={repo.id || repo.repoUrl}
                      className={`min-w-0 rounded-lg border p-3 transition-colors ${
                        isChecked
                          ? "border-[#F97316]/60 bg-orange-50/40 dark:border-[#F97316]/50 dark:bg-orange-950/15"
                          : "border-slate-200 bg-[#F8FAFC] dark:border-white/[0.08] dark:bg-[#0B0C0E]"
                      } ${isDisabled ? "opacity-60" : ""}`}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <input
                          id={`cv-repo-${repo.id || repo.repoUrl}`}
                          type="checkbox"
                          checked={isChecked}
                          disabled={isDisabled}
                          onChange={() => handleToggleRepo(repo.repoUrl)}
                          className="mt-1 size-4 shrink-0 accent-[#E85D04] disabled:cursor-not-allowed dark:accent-[#F97316]"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <label
                              htmlFor={`cv-repo-${repo.id || repo.repoUrl}`}
                              className={`break-all text-sm font-semibold ${
                                isDisabled
                                  ? "cursor-not-allowed"
                                  : "cursor-pointer"
                              }`}
                            >
                              {repo.repoName}
                            </label>
                            {repo.hasSyncedAnalysis ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                                <CheckCircle2
                                  aria-hidden="true"
                                  className="size-3 shrink-0"
                                />
                                Synced Analysis Ready
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-800 dark:bg-zinc-800 dark:text-zinc-200">
                                Basic Info Only
                              </span>
                            )}
                          </div>

                          {isValidHttpUrl(repo.repoUrl) && (
                            <a
                              href={repo.repoUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-0.5 inline-flex max-w-full items-center gap-1 break-all text-xs text-[#B94F0B] hover:underline dark:text-orange-300"
                            >
                              {repo.repoUrl}
                              <ExternalLink
                                aria-hidden="true"
                                className="size-3 shrink-0"
                              />
                            </a>
                          )}

                          {repo.languages.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {repo.languages.slice(0, 6).map((lang) => (
                                <span
                                  key={lang}
                                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-white/10 dark:bg-[#121417] dark:text-zinc-300"
                                >
                                  {lang}
                                </span>
                              ))}
                            </div>
                          )}

                          {repo.hasSyncedAnalysis && repo.summaryPreview && (
                            <p className="mt-1.5 break-words text-xs leading-5 text-slate-600 dark:text-zinc-400">
                              {repo.summaryPreview}
                            </p>
                          )}

                          {isChecked && (
                            <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 border-t border-slate-200/80 pt-3 sm:grid-cols-2 dark:border-white/10">
                              <div className="min-w-0">
                                <label
                                  className={fieldLabelClass}
                                  htmlFor={`live-demo-${repo.id || repo.repoUrl}`}
                                >
                                  Live Demo URL (optional)
                                </label>
                                <input
                                  id={`live-demo-${repo.id || repo.repoUrl}`}
                                  type="text"
                                  inputMode="url"
                                  maxLength={500}
                                  className={inputClass}
                                  placeholder="https://your-demo.vercel.app"
                                  value={liveDemoValue}
                                  onChange={(e) => {
                                    const { value } = e.target;
                                    updateRepoOverride(
                                      repo.repoUrl,
                                      "liveDemoUrl",
                                      value,
                                    );
                                  }}
                                />
                                {liveDemoInvalid && (
                                  <p
                                    role="alert"
                                    className="mt-1 text-xs text-red-700 dark:text-red-300"
                                  >
                                    Enter a valid http:// or https:// URL.
                                  </p>
                                )}
                              </div>
                              <div className="min-w-0">
                                <label
                                  className={fieldLabelClass}
                                  htmlFor={`custom-note-${repo.id || repo.repoUrl}`}
                                >
                                  Custom Note (optional)
                                </label>
                                <input
                                  id={`custom-note-${repo.id || repo.repoUrl}`}
                                  type="text"
                                  maxLength={500}
                                  className={inputClass}
                                  placeholder="Key feature or your role in this project"
                                  value={customNoteValue}
                                  onChange={(e) => {
                                    const { value } = e.target;
                                    updateRepoOverride(
                                      repo.repoUrl,
                                      "customNote",
                                      value,
                                    );
                                  }}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Additional / Custom Projects */}
          <section
            aria-labelledby="cv-extra-projects-heading"
            className={cardClass}
          >
            <div className="mb-4 flex items-center gap-2.5 border-b border-slate-200 pb-3 dark:border-white/10">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#E85D04] dark:bg-orange-950/50 dark:text-[#F97316]">
                <FolderGit2 aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2
                  id="cv-extra-projects-heading"
                  className="text-base font-semibold"
                >
                  Additional / Custom Projects (Optional)
                </h2>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Add extra GitHub repo URLs or non-GitHub projects with live
                  demos and tech stacks
                </p>
              </div>
            </div>

            <div className={subCardClass}>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  aria-label="Project name"
                  maxLength={150}
                  className={inputClass}
                  placeholder="Project name *"
                  value={extraProjectDraft.repoName}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      extraProjectDraft: {
                        ...extraProjectDraft,
                        repoName: value,
                      },
                    });
                  }}
                />
                <input
                  aria-label="Tech stack"
                  className={inputClass}
                  placeholder="Tech stack (comma-separated, e.g. Next.js, Postgres)"
                  value={extraProjectDraft.techStackText}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      extraProjectDraft: {
                        ...extraProjectDraft,
                        techStackText: value,
                      },
                    });
                  }}
                />
                <input
                  aria-label="Project repository URL"
                  type="text"
                  inputMode="url"
                  maxLength={500}
                  className={inputClass}
                  placeholder="Repository URL (optional, https://...)"
                  value={extraProjectDraft.repoUrl}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      extraProjectDraft: {
                        ...extraProjectDraft,
                        repoUrl: value,
                      },
                    });
                  }}
                />
                <input
                  aria-label="Project live demo URL"
                  type="text"
                  inputMode="url"
                  maxLength={500}
                  className={inputClass}
                  placeholder="Live Demo URL (optional, https://...)"
                  value={extraProjectDraft.liveDemoUrl}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      extraProjectDraft: {
                        ...extraProjectDraft,
                        liveDemoUrl: value,
                      },
                    });
                  }}
                />
                <textarea
                  aria-label="Project custom note"
                  maxLength={500}
                  className={`${textareaClass} sm:col-span-2`}
                  placeholder="Short note on what you built or your role (optional)"
                  value={extraProjectDraft.customNote}
                  onChange={(e) => {
                    const { value } = e.target;
                    updatePending({
                      extraProjectDraft: {
                        ...extraProjectDraft,
                        customNote: value,
                      },
                    });
                  }}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                {extraProjectError ? (
                  <p
                    role="alert"
                    className="text-xs font-medium text-red-700 dark:text-red-300"
                  >
                    {extraProjectError}
                  </p>
                ) : (
                  <span className="text-xs text-slate-600 dark:text-zinc-400">
                    {extraProjects.length} / {MAX_EXTRA_PROJECTS} custom
                    projects
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleAddExtraProject}
                  className={secondaryButtonClass}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  Add project
                </button>
              </div>
            </div>

            {extraProjects.length > 0 && (
              <ul className="mt-3 space-y-2">
                {extraProjects.map((project, idx) => (
                  <li
                    key={`${project.repoName}-${idx}`}
                    className="flex min-w-0 items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#0B0C0E]"
                  >
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold">
                        {project.repoName}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-3">
                        {project.repoUrl && isValidHttpUrl(project.repoUrl) && (
                          <a
                            href={project.repoUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[#B94F0B] hover:underline dark:text-orange-300"
                          >
                            Repository
                            <ExternalLink
                              aria-hidden="true"
                              className="size-3 shrink-0"
                            />
                          </a>
                        )}
                        {project.liveDemoUrl &&
                          isValidHttpUrl(project.liveDemoUrl) && (
                            <a
                              href={project.liveDemoUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-[#B94F0B] hover:underline dark:text-orange-300"
                            >
                              Live Demo
                              <ExternalLink
                                aria-hidden="true"
                                className="size-3 shrink-0"
                              />
                            </a>
                          )}
                      </div>
                      {project.techStack && project.techStack.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {project.techStack.map((tech) => (
                            <span
                              key={tech}
                              className="rounded border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-white/10 dark:bg-[#121417] dark:text-zinc-300"
                            >
                              {tech}
                            </span>
                          ))}
                        </div>
                      )}
                      {project.customNote && (
                        <p className="mt-1 break-words text-xs text-slate-600 dark:text-zinc-400">
                          {project.customNote}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${project.repoName}`}
                      onClick={() =>
                        updateState({
                          extraProjects: extraProjects.filter(
                            (_, i) => i !== idx,
                          ),
                        })
                      }
                      className="shrink-0 rounded-md p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-zinc-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* Validation errors */}
      {submitErrors.length > 0 && (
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
                Please fix these issues before generating your CV:
              </p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
                {submitErrors.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Quota exhausted notice */}
      {isQuotaExhausted && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold">
                Monthly AI CV generation limit reached ({bootstrap.quota.used} /{" "}
                {bootstrap.quota.limit})
              </p>
              <p className="mt-0.5 text-xs">
                {resetDateText
                  ? `Your quota resets on ${resetDateText}.`
                  : "Your quota will reset next month."}
                {isFreeTier
                  ? " Upgrade to Premium for up to 6 AI generations per month."
                  : ""}
              </p>
            </div>
            {isFreeTier && (
              <Link
                href="/candidate/subscription"
                className={secondaryButtonClass}
              >
                Upgrade to Premium
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Persistent Generate Footer */}
      <footer className="sticky bottom-3 z-10 flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white/95 p-4 shadow-md backdrop-blur sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-[#121417]/95">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
            <span className="font-semibold text-[#090D16] dark:text-white">
              {selectedRepoCount} repo{selectedRepoCount === 1 ? "" : "s"}
            </span>
            <span>·</span>
            <span>
              {extraProjects.length} custom project
              {extraProjects.length === 1 ? "" : "s"}
            </span>
            <span>·</span>
            <span>
              {educationList.length} education{" "}
              {educationList.length === 1 ? "entry" : "entries"}
            </span>
            <span>·</span>
            <span>
              {achievements.length} achievement
              {achievements.length === 1 ? "" : "s"}
            </span>
            <span>·</span>
            <span>
              {languages.length} language{languages.length === 1 ? "" : "s"}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-zinc-400">
            Tip: Typed entries are auto-included when you generate, even if you
            forget to click &ldquo;+ Add&rdquo;.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {activeSection !== "profile" && (
            <button
              type="button"
              onClick={() =>
                setActiveSection(
                  activeSection === "projects" ? "background" : "profile",
                )
              }
              className={secondaryButtonClass}
            >
              Previous
            </button>
          )}
          {activeSection !== "projects" && (
            <button
              type="button"
              onClick={() =>
                setActiveSection(
                  activeSection === "profile" ? "background" : "projects",
                )
              }
              className={secondaryButtonClass}
            >
              Next section
            </button>
          )}
          <button
            type="submit"
            data-tour="cv-generate-save-btn"
            disabled={isGenerating || isQuotaExhausted}
            className={primaryButtonClass}
          >
            {isGenerating ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Sparkles aria-hidden="true" className="size-4" />
            )}
            {isGenerating
              ? "Generating CV..."
              : isQuotaExhausted
                ? "Monthly limit reached"
                : "Generate ATS CV"}
          </button>
        </div>
      </footer>
    </form>
  );
}
