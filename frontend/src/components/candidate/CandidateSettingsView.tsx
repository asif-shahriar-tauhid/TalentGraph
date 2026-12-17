"use client";

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Fingerprint,
  GitBranch,
  KeyRound,
  Laptop,
  LockKeyhole,
  Moon,
  Shield,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import {
  useChangePassword,
  useDeleteMyAccount,
  useDisconnectGithub,
  useGetMyPersonalData,
  useCandidateProfile,
  useGithubPublicRepos,
  useGithubSyncStatus,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import { useTheme, type Theme } from "@/providers/themeProvider";
import type { GitHubRepoItem } from "@/types";

type PreferenceKey =
  | "assessmentInvitations"
  | "formalOffers"
  | "interviewConfirmations"
  | "astSyncAlerts"
  | "monthlyQuotaReset";

interface SettingsPreferences {
  assessmentInvitations: boolean;
  formalOffers: boolean;
  interviewConfirmations: boolean;
  astSyncAlerts: boolean;
  monthlyQuotaReset: boolean;
  showAstOffsets: boolean;
}

const defaultPreferences: SettingsPreferences = {
  assessmentInvitations: true,
  formalOffers: true,
  interviewConfirmations: true,
  astSyncAlerts: true,
  monthlyQuotaReset: false,
  showAstOffsets: true,
};

const preferenceStorageKey = "candidate-settings-preferences";

const cardClassName =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#141414] sm:p-5";

const secondaryButtonClassName =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-200 dark:hover:bg-white/10";

const primaryButtonClassName =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-xs font-bold text-[#090D16] transition-colors hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-offset-[#141414]";

const inputClassName =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none placeholder:text-slate-500 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-100 dark:placeholder:text-slate-500";

const themeOptions: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: "dark", label: "Dark", icon: Moon },
  { value: "light", label: "Light", icon: Sun },
  { value: "system", label: "System", icon: Laptop },
];

function isSettingsPreferences(value: unknown): value is SettingsPreferences {
  if (typeof value !== "object" || value === null) return false;
  const preferences = value as Record<string, unknown>;
  return (
    typeof preferences.assessmentInvitations === "boolean" &&
    typeof preferences.formalOffers === "boolean" &&
    typeof preferences.interviewConfirmations === "boolean" &&
    typeof preferences.astSyncAlerts === "boolean" &&
    typeof preferences.monthlyQuotaReset === "boolean" &&
    typeof preferences.showAstOffsets === "boolean"
  );
}

function SettingsSectionHeading({
  icon: Icon,
  title,
  code,
  id,
  iconClassName = "text-orange-600 dark:text-orange-400",
}: {
  icon: LucideIcon;
  title: string;
  code?: string;
  id?: string;
  iconClassName?: string;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Icon aria-hidden="true" className={`size-5 shrink-0 ${iconClassName}`} />
        <h2
          className="text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg"
          id={id}
        >
          {title}
        </h2>
      </div>
      {code && (
        <span className="rounded bg-slate-100 px-2 py-1 font-mono text-xs font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
          {code}
        </span>
      )}
    </div>
  );
}

function PreferenceSwitch({
  checked,
  description,
  label,
  onChange,
}: {
  checked: boolean;
  description: string;
  label: string;
  onChange: () => void;
}) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-4 py-2">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {label}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {description}
        </p>
      </div>
      <button
        aria-checked={checked}
        aria-label={label}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#141414] ${
          checked ? "bg-orange-500" : "bg-slate-300 dark:bg-slate-700"
        }`}
        onClick={onChange}
        role="switch"
        type="button"
      >
        <span
          aria-hidden="true"
          className={`size-5 rounded-full bg-white shadow-sm transition-transform ${
            checked ? "translate-x-[22px]" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );
}

