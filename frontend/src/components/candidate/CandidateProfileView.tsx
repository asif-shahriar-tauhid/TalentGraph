"use client";

import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  BriefcaseBusiness,
  Camera,
  Check,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Link2,
  LoaderCircle,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import { getGithubAuthUrl } from "@/api/auth.api";
import {
  downloadCandidateProfileCv,
  openCandidateProfileCv,
} from "@/api/candidate.api";
import { GithubIcon } from "@/asset/svg/GithubIcon";
import { UserAvatar } from "@/components/common/UserAvatar";
import {
  linksRecordToRows,
  MAX_PLATFORM_NAME_LENGTH,
  MAX_PROFILE_LINK_URL_LENGTH,
  MAX_PROFILE_LINKS,
  parseProfileCvDisplay,
  PROFILE_LINK_PRESETS,
  validateAndBuildProfileLinks,
  type ProfileLinkRow,
} from "@/lib/candidateProfile";
import { normalizeHttpUrl } from "@/lib/url";
import { gooeyToast } from "@/components/ui/goey-toaster";
import {
  useCandidateCVStatus,
  useCandidateParsedCV,
  useCandidateProfile,
  useDeleteProfileImage,
  useGithubPublicRepos,
  useGithubSyncStatus,
  useSelectGithubRepos,
  useSyncGithubRepos,
  useUpdateCandidateProfile,
  useUpdateProfile,
  useUploadCandidateCV,
  useUploadProfileImage,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import type { EducationItem } from "@/types";
import { GitHubSyncStatusBanner } from "./GitHubSyncStatusBanner";

const MAX_SELECTED_REPOS = 6;

interface ProfileDraft {
  name: string;
  headline: string;
}

interface RepoDraftItem {
  repoName: string;
  repoUrl: string;
  isSelected: boolean;
  stargazers?: number;
  lastSyncCommitSha?: string | null;
}

const cardClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/[0.08] dark:bg-[#121417]";
const inputClass =
  "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#090D16] outline-none placeholder:text-slate-500 focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-[#F97316]";
const secondaryButtonClass =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#090D16] transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-[#121417] dark:text-white dark:hover:bg-[#1B1E22]";
const primaryButtonClass =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-3.5 py-2 text-sm font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#0B0C0E] dark:focus-visible:ring-offset-[#121417]";
const fieldLabelClass =
  "mb-1.5 block text-xs font-semibold text-slate-700 dark:text-zinc-300";
const quietTextClass = "text-sm text-slate-600 dark:text-zinc-400";
const eyebrowClass =
  "text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-zinc-400";

function normalizeEducationList(raw: unknown): EducationItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is EducationItem =>
      typeof item === "object" &&
      item !== null &&
      typeof (item as EducationItem).institution === "string",
  );
}