function RetentionRow({
  icon: Icon,
  title,
  description,
  badge,
  iconClassName,
  badgeClassName,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  badge?: string;
  iconClassName: string;
  badgeClassName?: string;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#F8FAFC] dark:bg-[#0B0C0E]">
        <Icon aria-hidden="true" className={`size-4 ${iconClassName}`} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h3>
          {badge && (
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badgeClassName}`}
            >
              {badge}
            </span>
          )}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {description}
        </p>
      </div>
    </div>
  );
}

function SessionInfo({
  label,
  detail,
  icon: Icon,
  iconClassName,
  trailing,
}: {
  label: string;
  detail: string;
  icon: LucideIcon;
  iconClassName: string;
  trailing?: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-lg bg-[#F8FAFC] p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4 dark:bg-[#0B0C0E]">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white dark:bg-[#141414]">
          <Icon aria-hidden="true" className={`size-5 ${iconClassName}`} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {label}
            </h3>
            {trailing}
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {detail}
          </p>
        </div>
      </div>
    </div>
  );
}

function RepositoryRow({ repository }: { repository: GitHubRepoItem }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg bg-[#F8FAFC] p-3 sm:flex-row sm:items-center sm:justify-between dark:bg-[#0B0C0E]">
      <div className="flex min-w-0 items-center gap-2">
        <GitBranch
          aria-hidden="true"
          className="size-4 shrink-0 text-slate-700 dark:text-slate-300"
        />
        <a
          className="min-w-0 truncate text-sm font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2 hover:text-orange-700 dark:text-slate-100 dark:decoration-slate-600 dark:hover:text-orange-300"
          href={repository.repoUrl}
          rel="noreferrer"
          target="_blank"
        >
          {repository.repoName}
        </a>
      </div>
      <span className="inline-flex items-center gap-1.5 pl-6 text-xs font-semibold text-emerald-700 sm:pl-0 dark:text-emerald-400">
        <CheckCircle2 aria-hidden="true" className="size-3.5" />
        Verified active
      </span>
    </div>
  );
}

function getGithubUsername(githubUrl?: string) {
  if (!githubUrl) return "";

  try {
    const url = new URL(githubUrl);
    if (url.hostname.toLowerCase() !== "github.com") return "";
    return url.pathname.split("/").filter(Boolean)[0] ?? "";
  } catch {
    return "";
  }
}

export function CandidateSettingsView() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const isGithubConnected = user?.isGithubConnected === true;
  const { data: candidateProfileResponse } = useCandidateProfile(Boolean(user));
  const {
    data: repositoriesResponse,
    isError: isRepositoriesError,
    isLoading: isRepositoriesLoading,
  } = useGithubPublicRepos(isGithubConnected);
  const {
    data: syncStatusResponse,
    isError: isSyncStatusError,
    isLoading: isSyncStatusLoading,
  } = useGithubSyncStatus(isGithubConnected);
  const {
    data: personalDataResponse,
    isError: isPersonalDataError,
    isLoading: isPersonalDataLoading,
  } = useGetMyPersonalData(Boolean(user));
  const { mutate: changePassword, isPending: isPasswordPending } =
    useChangePassword();
  const { mutate: disconnectGithub, isPending: isDisconnectPending } =
    useDisconnectGithub();
  const { mutate: deleteAccount, isPending: isDeletePending } =
    useDeleteMyAccount();

  const [preferences, setPreferences] =
    useState<SettingsPreferences>(defaultPreferences);
  const [savedPreferences, setSavedPreferences] =
    useState<SettingsPreferences>(defaultPreferences);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [preferencesMessage, setPreferencesMessage] = useState("");
  const [showAstOffsets, setShowAstOffsets] = useState(
    defaultPreferences.showAstOffsets,
  );
  const [isDisconnectDialogOpen, setIsDisconnectDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleteAcknowledged, setDeleteAcknowledged] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [hardwareMessage, setHardwareMessage] = useState("");
  const [exportMessage, setExportMessage] = useState("");
  const [credentialMessage, setCredentialMessage] = useState("");
  const [prooflineMessage, setProoflineMessage] = useState("");
  const [isAnonymizedIndexingEnabled, setIsAnonymizedIndexingEnabled] =
    useState(false);

  useEffect(() => {
    let isActive = true;
    const timerId = window.setTimeout(() => {
      try {
        const savedValue = window.localStorage.getItem(preferenceStorageKey);
        if (savedValue) {
          const parsedValue: unknown = JSON.parse(savedValue);
          if (!isSettingsPreferences(parsedValue)) {
            setPreferencesMessage(
              "Saved preference data was invalid. Default preferences are active.",
            );
          } else {
            setPreferences(parsedValue);
            setSavedPreferences(parsedValue);
            setShowAstOffsets(parsedValue.showAstOffsets);
          }
        }
      } catch {
        setPreferencesMessage(
          "Saved preferences could not be loaded. Default preferences are active.",
        );
      } finally {
        if (isActive) setPreferencesLoaded(true);
      }
    }, 0);

    return () => {
      isActive = false;
      window.clearTimeout(timerId);
    };
  }, []);

  const repositories =
    repositoriesResponse?.data?.filter((repository) => repository.isSelected) ??
    [];
  const githubUsername = getGithubUsername(
    candidateProfileResponse?.data?.links?.github,
  );
  const appBaseUrl = (
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://talentgraph.dev"
  ).replace(/\/+$/, "");
  const prooflineUri = githubUsername
    ? `${appBaseUrl}/c/${encodeURIComponent(githubUsername)}`
    : "";
  const syncedRepositoryCount = repositories.filter(
    (repository) => Boolean(repository.lastSyncCommitSha),
  ).length;
  const quota = syncStatusResponse?.data?.quotaDetails;
  const quotaTotal = isGithubConnected ? quota?.total : 3;
  const quotaUsed = isGithubConnected ? quota?.used : 0;
  const quotaProgress =
    quota && quota.total > 0
      ? Math.min(100, Math.max(0, (quota.used / quota.total) * 100))
      : 0;
  const quotaRemaining =
    !isGithubConnected
      ? 100
      : quota && quota.total > 0
      ? Math.max(0, ((quota.total - quota.used) / quota.total) * 100)
      : 100;
  const currentPreferences = { ...preferences, showAstOffsets };
  const hasUnsavedChanges =
    JSON.stringify(currentPreferences) !== JSON.stringify(savedPreferences);

  const updatePreference = (key: PreferenceKey, checked: boolean) => {
    setPreferences((current) => ({ ...current, [key]: checked }));
    setPreferencesMessage("");
  };

  const handleSavePreferences = () => {
    try {
      window.localStorage.setItem(
        preferenceStorageKey,
        JSON.stringify(currentPreferences),
      );
      setPreferences(currentPreferences);
      setSavedPreferences(currentPreferences);
      setPreferencesMessage("Preferences saved on this browser.");
    } catch {
      setPreferencesMessage(
        "Preferences could not be saved in this browser. Check storage permissions and try again.",
      );
    }
  };

  const handlePasswordSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCredentialMessage("");
    if (!oldPassword || !newPassword) {
      setCredentialMessage(
        "Enter your current password and the new password to continue.",
      );
      return;
    }

    changePassword(
      { oldPassword, newPassword },
      {
        onSuccess: () => {
          setOldPassword("");
          setNewPassword("");
        },
      },
    );
  };

  const handleExportPersonalData = () => {
    const personalData = personalDataResponse?.data;
    if (!personalData) {
      setExportMessage(
        "Your personal data export is unavailable. Try again after the account data has loaded.",
      );
      return;
    }

    const archive = new Blob([JSON.stringify(personalData, null, 2)], {
      type: "application/json",
    });
    const downloadUrl = URL.createObjectURL(archive);
    const downloadLink = document.createElement("a");
    downloadLink.href = downloadUrl;
    downloadLink.download = `talentgraph-personal-data-${user?.id ?? "export"}.json`;
    downloadLink.click();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
    setExportMessage("Your personal data export has been downloaded.");
  };

  const handleCopyProofline = async () => {
    if (!prooflineUri) return;

    try {
      await navigator.clipboard.writeText(prooflineUri);
      setProoflineMessage("Proofline URL copied.");
    } catch {
      setProoflineMessage(
        "Proofline URL could not be copied. Check browser clipboard permissions.",
      );
    }
  };

  const handleConfirmDeletion = () => {
    if (deleteConfirmation !== "DELETE" || !deleteAcknowledged) return;
    deleteAccount(deleteReason.trim() ? { reason: deleteReason.trim() } : undefined);
  };

  const isConnectedRepoListLoading =
    isGithubConnected && isRepositoriesLoading;
  const isConnectedRepoListError = isGithubConnected && isRepositoriesError;
  const isConnectedQuotaLoading = isGithubConnected && isSyncStatusLoading;
  const isConnectedQuotaError = isGithubConnected && isSyncStatusError;

  return (
    <div className="mx-auto min-w-0 max-w-[1440px] overflow-x-clip">
      <div className="flex min-w-0 flex-col gap-5 pb-8">
        <header className="flex min-w-0 flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="rounded bg-orange-100 px-2 py-1 font-mono text-xs font-bold text-orange-900 dark:bg-orange-500/15 dark:text-orange-300">
                SPEC SEC-2.4
              </span>
              <span className="rounded bg-emerald-100 px-2 py-1 font-mono text-xs font-bold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                GDPR-ART-17 COMPLIANT
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
              Settings
            </h1>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Configure notification delivery, GitHub evidence access, session
              security, and your data-retention controls.
            </p>
          </div>
          <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:items-center lg:justify-end">
            <button
              className={secondaryButtonClassName}
              disabled={isPersonalDataLoading || !personalDataResponse?.data}
              onClick={handleExportPersonalData}
              type="button"
            >
              <Download aria-hidden="true" className="size-4 shrink-0" />
              Export Personal Data Archive (GDPR / ZIP)
            </button>
            {exportMessage && (
              <p
                aria-live="polite"
                className="text-xs text-slate-600 dark:text-slate-400"
                role="status"
              >
                {exportMessage}
              </p>
            )}
          </div>
        </header>

        <nav
          aria-label="Settings categories"
          className="min-w-0 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-[#121417]"
        >
          <div className="flex min-w-max gap-1">
            {[
              ["identity-settings", "1. Account & Identity"],
              ["security-settings", "2. Security & Active Sessions"],
              ["github-settings", "3. GitHub Sync"],
              ["panel-notifications", "4. Notification Rules"],
              ["privacy-settings", "5. Privacy, Evidence & Deletion"],
            ].map(([sectionId, label]) => (
              <a
                className="inline-flex min-h-10 items-center rounded-lg px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-orange-50 hover:text-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:text-slate-300 dark:hover:bg-orange-500/10 dark:hover:text-orange-300"
                href={`#${sectionId}`}
                key={sectionId}
                onClick={(event) => {
                  const section = document.getElementById(sectionId);
                  if (!section) return;
                  event.preventDefault();
                  section.scrollIntoView({ behavior: "smooth", block: "start" });
                  window.history.replaceState(null, "", `#${sectionId}`);
                }}
              >
                {label}
              </a>
            ))}
          </div>
        </nav>

        <div className="grid min-w-0 grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-8">
            <section
              aria-labelledby="identity-settings-heading"
              className={`${cardClassName} scroll-mt-6 flex flex-col gap-4`}
              id="identity-settings"
            >
              <div className="flex min-w-0 flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-label={
                      user?.name?.trim()
                        ? `${user.name.trim()} avatar`
                        : "Candidate fingerprint"
                    }
                    className="flex size-12 shrink-0 items-center justify-center rounded-full border border-orange-200 bg-orange-50 text-sm font-bold text-orange-800 dark:border-orange-400/20 dark:bg-orange-500/10 dark:text-orange-300"
                    role="img"
                  >
                    {user?.name?.trim()
                      ? user.name
                          .trim()
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((part) => part[0])
                          .join("")
                          .toUpperCase()
                      : <Fingerprint aria-hidden="true" className="size-6" />}
                  </span>
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wide text-orange-700 dark:text-orange-300">
                      MOD_ID: IDN-01
                    </p>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Profile Identity &amp; Verification Status
                    </p>
                    <h2
                      className="mt-1 break-words text-lg font-bold text-slate-900 dark:text-slate-100"
                      id="identity-settings-heading"
                    >
                      {user?.name?.trim() || "Name unavailable"}
                    </h2>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      {syncedRepositoryCount === 0
                        ? "0/3 repositories synced · Initial verification stage"
                        : `${syncedRepositoryCount}/3 repositories synced · AST verification pending`}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
                    <Shield aria-hidden="true" className="size-3.5" />
                    {syncedRepositoryCount === 0
                      ? "Unverified / Initial"
                      : "Unverified"}
                  </span>
                  <Link
                    className={secondaryButtonClassName}
                    href="/candidate/profile"
                  >
                    Edit Professional Title
                  </Link>
                </div>
              </div>

              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="min-w-0 rounded-lg bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E]">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    GitHub Primary Identity
                  </p>
                  <p className="mt-2 break-all text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {githubUsername ? `@${githubUsername}` : "Not linked"}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E]">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Verified Contact Route
                  </p>
                  <p className="mt-2 break-all text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {user?.email?.trim() || "Pending verification"}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    {user?.emailVerified
                      ? "Verified"
                      : "Pending verification"}
                  </p>
                </div>
              </div>

              <div className="min-w-0 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/10 dark:bg-[#0B0C0E] sm:p-4">
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                      Public Candidate Proofline URI
                    </p>
                    <p className="mt-1 break-all font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {prooflineUri || "Not published · Link a GitHub identity first"}
                    </p>
                  </div>
                  <button
                    aria-label="Copy public candidate Proofline URL"
                    className={`${secondaryButtonClassName} shrink-0`}
                    disabled={!prooflineUri}
                    onClick={handleCopyProofline}
                    type="button"
                  >
                    <Copy aria-hidden="true" className="size-4" />
                    Copy URL
                  </button>
                </div>
                {prooflineMessage && (
                  <p
                    aria-live="polite"
                    className={`mt-2 text-xs ${
                      prooflineMessage.includes("could not")
                        ? "text-red-700 dark:text-red-400"
                        : "text-emerald-700 dark:text-emerald-400"
                    }`}
                    role={
                      prooflineMessage.includes("could not")
                        ? "alert"
                        : "status"
                    }
                  >
                    {prooflineMessage}
                  </p>
                )}
              </div>

              <PreferenceSwitch
                checked={isAnonymizedIndexingEnabled}
                description="Allow anonymized skill evidence to contribute to the public SkillGraph index."
                label="Public Anonymized SkillGraph Indexing"
                onChange={() =>
                  setIsAnonymizedIndexingEnabled((enabled) => !enabled)
                }
              />

              <div className="border-t border-slate-200 pt-3 text-xs text-slate-600 dark:border-white/10 dark:text-slate-400">
                Timezone &amp; Locale: Asia/Dhaka (BST, UTC+6)
              </div>
            </section>

            <section
              aria-labelledby="github-scopes-heading"
              className="flex min-w-0 flex-col gap-4"
              id="github-settings"
            >
              <SettingsSectionHeading
                code="SPEC SEC-2.4"
                icon={GitBranch}
                id="github-scopes-heading"
                title="GitHub Scopes & Evidence Authorizations"
              />
              <div
                className={`${cardClassName} flex flex-col gap-4`}
                id="oauth-scope-matrix"
              >
                <div className="flex min-w-0 items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-400/20 dark:bg-amber-500/10 sm:p-4">
                  <LockKeyhole
                    aria-hidden="true"
                    className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-300"
                  />
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Decoupled OAuth &amp; Historical Evidence Protocol
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      Revoking OAuth stops future repository synchronization.
                      Existing verified AST snapshots remain associated with
                      active applications unless you separately request an
                      evidence purge.
                    </p>
                  </div>
                </div>

                <div className="rounded-lg bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E] sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      OAuth Scope Matrix
                    </h3>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                      <CheckCircle2 aria-hidden="true" className="size-3.5" />
                      Least-Privilege Enforced
                    </span>
                  </div>
                  <p className="mt-2 break-words rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 dark:border-white/10 dark:bg-[#141414] dark:text-slate-100">
                    read:user, repo:status (Public Repositories Only)
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Read-only access is limited to public repository evidence.
                    No repository write permission is requested.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Verified Active Repositories (
                    {isConnectedRepoListLoading
                      ? "Loading"
                      : isConnectedRepoListError
                        ? "Unavailable"
                        : repositories.length}{" "}
                    of {quotaTotal ?? "—"})
                  </h3>
                  <span className="rounded bg-orange-100 px-2 py-1 font-mono text-xs font-semibold text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">
                    Monthly Quota:{" "}
                    {!isGithubConnected
                      ? "0/3 Used"
                      : isConnectedQuotaLoading
                        ? "Loading"
                        : isConnectedQuotaError || !quota
                          ? "Unavailable"
                          : `${quota.used}/${quota.total} Used`}
                  </span>
                </div>

                {!isGithubConnected ? (
                  <div className="flex min-w-0 flex-col items-center rounded-lg border border-dashed border-slate-300 bg-[#F8FAFC] px-4 py-6 text-center dark:border-white/15 dark:bg-[#0B0C0E]">
                    <GitBranch
                      aria-hidden="true"
                      className="size-6 text-slate-500 dark:text-slate-400"
                    />
                    <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      No GitHub repositories linked yet
                    </h3>
                    <p className="mt-1 max-w-lg text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      Connect your GitHub account to index public repositories
                      for AST verification.
                    </p>
                  </div>
                ) : isConnectedRepoListLoading ? (
                  <p
                    aria-live="polite"
                    className="rounded-lg bg-[#F8FAFC] px-3 py-4 text-xs text-slate-600 dark:bg-[#0B0C0E] dark:text-slate-400"
                    role="status"
                  >
                    Loading linked repositories…
                  </p>
                ) : isConnectedRepoListError ? (
                  <p
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-3 text-xs text-red-800 dark:border-red-400/20 dark:bg-red-500/10 dark:text-red-300"
                    role="alert"
                  >
                    Linked repositories could not be loaded. Try again later.
                  </p>
                ) : repositories.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {repositories.map((repository) => (
                      <RepositoryRow
                        key={repository.id ?? repository.repoUrl}
                        repository={repository}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex min-w-0 flex-col items-center rounded-lg border border-dashed border-slate-300 bg-[#F8FAFC] px-4 py-6 text-center dark:border-white/15 dark:bg-[#0B0C0E]">
                    <GitBranch
                      aria-hidden="true"
                      className="size-6 text-slate-500 dark:text-slate-400"
                    />
                    <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      No active repositories yet
                    </h3>
                    <p className="mt-1 max-w-lg text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      Select public repositories to index them for AST
                      verification.
                    </p>
                  </div>
                )}

                <div className="flex flex-col gap-2 rounded-lg bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E] sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Monthly Repository Allocation (Asia/Dhaka)
                    </h3>
                    <span className="font-mono text-xs text-slate-700 dark:text-slate-300">
                      {!isGithubConnected
                        ? "0 of 3 slots used"
                        : isConnectedQuotaLoading
                          ? "Loading quota"
                          : isConnectedQuotaError || !quota
                            ? "Quota unavailable"
                            : `${quota.used} of ${quota.total} slots used`}
                    </span>
                  </div>
                  {!isGithubConnected || quota ? (
                    <div
                      aria-label={`Monthly repository allocation: ${quotaUsed ?? 0} of ${quotaTotal ?? 3} slots used`}
                      aria-valuemax={quotaTotal ?? 3}
                      aria-valuemin={0}
                      aria-valuenow={quotaUsed ?? 0}
                      className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"
                      role="progressbar"
                    >
                      <div
                        className="h-full rounded-full bg-orange-500 transition-[width]"
                        style={{
                          width: `${!isGithubConnected ? 0 : quotaProgress}%`,
                        }}
                      />
                    </div>
                  ) : isConnectedQuotaError ? (
                    <p
                      className="text-xs text-red-700 dark:text-red-400"
                      role="alert"
                    >
                      Monthly quota could not be loaded.
                    </p>
                  ) : (
                    <p
                      aria-live="polite"
                      className="h-2 animate-pulse rounded-full bg-slate-200 dark:bg-white/10"
                      role="status"
                    >
                      <span className="sr-only">Loading repository quota</span>
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <span>Free Plan Limit: {quotaTotal ?? 3} Repos</span>
                    <span>Quota refreshes on the 1st of each month</span>
                  </div>
                </div>

                <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
                  <Link
                    className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-orange-700 hover:text-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:text-orange-400 dark:hover:text-orange-300"
                    href="/candidate/profile"
                    title="Open your profile to manage the linked GitHub account"
                  >
                    Re-authorize OAuth Scopes
                    <ArrowRight aria-hidden="true" className="size-3.5" />
                  </Link>
                  <button
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-400/20 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/15"
                    disabled={!isGithubConnected || isDisconnectPending}
                    onClick={() => setIsDisconnectDialogOpen(true)}
                    type="button"
                  >
                    <LockKeyhole aria-hidden="true" className="size-4" />
                    {isDisconnectPending
                      ? "Revoking…"
                      : "Revoke GitHub Connection"}
                  </button>
                </div>
              </div>
            </section>

            <section
              aria-labelledby="hardware-heading"
              className="flex min-w-0 flex-col gap-4"
              id="security-settings"
            >
              <SettingsSectionHeading
                code="HARDWARE_TEE_SYNC"
                icon={ShieldCheck}
                iconClassName="text-sky-600 dark:text-sky-400"
                title="Security & Hardware Devices"
              />
              <div className={`${cardClassName} flex flex-col gap-4`}>
                <h3
                  className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                  id="hardware-heading"
                >
                  Authenticated Web &amp; Hardware Sessions
                </h3>

                <SessionInfo
                  detail="SHA-256 JWT Attested"
                  icon={Laptop}
                  iconClassName="text-orange-600 dark:text-orange-400"
                  label="Current Web Session"
                  trailing={
                    <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">
                      Current Session
                    </span>
                  }
                />

                <div className="flex min-w-0 flex-col gap-3 rounded-lg bg-[#F8FAFC] p-3 sm:flex-row sm:items-start sm:justify-between sm:p-4 dark:bg-[#0B0C0E]">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white dark:bg-[#141414]">
                      <Smartphone
                        aria-hidden="true"
                        className="size-5 text-sky-600 dark:text-sky-400"
                      />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Mobile Companion Bridge — Unpaired
                      </h3>
                      <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        <ShieldCheck aria-hidden="true" className="size-3.5" />
                        Hardware Attestation: Play Integrity Ready
                      </p>
                    </div>
                  </div>
                  <button
                    className={`${secondaryButtonClassName} shrink-0 self-start`}
                    onClick={() =>
                      setHardwareMessage(
                        "Companion pairing is not available through this settings view yet.",
                      )
                    }
                    type="button"
                  >
                    Pair Companion
                  </button>
                </div>

                <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
                  <button
                    className={secondaryButtonClassName}
                    onClick={() =>
                      setHardwareMessage(
                        "Web session termination is not available through this settings view yet.",
                      )
                    }
                    type="button"
                  >
                    <LockKeyhole aria-hidden="true" className="size-4" />
                    Terminate Other Web Sessions
                  </button>
                  <span className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Sensitive account operations require cryptographic
                    re-authentication.
                  </span>
                </div>
                {hardwareMessage && (
                  <p
                    aria-live="polite"
                    className="text-xs text-slate-600 dark:text-slate-400"
                    role="status"
                  >
                    {hardwareMessage}
                  </p>
                )}
              </div>
            </section>

            <section
              aria-labelledby="retention-heading"
              className="flex min-w-0 flex-col gap-4"
              id="privacy-settings"
            >
              <SettingsSectionHeading
                code="GDPR-ART-17 COMPLIANT"
                icon={Shield}
                iconClassName="text-amber-600 dark:text-amber-400"
                title="Privacy, Audit Logs & Evidence Retention"
              />
              <div className={`${cardClassName} flex flex-col gap-5`}>
                <h3
                  className="text-sm font-bold text-slate-900 dark:text-slate-100"
                  id="retention-heading"
                >
                  Cryptographic Retention Architecture
                </h3>

                <div className="flex flex-col gap-5">
                  <RetentionRow
                    description="Stored as integrity-protected snapshots for active recruitment workflows. Not used to train general-purpose models."
                    icon={FileText}
                    iconClassName="text-orange-600 dark:text-orange-400"
                    title="CV & Resume Parsed Artifacts"
                  />
                  <RetentionRow
                    badge="Encrypted At Rest"
                    badgeClassName="bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300"
                    description="Assessment evidence is available only to authorized human reviewers and is retained according to the assessment retention policy."
                    icon={LockKeyhole}
                    iconClassName="text-sky-600 dark:text-sky-400"
                    title="Biometric Camera Snapshots"
                  />
                  <RetentionRow
                    badge="Protocol Invariant"
                    badgeClassName="bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                    description="Assessment results, code evidence, and submission timelines are not disclosed to peers or publicly indexable."
                    icon={UserCheck}
                    iconClassName="text-emerald-600 dark:text-emerald-400"
                    title="Zero Peer Disclosure Charter"
                  />
                </div>

                <div className="flex flex-col gap-4 rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-400/20 dark:bg-red-500/10">
                  <div className="flex min-w-0 items-start gap-3">
                    <AlertTriangle
                      aria-hidden="true"
                      className="mt-0.5 size-5 shrink-0 text-red-700 dark:text-red-400"
                    />
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-red-900 dark:text-red-200">
                        Purge Stored Evidence &amp; Delete Account
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-red-800 dark:text-red-300">
                        This action is irreversible and can remove your
                        account, active applications, and stored evidence.
                        Requires 2FA GitHub OAuth challenge confirmation.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col gap-3 border-t border-red-200 pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-red-400/20">
                    <p className="text-xs font-medium text-red-800 dark:text-red-300">
                      Review the impact before submitting a deletion request.
                    </p>
                    <button
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-red-700 px-3 py-2 text-xs font-bold text-zinc-950 dark:text-white transition-colors hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-red-50 dark:bg-red-600 dark:hover:bg-red-500 dark:focus-visible:ring-offset-[#171111]"
                      onClick={() => setIsDeleteDialogOpen(true)}
                      type="button"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                      Request Complete Data Deletion
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 dark:border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Personal Data Snapshot
                      </h3>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        Download a copy of the account data currently stored.
                      </p>
                    </div>
                    <button
                      className={secondaryButtonClassName}
                      disabled={isPersonalDataLoading || !personalDataResponse?.data}
                      onClick={handleExportPersonalData}
                      type="button"
                    >
                      <Download aria-hidden="true" className="size-4" />
                      Download JSON Export
                    </button>
                  </div>
                  {isPersonalDataLoading && (
                    <p
                      aria-live="polite"
                      className="text-xs text-slate-600 dark:text-slate-400"
                      role="status"
                    >
                      Loading personal data…
                    </p>
                  )}
                  {isPersonalDataError && (
                    <p
                      className="text-xs text-red-700 dark:text-red-400"
                      role="alert"
                    >
                      Personal data could not be loaded for export.
                    </p>
                  )}
                  {exportMessage && (
                    <p
                      aria-live="polite"
                      className="text-xs text-slate-600 dark:text-slate-400"
                      role="status"
                    >
                      {exportMessage}
                    </p>
                  )}
                </div>

                <details className="group rounded-lg border border-slate-200 bg-[#F8FAFC] dark:border-white/10 dark:bg-[#0B0C0E]">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3 text-sm font-semibold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:text-slate-100 sm:p-4">
                    <span className="flex items-center gap-2">
                      <KeyRound
                        aria-hidden="true"
                        className="size-4 text-orange-600 dark:text-orange-400"
                      />
                      Change Account Password
                    </span>
                    <ArrowRight
                      aria-hidden="true"
                      className="size-4 rotate-90 transition-transform group-open:-rotate-90"
                    />
                  </summary>
                  <form
                    className="flex flex-col gap-3 border-t border-slate-200 p-3 dark:border-white/10 sm:p-4"
                    onSubmit={handlePasswordSubmit}
                  >
                    {user?.needPasswordChange && (
                      <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200">
                        Your account is using a temporary password. Please set
                        a new password.
                      </p>
                    )}
                    <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Current password
                      <input
                        autoComplete="current-password"
                        className={inputClassName}
                        disabled={isPasswordPending}
                        onChange={(event) => setOldPassword(event.target.value)}
                        type="password"
                        value={oldPassword}
                      />
                    </label>
                    <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      New password
                      <input
                        autoComplete="new-password"
                        className={inputClassName}
                        disabled={isPasswordPending}
                        onChange={(event) => setNewPassword(event.target.value)}
                        type="password"
                        value={newPassword}
                      />
                    </label>
                    {credentialMessage && (
                      <p className="text-xs text-red-700 dark:text-red-400" role="alert">
                        {credentialMessage}
                      </p>
                    )}
                    <button
                      className={`${primaryButtonClassName} self-start`}
                      disabled={isPasswordPending}
                      type="submit"
                    >
                      {isPasswordPending ? "Updating…" : "Update Password"}
                    </button>
                  </form>
                </details>
              </div>
            </section>
          </div>

          <aside
            aria-label="Settings summary and attestation status"
            className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-[calc(var(--landing-navbar-height)+1rem)] lg:col-span-4"
          >
            <section
              aria-labelledby="appearance-heading"
              className={`${cardClassName} flex flex-col gap-5`}
            >
              <div className="space-y-1">
                <h2
                  className="text-sm font-bold text-slate-900 dark:text-slate-100"
                  id="appearance-heading"
                >
                  Appearance &amp; Environment
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Tailor your interface and locale runtime.
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Interface Theme
                </span>
                <div
                  aria-label="Interface theme"
                  className="grid grid-cols-3 gap-2"
                  role="group"
                >
                  {themeOptions.map(({ value, label, icon: Icon }) => (
                    <button
                      aria-pressed={theme === value}
                      className={`flex flex-col items-center justify-center space-y-1.5 rounded-lg p-3 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                        theme === value
                          ? "bg-orange-50 font-semibold text-orange-900 dark:bg-white/10 dark:text-slate-100"
                          : "bg-[#F8FAFC] text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:bg-[#0B0C0E] dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100"
                      }`}
                      key={value}
                      onClick={() => setTheme(value)}
                      type="button"
                    >
                      <Icon
                        aria-hidden="true"
                        className={`size-5 ${
                          theme === value
                            ? "text-orange-600 dark:text-orange-400"
                            : ""
                        }`}
                      />
                      {label}
                      <span
                        aria-hidden="true"
                        className={`size-1.5 rounded-full ${
                          theme === value
                            ? "bg-orange-500"
                            : "bg-transparent"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Language &amp; Grammar
                </span>
                <div className="flex items-center justify-between rounded-lg bg-[#F8FAFC] p-3 dark:bg-[#0B0C0E]">
                  <span className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    English (US / Technical Spec)
                  </span>
                  <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                    en-US
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="block text-xs font-medium text-slate-900 dark:text-slate-100">
                      Inline AST Hex Provenance
                    </span>
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      Show node offsets in candidate view
                    </span>
                  </div>
                  <label className="relative inline-flex shrink-0 cursor-pointer items-center">
                    <input
                      aria-label="Inline AST Hex Provenance"
                      checked={showAstOffsets}
                      className="peer sr-only"
                      onChange={(event) => {
                        setShowAstOffsets(event.target.checked);
                        setPreferencesMessage("");
                      }}
                      type="checkbox"
                    />
                    <span
                      aria-hidden="true"
                      className="relative h-5 w-9 rounded-full bg-slate-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-orange-500 peer-checked:after:translate-x-4 peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-orange-500 dark:bg-slate-700"
                    />
                  </label>
                </div>
              </div>
            </section>

            <section
              aria-labelledby="notification-rules-heading"
              className={`${cardClassName} flex flex-col gap-4`}
              id="panel-notifications"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  className="text-sm font-bold text-slate-900 dark:text-slate-100"
                  id="notification-rules-heading"
                >
                  Notification Rules
                </h2>
                <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                  DISPATCH: ACTIVE
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Direct telemetry delivered via email digest and authenticated
                mobile notification.
              </p>

              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <label
                      className="text-xs font-medium text-slate-900 dark:text-slate-100"
                      htmlFor="settings-assessment-status"
                    >
                      Assessment Status Changes
                    </label>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Invites, proctor checks &amp; score validations
                    </p>
                  </div>
                  <input
                    checked={preferences.assessmentInvitations}
                    className="mt-1 size-4 shrink-0 accent-orange-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:bg-[#0B0C0E]"
                    id="settings-assessment-status"
                    onChange={(event) =>
                      updatePreference(
                        "assessmentInvitations",
                        event.target.checked,
                      )
                    }
                    type="checkbox"
                  />
                </div>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <label
                      className="text-xs font-medium text-slate-900 dark:text-slate-100"
                      htmlFor="settings-ast-sync"
                    >
                      AST Code Sync Alerts
                    </label>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Notify when a commit indexes &gt;100 verified lines
                    </p>
                  </div>
                  <input
                    checked={preferences.astSyncAlerts}
                    className="mt-1 size-4 shrink-0 accent-orange-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:bg-[#0B0C0E]"
                    id="settings-ast-sync"
                    onChange={(event) =>
                      updatePreference("astSyncAlerts", event.target.checked)
                    }
                    type="checkbox"
                  />
                </div>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <label
                      className="text-xs font-medium text-slate-900 dark:text-slate-100"
                      htmlFor="settings-monthly-quota"
                    >
                      Monthly Quota Resets
                    </label>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Receive quota refresh notice on the 1st
                    </p>
                  </div>
                  <input
                    checked={preferences.monthlyQuotaReset}
                    className="mt-1 size-4 shrink-0 accent-orange-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:bg-[#0B0C0E]"
                    id="settings-monthly-quota"
                    onChange={(event) =>
                      updatePreference(
                        "monthlyQuotaReset",
                        event.target.checked,
                      )
                    }
                    type="checkbox"
                  />
                </div>
              </div>

              <div className="pt-1">
                <button
                  className="w-full rounded-lg bg-slate-100 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/15"
                  disabled={!preferencesLoaded || !hasUnsavedChanges}
                  onClick={handleSavePreferences}
                  type="button"
                >
                  Save Preferences
                </button>
                {preferencesMessage && (
                  <p
                    aria-live="polite"
                    className={`mt-2 text-xs ${
                      preferencesMessage.includes("could not") ||
                      preferencesMessage.includes("invalid")
                        ? "text-red-700 dark:text-red-400"
                        : "text-emerald-700 dark:text-emerald-400"
                    }`}
                    role={
                      preferencesMessage.includes("could not") ||
                      preferencesMessage.includes("invalid")
                        ? "alert"
                        : "status"
                    }
                  >
                    {preferencesMessage}
                  </p>
                )}
              </div>
            </section>

            <section
              aria-labelledby="attestation-heading"
              className={`${cardClassName} flex flex-col gap-4`}
            >
              <div className="flex items-center gap-2">
                <ShieldCheck
                  aria-hidden="true"
                  className="size-5 text-sky-600 dark:text-sky-400"
                />
                <h2
                  className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100"
                  id="attestation-heading"
                >
                  Attestation Health
                </h2>
              </div>

              <div className="flex flex-col gap-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-400">
                    Identity Provider
                  </span>
                  <span
                    className={`font-semibold ${
                      isGithubConnected
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-slate-800 dark:text-slate-200"
                    }`}
                  >
                    GitHub OAuth ({isGithubConnected ? "Linked" : "Unlinked"})
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-400">
                    Proctor Companion
                  </span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Not Paired
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-400">
                    AST Parsing Engine
                  </span>
                  <span className="font-mono font-semibold text-sky-700 dark:text-sky-300">
                    v2.4-tree-sitter
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-400">
                    Quota Exhaustion
                  </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {isConnectedQuotaLoading
                      ? "Loading"
                      : isConnectedQuotaError || (isGithubConnected && !quota)
                        ? "Unavailable"
                        : `${quotaRemaining.toFixed(1)}% Remaining`}
                  </span>
                </div>
                {isConnectedQuotaError && (
                  <p
                    className="text-xs text-red-700 dark:text-red-400"
                    role="alert"
                  >
                    Quota attestation could not be loaded.
                  </p>
                )}
              </div>
            </section>
          </aside>
        </div>
      </div>

      {isDisconnectDialogOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4">
          <section
            aria-labelledby="disconnect-dialog-title"
            aria-modal="true"
            className="my-auto w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#141414]"
            role="alertdialog"
          >
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300">
                <GitBranch aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                  id="disconnect-dialog-title"
                >
                  Revoke GitHub Connection?
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  This disconnects GitHub synchronization. Existing verified
                  evidence remains separate from OAuth revocation.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                className={secondaryButtonClassName}
                onClick={() => setIsDisconnectDialogOpen(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-red-700 px-3 py-2 text-xs font-bold text-zinc-950 dark:text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-red-600 dark:hover:bg-red-500"
                disabled={isDisconnectPending}
                onClick={() => {
                  disconnectGithub();
                  setIsDisconnectDialogOpen(false);
                }}
                type="button"
              >
                {isDisconnectPending ? "Revoking…" : "Revoke Connection"}
              </button>
            </div>
          </section>
        </div>
      )}

      {isDeleteDialogOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4">
          <section
            aria-describedby="delete-dialog-description"
            aria-labelledby="delete-dialog-title"
            aria-modal="true"
            className="my-auto w-full max-w-lg rounded-xl border border-red-200 bg-white p-5 shadow-2xl dark:border-red-400/20 dark:bg-[#141414] sm:p-6"
            role="alertdialog"
          >
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300">
                <AlertTriangle aria-hidden="true" className="size-5" />
              </span>
              <div className="min-w-0">
                <h2
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                  id="delete-dialog-title"
                >
                  Request complete data deletion?
                </h2>
                <p
                  className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400"
                  id="delete-dialog-description"
                >
                  Requires 2FA GitHub OAuth challenge confirmation. This request
                  permanently deactivates the account and cannot be undone.
                </p>
              </div>
            </div>
            <label className="mt-5 flex flex-col gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Type DELETE to confirm
              <input
                autoComplete="off"
                className={inputClassName}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
                value={deleteConfirmation}
              />
            </label>
            <label className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              <input
                checked={deleteAcknowledged}
                className="mt-0.5 size-4 shrink-0 accent-red-600"
                onChange={(event) =>
                  setDeleteAcknowledged(event.target.checked)
                }
                type="checkbox"
              />
              I understand this action is permanent, may remove stored evidence
              and active applications, and requires the GitHub OAuth 2FA
              challenge.
            </label>
            <label className="mt-3 flex flex-col gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Optional reason
              <textarea
                className="min-h-20 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-500 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-100 dark:placeholder:text-slate-500"
                onChange={(event) => setDeleteReason(event.target.value)}
                value={deleteReason}
              />
            </label>
            <div className="mt-5 flex flex-col-reverse justify-end gap-2 sm:flex-row">
              <button
                className={secondaryButtonClassName}
                disabled={isDeletePending}
                onClick={() => {
                  setIsDeleteDialogOpen(false);
                  setDeleteConfirmation("");
                  setDeleteAcknowledged(false);
                }}
                type="button"
              >
                Cancel
              </button>
              <button
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-red-700 px-3 py-2 text-xs font-bold text-zinc-950 dark:text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-red-600 dark:hover:bg-red-500"
                disabled={
                  isDeletePending ||
                  deleteConfirmation !== "DELETE" ||
                  !deleteAcknowledged
                }
                onClick={handleConfirmDeletion}
                type="button"
              >
                <Trash2 aria-hidden="true" className="size-4" />
                {isDeletePending ? "Submitting…" : "Confirm Deletion Request"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