export function CandidateProfileView() {
  const { user } = useAuth();
  const isGithubConnected = user?.isGithubConnected === true;

  const {
    data: profileRes,
    isLoading: isProfileLoading,
    isError: isProfileError,
  } = useCandidateProfile(Boolean(user));
  const { data: cvStatusRes } = useCandidateCVStatus(Boolean(user));
  const cvStatusValue = cvStatusRes?.data?.status;
  const { data: parsedCvRes, isLoading: isParsedCvLoading } =
    useCandidateParsedCV(cvStatusValue === "COMPLETED");
  const { data: reposRes, isLoading: isReposLoading } =
    useGithubPublicRepos(isGithubConnected);
  const { data: syncStatusRes } = useGithubSyncStatus(Boolean(user));

  const { mutateAsync: updateUserAccount, isPending: isUpdatingAccount } =
    useUpdateProfile();
  const {
    mutateAsync: updateCandidateProfile,
    isPending: isUpdatingCandidate,
  } = useUpdateCandidateProfile();
  const { mutate: uploadAvatar, isPending: isUploadingAvatar } =
    useUploadProfileImage();
  const { mutate: deleteAvatar, isPending: isDeletingAvatar } =
    useDeleteProfileImage();
  const { mutate: uploadCV, isPending: isUploadingCV } = useUploadCandidateCV();
  const { mutate: selectRepos, isPending: isSavingRepos } =
    useSelectGithubRepos();
  const { mutate: syncRepos, isPending: isSyncingRepos } =
    useSyncGithubRepos();

  const remoteProfile = profileRes?.data;

  const [draftOverrides, setDraftOverrides] =
    useState<Partial<ProfileDraft> | null>(null);
  const [educationOverrides, setEducationOverrides] = useState<
    EducationItem[] | null
  >(null);
  const [linkRowsOverride, setLinkRowsOverride] = useState<
    ProfileLinkRow[] | null
  >(null);
  const [linksError, setLinksError] = useState("");
  const nextLinkIdRef = useRef(1);
  const [showProfilePreview, setShowProfilePreview] = useState(false);

  const [educationDraft, setEducationDraft] = useState({
    institution: "",
    degree: "",
    fieldOfStudy: "",
    endDate: "",
    result: "",
    description: "",
  });
  const [educationError, setEducationError] = useState("");

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [cvError, setCvError] = useState("");
  const [cvActionPending, setCvActionPending] = useState<
    "view" | "download" | null
  >(null);
  const cvInputRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [customRepos, setCustomRepos] = useState<RepoDraftItem[]>([]);
  const [repoSelections, setRepoSelections] = useState<
    Record<string, boolean>
  >({});
  const [repositorySearch, setRepositorySearch] = useState("");
  const [repositoryUrl, setRepositoryUrl] = useState("");
  const [repositoryError, setRepositoryError] = useState("");
  const [isGithubRedirecting, setIsGithubRedirecting] = useState(false);

  const draft: ProfileDraft = useMemo(
    () => ({
      name: draftOverrides?.name ?? remoteProfile?.name ?? user?.name ?? "",
      headline: draftOverrides?.headline ?? remoteProfile?.headline ?? "",
    }),
    [draftOverrides, remoteProfile, user?.name],
  );

  const education = useMemo(
    () =>
      educationOverrides ?? normalizeEducationList(remoteProfile?.education),
    [educationOverrides, remoteProfile?.education],
  );

  const linkRows = useMemo(
    () => linkRowsOverride ?? linksRecordToRows(remoteProfile?.links),
    [linkRowsOverride, remoteProfile?.links],
  );

  const isProfileDirty =
    draftOverrides !== null ||
    educationOverrides !== null ||
    linkRowsOverride !== null;

  const repoList = useMemo<RepoDraftItem[]>(() => {
    const remote = (reposRes?.data ?? []).map((repo) => ({
      repoName: repo.repoName,
      repoUrl: repo.repoUrl,
      isSelected: repoSelections[repo.repoUrl] ?? repo.isSelected,
      stargazers: repo.stargazers,
      lastSyncCommitSha: repo.lastSyncCommitSha,
    }));
    const remoteUrls = new Set(remote.map((r) => r.repoUrl.toLowerCase()));
    const extras = customRepos
      .filter((r) => !remoteUrls.has(r.repoUrl.toLowerCase()))
      .map((r) => ({
        ...r,
        isSelected: repoSelections[r.repoUrl] ?? r.isSelected,
      }));
    return [...extras, ...remote];
  }, [reposRes?.data, customRepos, repoSelections]);

  const reposHydrated = Boolean(reposRes);
  const reposDirty =
    customRepos.length > 0 || Object.keys(repoSelections).length > 0;

  const isSavingProfile = isUpdatingAccount || isUpdatingCandidate;
  const selectedRepositoryCount = repoList.filter((r) => r.isSelected).length;
  const isAtRepoLimit = selectedRepositoryCount >= MAX_SELECTED_REPOS;
  const visibleRepositories = useMemo(() => {
    const query = repositorySearch.trim().toLowerCase();
    if (!query) return repoList;
    return repoList.filter(
      (repo) =>
        repo.repoName.toLowerCase().includes(query) ||
        repo.repoUrl.toLowerCase().includes(query),
    );
  }, [repoList, repositorySearch]);

  const syncQuota = syncStatusRes?.data?.quotaDetails ?? remoteProfile?.syncQuota;
  const quotaUsed = syncQuota?.used ?? 0;
  const quotaTotal = syncQuota?.total ?? 3;
  const quotaRemaining = Math.max(0, quotaTotal - quotaUsed);
  const activeSyncJob = syncStatusRes?.data?.activeJob;
  const isSyncActive =
    activeSyncJob?.status === "PENDING" ||
    activeSyncJob?.status === "PROCESSING";
  const verifiedSkills = remoteProfile?.verifiedSkills ?? [];
  const cvUrl = (remoteProfile?.cvUrl || cvStatusRes?.data?.cvUrl || "").trim();
  const cvDisplay = useMemo(
    () => parseProfileCvDisplay(cvUrl, draft.name || user?.name),
    [cvUrl, draft.name, user?.name],
  );

  const updateField = (field: keyof ProfileDraft, value: string) => {
    setDraftOverrides((prev) => ({ ...(prev ?? {}), [field]: value }));
  };

  const addLinkRow = () => {
    if (linkRows.length >= MAX_PROFILE_LINKS) return;
    const newId = `link-new-${nextLinkIdRef.current}`;
    nextLinkIdRef.current += 1;
    setLinkRowsOverride([...linkRows, { id: newId, platform: "", url: "" }]);
    setLinksError("");
  };

  const updateLinkRow = (
    rowId: string,
    field: "platform" | "url",
    value: string,
  ) => {
    setLinkRowsOverride(
      linkRows.map((row) =>
        row.id === rowId ? { ...row, [field]: value } : row,
      ),
    );
    if (linksError) setLinksError("");
  };

  const removeLinkRow = (rowId: string) => {
    setLinkRowsOverride(linkRows.filter((row) => row.id !== rowId));
    if (linksError) setLinksError("");
  };

  const handleSaveProfile = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const trimmedName = draft.name.trim();
    if (trimmedName.length < 2) {
      gooeyToast.error("Validation Error", {
        description: "Full name must be at least 2 characters.",
      });
      return;
    }

    const { links: linksPayload, error: linkValidationError } =
      validateAndBuildProfileLinks(linkRows);
    if (linkValidationError) {
      setLinksError(linkValidationError);
      gooeyToast.error("Invalid Portfolio Link", {
        description: linkValidationError,
      });
      return;
    }
    setLinksError("");

    try {
      const ops: Promise<unknown>[] = [];
      if (trimmedName !== (user?.name ?? "")) {
        ops.push(updateUserAccount({ name: trimmedName }));
      }
      ops.push(
        updateCandidateProfile({
          headline: draft.headline.trim(),
          education,
          links: linksPayload,
        }),
      );
      await Promise.all(ops);
      setDraftOverrides(null);
      setEducationOverrides(null);
      setLinkRowsOverride(null);
      setLinksError("");
    } catch {
      // Toasts are handled inside hooks
    }
  };

  const handleViewCv = async () => {
    if (!cvUrl || cvActionPending) return;
    setCvActionPending("view");
    try {
      const outcome = await openCandidateProfileCv();
      if (outcome === "downloaded") {
        gooeyToast.success("CV Downloaded", {
          description: "DOCX files open in your document editor after download.",
        });
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Could not open your CV.";
      gooeyToast.error("Failed to Open CV", { description: message });
    } finally {
      setCvActionPending(null);
    }
  };

  const handleDownloadCv = async () => {
    if (!cvUrl || cvActionPending) return;
    setCvActionPending("download");
    try {
      const fileName = await downloadCandidateProfileCv();
      gooeyToast.success("CV Downloaded", {
        description: `Saved ${fileName} to your device.`,
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Could not download your CV.";
      gooeyToast.error("Failed to Download CV", { description: message });
    } finally {
      setCvActionPending(null);
    }
  };

  const addEducation = () => {
    if (!educationDraft.institution.trim()) {
      setEducationError("Add an institution before saving this entry.");
      return;
    }

    setEducationOverrides([
      ...education,
      {
        institution: educationDraft.institution.trim(),
        ...(educationDraft.degree.trim()
          ? { degree: educationDraft.degree.trim() }
          : {}),
        ...(educationDraft.fieldOfStudy.trim()
          ? { fieldOfStudy: educationDraft.fieldOfStudy.trim() }
          : {}),
        ...(educationDraft.endDate.trim()
          ? { endDate: educationDraft.endDate.trim() }
          : {}),
        ...(educationDraft.result.trim()
          ? { result: educationDraft.result.trim() }
          : {}),
        ...(educationDraft.description.trim()
          ? { description: educationDraft.description.trim() }
          : {}),
      },
    ]);
    setEducationDraft({
      institution: "",
      degree: "",
      fieldOfStudy: "",
      endDate: "",
      result: "",
      description: "",
    });
    setEducationError("");
  };

  const removeEducation = (index: number) => {
    setEducationOverrides(education.filter((_, idx) => idx !== index));
  };

  const handleCvFile = (file?: File) => {
    if (!file) return;
    setCvError("");
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext !== "pdf" && ext !== "docx") {
      setCvError("Choose a PDF or DOCX file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setCvError("The file is larger than the 10 MB limit.");
      return;
    }
    uploadCV(file);
  };

  const handleCvDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDraggingFile(false);
    handleCvFile(event.dataTransfer.files[0]);
  };

  const handleConnectGithub = async () => {
    try {
      setIsGithubRedirecting(true);
      const res = await getGithubAuthUrl("/candidate/profile");
      if (res?.data?.url) {
        window.location.assign(res.data.url);
      } else {
        gooeyToast.error("Could not start GitHub OAuth");
      }
    } catch {
      gooeyToast.error("Could not retrieve GitHub authorization link");
    } finally {
      setIsGithubRedirecting(false);
    }
  };

  const addRepository = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRepositoryError("");

    let url: URL;
    try {
      url = new URL(normalizeHttpUrl(repositoryUrl));
    } catch {
      setRepositoryError("Enter a full public GitHub repository URL.");
      return;
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      setRepositoryError("Use an http:// or https:// GitHub repository URL.");
      return;
    }

    const parts = url.pathname.split("/").filter(Boolean);
    if (
      !["github.com", "www.github.com"].includes(url.hostname.toLowerCase()) ||
      parts.length < 2
    ) {
      setRepositoryError(
        "Use a URL in the form https://github.com/owner/repository.",
      );
      return;
    }

    const owner = parts[0];
    const repoName = parts[1].replace(/\.git$/i, "");
    const canonicalUrl = `https://github.com/${owner}/${repoName}`.toLowerCase();

    if (
      repoList.some((repo) => repo.repoUrl.toLowerCase() === canonicalUrl)
    ) {
      setRepositoryError("That repository is already in your list.");
      return;
    }

    const canAutoSelect = selectedRepositoryCount < MAX_SELECTED_REPOS;
    setCustomRepos((prev) => [
      {
        repoName,
        repoUrl: `https://github.com/${owner}/${repoName}`,
        isSelected: canAutoSelect,
      },
      ...prev,
    ]);
    if (!canAutoSelect) {
      setRepositoryError(
        `Added "${repoName}" unselected because you already have ${MAX_SELECTED_REPOS} repositories selected. Deselect one to include it.`,
      );
    }
    setRepositoryUrl("");
  };

  const toggleRepository = (repoUrl: string) => {
    const current = repoList.find((r) => r.repoUrl === repoUrl);
    if (!current) return;
    if (!current.isSelected && selectedRepositoryCount >= MAX_SELECTED_REPOS) {
      setRepositoryError(
        `You can select at most ${MAX_SELECTED_REPOS} public repositories for verification. Deselect a repository first.`,
      );
      return;
    }
    setRepositoryError("");
    setRepoSelections((prev) => ({
      ...prev,
      [repoUrl]: !current.isSelected,
    }));
  };

  const saveRepositorySelection = () => {
    if (repoList.length === 0) {
      gooeyToast.error("No Repositories", {
        description: "Add or connect at least one repository first.",
      });
      return;
    }
    if (selectedRepositoryCount > MAX_SELECTED_REPOS) {
      gooeyToast.error("Selection Limit Exceeded", {
        description: `Select at most ${MAX_SELECTED_REPOS} public repositories before saving.`,
      });
      return;
    }
    selectRepos(
      {
        repositories: repoList.slice(0, 50).map((repo) => ({
          repoName: repo.repoName,
          repoUrl: repo.repoUrl,
          isSelected: repo.isSelected,
        })),
      },
      {
        onSuccess: () => {
          setCustomRepos([]);
          setRepoSelections({});
        },
      },
    );
  };

  const parsedData = parsedCvRes?.data?.parsedData;

  return (
    <div className="min-h-[calc(100svh-4rem)] w-full min-w-0 overflow-x-clip text-[#090D16] dark:text-white">
      <div className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-5 sm:gap-6">
        <header className="flex min-w-0 flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-white/10">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  verifiedSkills.length > 0
                    ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                    : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${
                    verifiedSkills.length > 0
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : "bg-amber-600 dark:bg-amber-300"
                  }`}
                />
                {verifiedSkills.length > 0
                  ? `${verifiedSkills.length} verified skills`
                  : "Awaiting skill evidence"}
              </span>
              {isProfileDirty && (
                <span className="text-xs font-medium text-[#B94F0B] dark:text-orange-300">
                  Unsaved profile edits
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#090D16] sm:text-3xl dark:text-white">
              Candidate Profile &amp; Evidence Ingestion
            </h1>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600 dark:text-zinc-400">
              Manage your verified identity, upload your CV for asynchronous
              parsing, and select GitHub repositories for SkillGraph evidence.
            </p>
          </div>
          <div
            className="flex shrink-0 flex-wrap gap-2"
            data-tour="profile-edit-btn"
          >
            <button
              type="button"
              onClick={() => setShowProfilePreview(true)}
              className={secondaryButtonClass}
            >
              <ExternalLink aria-hidden="true" className="size-4" />
              Preview profile
            </button>
            <button
              type="button"
              disabled={isSavingProfile || isProfileLoading}
              onClick={() => handleSaveProfile()}
              className={primaryButtonClass}
            >
              {isSavingProfile ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : isProfileDirty ? (
                <Save aria-hidden="true" className="size-4" />
              ) : (
                <Check aria-hidden="true" className="size-4" />
              )}
              {isSavingProfile
                ? "Saving..."
                : isProfileDirty
                  ? "Save changes"
                  : "Saved"}
            </button>
          </div>
        </header>

        {isProfileError && (
          <p
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
          >
            Could not load candidate profile from the backend. Please refresh or
            sign in again.
          </p>
        )}

        <div className="grid min-w-0 grid-cols-1 items-start gap-5 lg:grid-cols-12 lg:gap-6">
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-7 lg:gap-6">
            <section aria-labelledby="credentials-heading" className={cardClass}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-orange-50 text-[#E85D04] dark:bg-orange-950/50 dark:text-[#F97316]">
                    <BadgeCheck aria-hidden="true" className="size-5" />
                  </span>
                  <div>
                    <h2
                      className="text-base font-semibold"
                      id="credentials-heading"
                    >
                      Personal Credentials
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      Persisted to your TalentGraph account &amp; candidate profile
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800 dark:bg-[#1B1E22] dark:text-zinc-200">
                  <ShieldCheck aria-hidden="true" className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  {remoteProfile?.subscriptionTier ?? "FREE"} Tier
                </span>
              </div>

              <form className="space-y-5" onSubmit={handleSaveProfile}>
                <div className="flex min-w-0 flex-col gap-5 sm:flex-row sm:items-start">
                  <div className="flex w-full max-w-[168px] shrink-0 flex-col gap-2.5 sm:w-40">
                    <div
                      data-testid="profile-photo-frame"
                      className="relative aspect-square w-full overflow-hidden rounded-xl border border-slate-200 bg-[#F8FAFC] shadow-sm dark:border-white/10 dark:bg-[#0B0C0E]"
                    >
                      <UserAvatar
                        name={draft.name || user?.name}
                        imageUrl={remoteProfile?.imageUrl || user?.imageUrl}
                        size="fill"
                        shape="rounded"
                        sizes="168px"
                        className="rounded-none border-0 text-3xl"
                      />
                    </div>
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      aria-label="Upload profile image"
                      onChange={(e) => {
                        const file = e.currentTarget.files?.[0];
                        if (file) uploadAvatar(file);
                        e.currentTarget.value = "";
                      }}
                    />
                    <div
                      data-testid="profile-photo-actions"
                      className="grid w-full grid-cols-2 gap-1.5"
                    >
                      <button
                        type="button"
                        disabled={isUploadingAvatar}
                        onClick={() => avatarInputRef.current?.click()}
                        className={`inline-flex min-h-8 w-full items-center justify-center gap-1 rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-300 dark:hover:bg-[#1B1E22] ${
                          remoteProfile?.imageUrl || user?.imageUrl
                            ? ""
                            : "col-span-2"
                        }`}
                      >
                        <Camera aria-hidden="true" className="size-3.5 shrink-0" />
                        {isUploadingAvatar ? "Uploading..." : "Photo"}
                      </button>
                      {(remoteProfile?.imageUrl || user?.imageUrl) && (
                        <button
                          type="button"
                          disabled={isDeletingAvatar}
                          onClick={() => deleteAvatar()}
                          className="inline-flex min-h-8 w-full items-center justify-center gap-1 rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-red-300 dark:hover:bg-red-950/40"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="min-w-0">
                      <label className={fieldLabelClass} htmlFor="candidate-name">
                        Full name
                      </label>
                      <input
                        autoComplete="name"
                        className={inputClass}
                        id="candidate-name"
                        onChange={(e) => updateField("name", e.target.value)}
                        placeholder="Your full name"
                        value={draft.name}
                      />
                    </div>
                    <div className="min-w-0">
                      <label
                        className={fieldLabelClass}
                        htmlFor="candidate-headline"
                      >
                        Professional headline
                      </label>
                      <input
                        className={inputClass}
                        id="candidate-headline"
                        maxLength={250}
                        onChange={(e) =>
                          updateField("headline", e.target.value)
                        }
                        placeholder="e.g. Backend Engineer · Go & Distributed Systems"
                        value={draft.headline}
                      />
                    </div>
                    <div className="min-w-0 sm:col-span-2">
                      <label
                        className={fieldLabelClass}
                        htmlFor="candidate-email"
                      >
                        Account email (verified)
                      </label>
                      <input
                        className={`${inputClass} opacity-75`}
                        id="candidate-email"
                        readOnly
                        type="email"
                        value={remoteProfile?.email || user?.email || ""}
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 sm:p-4 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <GraduationCap
                        aria-hidden="true"
                        className="size-4 text-[#E85D04] dark:text-[#F97316]"
                      />
                      <h3 className="text-sm font-semibold">
                        Academic Background
                      </h3>
                    </div>
                    <span className="text-xs text-slate-600 dark:text-zinc-400">
                      {education.length} {education.length === 1 ? "entry" : "entries"}
                    </span>
                  </div>
                  <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      aria-label="Institution"
                      className={inputClass}
                      onChange={(e) =>
                        setEducationDraft((d) => ({
                          ...d,
                          institution: e.target.value,
                        }))
                      }
                      placeholder="Institution *"
                      value={educationDraft.institution}
                    />
                    <input
                      aria-label="Degree"
                      className={inputClass}
                      onChange={(e) =>
                        setEducationDraft((d) => ({
                          ...d,
                          degree: e.target.value,
                        }))
                      }
                      placeholder="Degree (e.g. B.Sc.)"
                      value={educationDraft.degree}
                    />
                    <input
                      aria-label="Field of study"
                      className={inputClass}
                      onChange={(e) =>
                        setEducationDraft((d) => ({
                          ...d,
                          fieldOfStudy: e.target.value,
                        }))
                      }
                      placeholder="Field of study"
                      value={educationDraft.fieldOfStudy}
                    />
                    <input
                      aria-label="Graduation year or end date"
                      className={inputClass}
                      onChange={(e) =>
                        setEducationDraft((d) => ({
                          ...d,
                          endDate: e.target.value,
                        }))
                      }
                      placeholder="Year / End date"
                      value={educationDraft.endDate}
                    />
                    <div className="flex min-w-0 gap-2 sm:col-span-2">
                      <input
                        aria-label="Academic result or CGPA"
                        className={inputClass}
                        maxLength={100}
                        onChange={(e) =>
                          setEducationDraft((d) => ({
                            ...d,
                            result: e.target.value,
                          }))
                        }
                        placeholder="Result / CGPA (e.g. CGPA 3.85 / 4.00)"
                        value={educationDraft.result}
                      />
                      <button
                        aria-label="Add academic entry"
                        className={`${secondaryButtonClass} shrink-0 px-2.5`}
                        onClick={addEducation}
                        type="button"
                      >
                        <Plus aria-hidden="true" className="size-4" />
                        <span className="sr-only">Add</span>
                      </button>
                    </div>
                  </div>
                  {educationError && (
                    <p
                      className="mt-2 text-xs font-medium text-red-700 dark:text-red-300"
                      role="alert"
                    >
                      {educationError}
                    </p>
                  )}
                  {education.length === 0 ? (
                    <p className={`mt-3 ${quietTextClass}`}>
                      No academic entries added.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {education.map((entry, idx) => (
                        <li
                          className="flex min-w-0 items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#121417]"
                          key={`${entry.institution}-${idx}`}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="break-words text-sm font-semibold">
                                {entry.institution}
                              </p>
                              {typeof entry.result === "string" &&
                                entry.result.trim() && (
                                  <span className="inline-flex items-center rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                                    {entry.result.trim()}
                                  </span>
                                )}
                            </div>
                            <p className={quietTextClass}>
                              {[
                                entry.degree,
                                entry.fieldOfStudy,
                                entry.endDate,
                                entry.description,
                              ]
                                .filter(Boolean)
                                .join(" · ") || "Details not provided"}
                            </p>
                          </div>
                          <button
                            aria-label={`Remove ${entry.institution}`}
                            className="rounded-md p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-zinc-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                            onClick={() => removeEducation(idx)}
                            type="button"
                          >
                            <Trash2 aria-hidden="true" className="size-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Link2
                        aria-hidden="true"
                        className="size-4 text-[#E85D04] dark:text-[#F97316]"
                      />
                      <h3 className="text-sm font-semibold">
                        Public Portfolio Links
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-600 dark:text-zinc-400">
                        {linkRows.length} / {MAX_PROFILE_LINKS}
                      </span>
                      <button
                        className={`${secondaryButtonClass} min-h-8 px-2.5 py-1 text-xs`}
                        disabled={linkRows.length >= MAX_PROFILE_LINKS}
                        onClick={addLinkRow}
                        type="button"
                      >
                        <Plus aria-hidden="true" className="size-3.5" />
                        Add link
                      </button>
                    </div>
                  </div>
                  <datalist id="profile-link-platforms">
                    {PROFILE_LINK_PRESETS.map((preset) => (
                      <option key={preset} value={preset} />
                    ))}
                  </datalist>
                  {linkRows.length === 0 ? (
                    <p
                      className={`rounded-lg border border-dashed border-slate-300 bg-[#F8FAFC] px-3 py-3 text-center text-xs dark:border-white/15 dark:bg-[#0B0C0E] ${quietTextClass}`}
                    >
                      No links added yet. Click &ldquo;Add link&rdquo; to add
                      GitHub, LinkedIn, Facebook, Portfolio, or any custom
                      platform.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {linkRows.map((row, idx) => (
                        <div
                          className="grid min-w-0 grid-cols-1 items-end gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto] dark:border-white/[0.08] dark:bg-[#0B0C0E]"
                          key={row.id}
                        >
                          <div className="min-w-0">
                            <label
                              className={fieldLabelClass}
                              htmlFor={`profile-link-platform-${row.id}`}
                            >
                              Platform name
                            </label>
                            <input
                              className={inputClass}
                              id={`profile-link-platform-${row.id}`}
                              list="profile-link-platforms"
                              maxLength={MAX_PLATFORM_NAME_LENGTH}
                              onChange={(e) =>
                                updateLinkRow(row.id, "platform", e.target.value)
                              }
                              placeholder="e.g. GitHub, Facebook"
                              type="text"
                              value={row.platform}
                            />
                          </div>
                          <div className="min-w-0">
                            <label
                              className={fieldLabelClass}
                              htmlFor={`profile-link-url-${row.id}`}
                            >
                              Link URL
                            </label>
                            <input
                              className={inputClass}
                              id={`profile-link-url-${row.id}`}
                              inputMode="url"
                              maxLength={MAX_PROFILE_LINK_URL_LENGTH}
                              onChange={(e) =>
                                updateLinkRow(row.id, "url", e.target.value)
                              }
                              placeholder="https://..."
                              type="text"
                              value={row.url}
                            />
                          </div>
                          <button
                            aria-label={`Remove ${row.platform.trim() || `link ${idx + 1}`}`}
                            className="inline-flex h-[38px] w-full shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 text-slate-600 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] sm:w-[38px] dark:border-white/10 dark:bg-[#121417] dark:text-zinc-400 dark:hover:border-red-500/40 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                            onClick={() => removeLinkRow(row.id)}
                            type="button"
                          >
                            <Trash2 aria-hidden="true" className="size-4" />
                            <span className="ml-1.5 text-xs font-medium sm:sr-only">
                              Remove
                            </span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {linksError && (
                    <p
                      className="text-xs font-medium text-red-700 dark:text-red-300"
                      role="alert"
                    >
                      {linksError}
                    </p>
                  )}
                </div>

                <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-white/10">
                  <button
                    className={primaryButtonClass}
                    disabled={isSavingProfile}
                    type="submit"
                  >
                    {isSavingProfile ? (
                      <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                    ) : (
                      <Save aria-hidden="true" className="size-4" />
                    )}
                    {isSavingProfile ? "Saving..." : "Save profile details"}
                  </button>
                </div>
              </form>
            </section>

            <section aria-labelledby="cv-heading" className={cardClass}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-orange-50 text-[#E85D04] dark:bg-orange-950/50 dark:text-[#F97316]">
                    <FileText aria-hidden="true" className="size-5" />
                  </span>
                  <div>
                    <h2 className="text-base font-semibold" id="cv-heading">
                      Active CV &amp; Document Parsing
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      PDF or DOCX stored securely and queued for skill extraction
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href="/candidate/cv-builder"
                    className={secondaryButtonClass}
                  >
                    <Sparkles
                      aria-hidden="true"
                      className="size-4 text-[#E85D04] dark:text-[#F97316]"
                    />
                    Open ATS CV Builder
                  </Link>
                  <span
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                      cvStatusValue === "FAILED"
                        ? "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200"
                        : cvStatusValue === "PENDING" ||
                            cvStatusValue === "PROCESSING"
                          ? "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200"
                          : cvStatusValue === "COMPLETED" || cvUrl
                            ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                            : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                    }`}
                  >
                    {cvStatusValue === "COMPLETED"
                      ? "Parsed"
                      : cvStatusValue === "PENDING" ||
                          cvStatusValue === "PROCESSING"
                        ? `Parsing (${cvStatusValue})`
                        : cvStatusValue === "FAILED"
                          ? "Parse failed"
                          : cvUrl
                            ? "Active CV"
                            : "No CV uploaded"}
                  </span>
                </div>
              </div>

              {cvUrl ? (
                <div className="mb-4 flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.08] dark:bg-[#0B0C0E]">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                      <FileText aria-hidden="true" className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="break-words text-sm font-semibold">
                          {cvDisplay.fileName}
                        </p>
                        {cvDisplay.format && (
                          <span className="inline-flex shrink-0 items-center rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200">
                            {cvDisplay.format}
                          </span>
                        )}
                      </div>
                      <p className={quietTextClass}>
                        {cvStatusRes?.data?.updatedAt
                          ? `Updated ${new Date(cvStatusRes.data.updatedAt).toLocaleString()}`
                          : "Active CV saved to your profile"}
                      </p>
                      {cvStatusRes?.data?.errorSummary && (
                        <p className="mt-1 text-xs text-red-700 dark:text-red-300">
                          {cvStatusRes.data.errorSummary}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      className={secondaryButtonClass}
                      disabled={cvActionPending !== null}
                      onClick={() => void handleViewCv()}
                      type="button"
                    >
                      {cvActionPending === "view" ? (
                        <LoaderCircle
                          aria-hidden="true"
                          className="size-4 animate-spin"
                        />
                      ) : (
                        <ExternalLink aria-hidden="true" className="size-4" />
                      )}
                      View CV
                    </button>
                    <button
                      className={secondaryButtonClass}
                      disabled={cvActionPending !== null}
                      onClick={() => void handleDownloadCv()}
                      type="button"
                    >
                      {cvActionPending === "download" ? (
                        <LoaderCircle
                          aria-hidden="true"
                          className="size-4 animate-spin"
                        />
                      ) : (
                        <Download aria-hidden="true" className="size-4" />
                      )}
                      Download
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mb-4 rounded-lg border border-dashed border-slate-300 bg-[#F8FAFC] px-4 py-5 text-center dark:border-white/15 dark:bg-[#0B0C0E]">
                  <FileText
                    aria-hidden="true"
                    className="mx-auto size-6 text-slate-500 dark:text-zinc-400"
                  />
                  <p className="mt-2 text-sm font-semibold">No CV uploaded</p>
                  <p className={quietTextClass}>
                    Upload a PDF or DOCX to reuse across job applications.
                  </p>
                </div>
              )}

              <input
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="sr-only"
                onChange={(e) => {
                  handleCvFile(e.currentTarget.files?.[0]);
                  e.currentTarget.value = "";
                }}
                ref={cvInputRef}
                type="file"
              />
              <button
                className={`group flex w-full min-w-0 flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] disabled:opacity-60 ${
                  isDraggingFile
                    ? "border-[#F97316] bg-orange-50 dark:bg-orange-950/30"
                    : "border-slate-300 bg-[#F8FAFC] hover:border-[#F97316] hover:bg-orange-50/60 dark:border-white/15 dark:bg-[#0B0C0E] dark:hover:bg-orange-950/20"
                }`}
                disabled={isUploadingCV}
                onClick={() => cvInputRef.current?.click()}
                onDragEnter={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(false);
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleCvDrop}
                type="button"
              >
                <span className="mb-3 flex size-11 items-center justify-center rounded-full bg-orange-100 text-[#E85D04] transition-transform group-hover:scale-105 dark:bg-orange-950 dark:text-[#F97316]">
                  {isUploadingCV ? (
                    <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
                  ) : (
                    <CloudUpload aria-hidden="true" className="size-5" />
                  )}
                </span>
                <span className="text-sm font-semibold">
                  {isUploadingCV ? (
                    "Uploading & queuing CV parse..."
                  ) : (
                    <>
                      Drop a CV file or{" "}
                      <span className="text-[#E85D04] underline underline-offset-2 dark:text-[#F97316]">
                        browse files
                      </span>
                    </>
                  )}
                </span>
                <span className={`mt-1 max-w-xl ${quietTextClass}`}>
                  PDF or DOCX, up to 10 MB. Uploading queues automated parsing
                  and updates your profile CV.
                </span>
              </button>
              {cvError && (
                <p
                  className="mt-3 text-sm text-red-700 dark:text-red-300"
                  role="alert"
                >
                  {cvError}
                </p>
              )}

              {cvStatusValue === "COMPLETED" && (
                <div className="mt-5 rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={eyebrowClass}>Parsed CV Extraction</h3>
                    {isParsedCvLoading && (
                      <LoaderCircle className="size-4 animate-spin text-[#F97316]" />
                    )}
                  </div>
                  {parsedData?.skills && parsedData.skills.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {parsedData.skills.map((skill, idx) => (
                        <span
                          key={`${skill.name}-${idx}`}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 dark:border-white/10 dark:bg-[#121417] dark:text-zinc-200"
                        >
                          {skill.name}
                          {typeof skill.score === "number"
                            ? ` · ${Math.round(skill.score)}%`
                            : ""}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className={`mt-2 ${quietTextClass}`}>
                      CV parsing completed. Extracted skills appear in your
                      SkillGraph when matched.
                    </p>
                  )}
                </div>
              )}
            </section>
          </div>

          <div className="flex min-w-0 flex-col gap-5 lg:col-span-5 lg:gap-6">
            <section
              aria-labelledby="repositories-heading"
              className={cardClass}
            >
              <div className="mb-4 flex min-w-0 flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/10">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#E85D04] dark:bg-orange-950/50 dark:text-[#F97316]">
                    <GithubIcon aria-hidden="true" className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <h2
                      className="text-base font-semibold"
                      id="repositories-heading"
                    >
                      Connected GitHub Repositories
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      Monthly quota: {quotaUsed} / {quotaTotal} syncs used
                    </p>
                  </div>
                </div>
                <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 dark:bg-[#1B1E22] dark:text-zinc-300">
                  {activeSyncJob
                    ? `Sync: ${activeSyncJob.status}`
                    : `${quotaRemaining} remaining`}
                </span>
              </div>

              <GitHubSyncStatusBanner activeJob={activeSyncJob} className="mb-4" />

              <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">GitHub account</p>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      {isGithubConnected
                        ? "Connected via GitHub OAuth"
                        : "Not connected — connect or add public repo URLs"}
                    </p>
                  </div>
                  {!isGithubConnected && (
                    <button
                      className={secondaryButtonClass}
                      disabled={isGithubRedirecting}
                      onClick={handleConnectGithub}
                      type="button"
                    >
                      <GithubIcon aria-hidden="true" className="size-4" />
                      {isGithubRedirecting ? "Redirecting..." : "Connect GitHub"}
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className={eyebrowClass}>Repository selection</h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                    <span
                      className={`rounded-md px-2 py-0.5 font-semibold tabular-nums ${
                        selectedRepositoryCount > MAX_SELECTED_REPOS
                          ? "bg-red-100 text-red-900 dark:bg-red-950/60 dark:text-red-200"
                          : isAtRepoLimit
                            ? "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300"
                            : "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300"
                      }`}
                    >
                      Selected: {selectedRepositoryCount} / {MAX_SELECTED_REPOS}
                    </span>
                    <span className="text-slate-600 dark:text-zinc-400">
                      {repoList.length} listed
                    </span>
                  </div>
                </div>
                {isAtRepoLimit && (
                  <p
                    id="repo-limit-helper"
                    className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
                  >
                    Maximum of {MAX_SELECTED_REPOS} public repositories selected.
                    Deselect one to choose a different repository.
                  </p>
                )}
                <div className="relative">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-500 dark:text-zinc-500"
                  />
                  <input
                    aria-label="Search repositories"
                    className={`${inputClass} pl-9`}
                    onChange={(e) => setRepositorySearch(e.target.value)}
                    placeholder="Search repositories..."
                    type="search"
                    value={repositorySearch}
                  />
                </div>

                {isReposLoading && !reposHydrated ? (
                  <p className={`py-4 text-center ${quietTextClass}`}>
                    Loading public repositories...
                  </p>
                ) : repoList.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-center dark:border-white/15">
                    <GithubIcon
                      aria-hidden="true"
                      className="mx-auto size-6 text-slate-500 dark:text-zinc-400"
                    />
                    <p className="mt-2 text-sm font-semibold">
                      No repositories listed
                    </p>
                    <p className={`mt-1 ${quietTextClass}`}>
                      Connect GitHub or add a public repository URL below.
                    </p>
                  </div>
                ) : visibleRepositories.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 p-4 text-center text-sm text-slate-600 dark:border-white/10 dark:text-zinc-400">
                    No repositories match this search.
                  </p>
                ) : (
                  <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">
                    {visibleRepositories.map((repo) => {
                      const isDisabledOption = !repo.isSelected && isAtRepoLimit;
                      return (
                        <li
                          className={`flex min-w-0 items-start gap-3 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#0B0C0E] ${
                            isDisabledOption ? "opacity-60" : ""
                          }`}
                          key={repo.repoUrl}
                        >
                          <input
                            aria-describedby={
                              isDisabledOption ? "repo-limit-helper" : undefined
                            }
                            checked={repo.isSelected}
                            className="mt-1 size-4 shrink-0 accent-[#E85D04] disabled:cursor-not-allowed dark:accent-[#F97316]"
                            disabled={isDisabledOption}
                            id={`repo-${repo.repoUrl}`}
                            onChange={() => toggleRepository(repo.repoUrl)}
                            type="checkbox"
                          />
                          <div className="min-w-0 flex-1">
                            <label
                              className={`block break-all text-sm font-semibold ${
                                isDisabledOption
                                  ? "cursor-not-allowed"
                                  : "cursor-pointer"
                              }`}
                              htmlFor={`repo-${repo.repoUrl}`}
                            >
                              {repo.repoName}
                            </label>
                            <a
                              className="mt-0.5 inline-flex max-w-full items-center gap-1 break-all text-xs text-[#B94F0B] hover:underline dark:text-orange-300"
                              href={repo.repoUrl}
                              rel="noreferrer"
                              target="_blank"
                            >
                              {repo.repoUrl}
                              <ExternalLink
                                aria-hidden="true"
                                className="size-3 shrink-0"
                              />
                            </a>
                            <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                              {repo.lastSyncCommitSha
                                ? `Last synced ${repo.lastSyncCommitSha.slice(0, 7)}`
                                : repo.isSelected
                                  ? "Selected for sync"
                                  : "Not selected"}
                              {typeof repo.stargazers === "number"
                                ? ` · ${repo.stargazers} stars`
                                : ""}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <form
                  className="flex min-w-0 flex-col gap-2 pt-1 sm:flex-row"
                  onSubmit={addRepository}
                >
                  <input
                    aria-label="Public GitHub repository URL"
                    className={inputClass}
                    inputMode="url"
                    onChange={(e) => setRepositoryUrl(e.target.value)}
                    placeholder="https://github.com/owner/repository"
                    type="text"
                    value={repositoryUrl}
                  />
                  <button
                    className={`${secondaryButtonClass} shrink-0`}
                    type="submit"
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    Add repo
                  </button>
                </form>
                {repositoryError && (
                  <p
                    className="text-xs font-medium text-red-700 dark:text-red-300"
                    role="alert"
                  >
                    {repositoryError}
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-col gap-2 border-t border-slate-200 pt-4 dark:border-white/10">
                <button
                  className={secondaryButtonClass}
                  disabled={
                    isSavingRepos ||
                    repoList.length === 0 ||
                    selectedRepositoryCount > MAX_SELECTED_REPOS
                  }
                  onClick={saveRepositorySelection}
                  type="button"
                >
                  {isSavingRepos ? (
                    <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                  ) : (
                    <CheckCircle2 aria-hidden="true" className="size-4" />
                  )}
                  {isSavingRepos
                    ? "Saving selection..."
                    : `Save selection (${selectedRepositoryCount} / ${MAX_SELECTED_REPOS})`}
                </button>
                <button
                  className={primaryButtonClass}
                  data-tour="profile-sync-github-btn"
                  disabled={
                    isSyncingRepos ||
                    isSyncActive ||
                    quotaRemaining <= 0 ||
                    selectedRepositoryCount === 0 ||
                    selectedRepositoryCount > MAX_SELECTED_REPOS ||
                    reposDirty
                  }
                  onClick={() => syncRepos()}
                  type="button"
                >
                  {isSyncingRepos || isSyncActive ? (
                    <RefreshCw aria-hidden="true" className="size-4 animate-spin" />
                  ) : (
                    <BookOpen aria-hidden="true" className="size-4" />
                  )}
                  {isSyncingRepos
                    ? "Starting GitHub Sync..."
                    : isSyncActive
                      ? "Sync in progress..."
                      : "Sync selected repositories"}
                </button>
                {reposDirty && (
                  <p className="text-xs text-[#B94F0B] dark:text-orange-300">
                    Save your repository selection before triggering a sync.
                  </p>
                )}
              </div>
            </section>

            <section
              aria-labelledby="proofline-heading"
              className={cardClass}
              id="profile-proofline"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-orange-50 text-[#E85D04] dark:bg-orange-950/50 dark:text-[#F97316]">
                    <BriefcaseBusiness aria-hidden="true" className="size-5" />
                  </span>
                  <div>
                    <h2
                      className="text-base font-semibold"
                      id="proofline-heading"
                    >
                      Verified SkillGraph Summary
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      Evidence-linked competencies
                    </p>
                  </div>
                </div>
                <span className="text-xs font-semibold text-slate-600 dark:text-zinc-400">
                  {verifiedSkills.length} verified
                </span>
              </div>

              {verifiedSkills.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-[#F8FAFC] px-4 py-6 text-center dark:border-white/15 dark:bg-[#0B0C0E]">
                  <ShieldCheck
                    aria-hidden="true"
                    className="mx-auto size-6 text-slate-500 dark:text-zinc-400"
                  />
                  <p className="mt-2 text-sm font-semibold">
                    No verified skills yet
                  </p>
                  <p className={`mx-auto mt-1 max-w-md ${quietTextClass}`}>
                    Skills and provenance will appear after your CV or selected
                    GitHub repositories are processed.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {verifiedSkills.slice(0, 6).map((skill) => (
                    <li
                      key={skill.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2.5 dark:border-white/[0.08] dark:bg-[#0B0C0E]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {skill.name}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-zinc-400">
                          {skill.category} · {skill.evidenceCount} evidence{" "}
                          {skill.evidenceCount === 1 ? "source" : "sources"}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-sm font-bold text-[#E85D04] dark:text-[#F97316]">
                        {Math.round(skill.overallScore)}%
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-white/10">
                <span className="text-xs text-slate-600 dark:text-zinc-400">
                  Explore full provenance &amp; gap analysis
                </span>
                <Link
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#B94F0B] hover:underline dark:text-orange-300"
                  href="/candidate/skillgraph"
                >
                  Open SkillGraph
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </div>
            </section>
          </div>
        </div>
      </div>

      {showProfilePreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-3 sm:p-6"
          onClick={() => setShowProfilePreview(false)}
        >
          <section
            aria-labelledby="profile-preview-heading"
            aria-modal="true"
            className="my-auto w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6 dark:border-white/10 dark:bg-[#121417]"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3.5">
                <UserAvatar
                  name={draft.name || user?.name}
                  imageUrl={remoteProfile?.imageUrl || user?.imageUrl}
                  size="xl"
                  shape="rounded"
                  className="size-14"
                />
                <div className="min-w-0">
                  <p className={eyebrowClass}>Profile preview</p>
                  <h2
                    className="mt-1 truncate text-xl font-bold"
                    id="profile-preview-heading"
                  >
                    {draft.name.trim() || "Name not added"}
                  </h2>
                  <p className="mt-1 truncate text-sm text-[#B94F0B] dark:text-orange-300">
                    {draft.headline.trim() || "Professional headline not added"}
                  </p>
                </div>
              </div>
              <button
                aria-label="Close profile preview"
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-[#1B1E22]"
                onClick={() => setShowProfilePreview(false)}
                type="button"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>
            <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 text-sm dark:border-white/10">
              {(remoteProfile?.email || user?.email) && (
                <p className="break-all">{remoteProfile?.email || user?.email}</p>
              )}
              {education.length > 0 && (
                <div>
                  <h3 className="font-semibold">Academic background</h3>
                  <ul className="mt-2 space-y-2">
                    {education.map((entry, idx) => (
                      <li
                        className="flex flex-wrap items-center gap-2"
                        key={`${entry.institution}-${idx}`}
                      >
                        <span>
                          {entry.degree && <span>{entry.degree} · </span>}
                          {entry.institution}
                          {entry.endDate && ` · ${entry.endDate}`}
                        </span>
                        {typeof entry.result === "string" &&
                          entry.result.trim() && (
                            <span className="inline-flex items-center rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                              {entry.result.trim()}
                            </span>
                          )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {linkRows.some((r) => r.platform.trim() && r.url.trim()) && (
                <div>
                  <h3 className="font-semibold">Public links</h3>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {linkRows
                      .filter((r) => r.platform.trim() && r.url.trim())
                      .map((row) => (
                        <li key={row.id}>
                          <a
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-[#B94F0B] hover:underline dark:border-white/10 dark:bg-[#0B0C0E] dark:text-orange-300"
                            href={normalizeHttpUrl(row.url)}
                            rel="noreferrer"
                            target="_blank"
                          >
                            {row.platform.trim()}
                            <ExternalLink
                              aria-hidden="true"
                              className="size-3 shrink-0"
                            />
                          </a>
                        </li>
                      ))}
                  </ul>
                </div>
              )}
              {verifiedSkills.length > 0 && (
                <div>
                  <h3 className="font-semibold">Verified skills</h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {verifiedSkills.map((skill) => (
                      <span
                        key={skill.id}
                        className="rounded bg-slate-100 px-2 py-1 text-xs font-medium dark:bg-[#0B0C0E]"
                      >
                        {skill.name} ({Math.round(skill.overallScore)}%)
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
