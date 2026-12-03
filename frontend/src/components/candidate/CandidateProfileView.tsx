"use client";

import {
  Archive,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Link2,
  MapPin,
  Phone,
  Plus,
  Search,
  Save,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { GithubIcon } from "@/asset/svg/GithubIcon";
import {
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";

interface ProfileDraft {
  name: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  github: string;
  linkedin: string;
  portfolio: string;
  summary: string;
}

interface EducationEntry {
  id: number;
  institution: string;
  degree: string;
  graduation: string;
  result: string;
}

interface CvSnapshot {
  version: string;
  file: File;
  uploadedAt: string;
}

interface Repository {
  id: string;
  name: string;
  url: string;
  selected: boolean;
}

const initialProfile: ProfileDraft = {
  name: "",
  headline: "",
  email: "",
  phone: "",
  location: "",
  github: "",
  linkedin: "",
  portfolio: "",
  summary: "",
};

const cardClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/[0.08] dark:bg-[#121417]";
const inputClass =
  "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#090D16] outline-none placeholder:text-slate-500 focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-[#F97316]";
const secondaryButtonClass =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#090D16] transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:border-white/10 dark:bg-[#121417] dark:text-white dark:hover:bg-[#1B1E22]";
const primaryButtonClass =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-3.5 py-2 text-sm font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:text-[#0B0C0E] dark:focus-visible:ring-offset-[#121417]";
const fieldLabelClass =
  "mb-1.5 block text-xs font-semibold text-slate-700 dark:text-zinc-300";
const quietTextClass = "text-sm text-slate-600 dark:text-zinc-400";
const eyebrowClass =
  "text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-zinc-400";

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function CandidateProfileView() {
  const [profile, setProfile] = useState<ProfileDraft>(initialProfile);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileSavedAt, setProfileSavedAt] = useState("");
  const [showProfilePreview, setShowProfilePreview] = useState(false);
  const [education, setEducation] = useState<EducationEntry[]>([]);
  const [educationDraft, setEducationDraft] = useState({
    institution: "",
    degree: "",
    graduation: "",
    result: "",
  });
  const [educationError, setEducationError] = useState("");
  const [snapshots, setSnapshots] = useState<CvSnapshot[]>([]);
  const [viewingSnapshotVersion, setViewingSnapshotVersion] = useState<
    string | null
  >(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [cvMessage, setCvMessage] = useState("");
  const cvInputRef = useRef<HTMLInputElement>(null);
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [repositorySearch, setRepositorySearch] = useState("");
  const [repositoryUrl, setRepositoryUrl] = useState("");
  const [repositoryError, setRepositoryError] = useState("");
  const [repositoryMessage, setRepositoryMessage] = useState("");
  const [isGithubConnected, setIsGithubConnected] = useState(false);
  const [savedRepositoryIds, setSavedRepositoryIds] = useState<string[]>([]);
  const [syncMessage, setSyncMessage] = useState("");
  const [nextEducationId, setNextEducationId] = useState(1);

  const activeCv = snapshots[snapshots.length - 1] ?? null;
  const selectedRepositoryCount = repositories.filter(
    (repository) => repository.selected,
  ).length;
  const visibleRepositories = useMemo(() => {
    const query = repositorySearch.trim().toLowerCase();
    if (!query) return repositories;
    return repositories.filter(
      (repository) =>
        repository.name.toLowerCase().includes(query) ||
        repository.url.toLowerCase().includes(query),
    );
  }, [repositories, repositorySearch]);

  const updateProfile = (field: keyof ProfileDraft, value: string) => {
    setProfile((current) => ({ ...current, [field]: value }));
    setProfileSaved(false);
  };

  const saveProfile = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    setProfileSaved(true);
    setProfileSavedAt(new Date().toLocaleTimeString());
  };

  const addEducation = () => {
    if (!educationDraft.institution.trim()) {
      setEducationError("Add an institution before saving this entry.");
      return;
    }

    setEducation((entries) => [
      ...entries,
      {
        id: nextEducationId,
        institution: educationDraft.institution.trim(),
        degree: educationDraft.degree.trim(),
        graduation: educationDraft.graduation.trim(),
        result: educationDraft.result.trim(),
      },
    ]);
    setNextEducationId((current) => current + 1);
    setEducationDraft({
      institution: "",
      degree: "",
      graduation: "",
      result: "",
    });
    setEducationError("");
    setProfileSaved(false);
  };

  const removeEducation = (id: number) => {
    setEducation((entries) => entries.filter((entry) => entry.id !== id));
    setProfileSaved(false);
  };

  const addCvSnapshot = (file?: File) => {
    if (!file) return;

    const fileExtension = file.name.split(".").pop()?.toLowerCase();
    if (fileExtension !== "pdf" && fileExtension !== "docx") {
      setCvMessage("Choose a PDF or DOCX file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setCvMessage("The file is larger than the 10 MB limit.");
      return;
    }

    const version = `v${snapshots.length + 1}`;
    setSnapshots((current) => [
      ...current,
      { version, file, uploadedAt: new Date().toLocaleString() },
    ]);
    setViewingSnapshotVersion(version);
    setCvMessage(
      `${file.name} was added to this session's local snapshot ledger. No CV parsing was run.`,
    );
  };

  const handleCvDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDraggingFile(false);
    addCvSnapshot(event.dataTransfer.files[0]);
  };

  const downloadCv = () => {
    if (!activeCv) return;
    const objectUrl = URL.createObjectURL(activeCv.file);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = activeCv.file.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  };

  const addRepository = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRepositoryError("");
    setRepositoryMessage("");

    let url: URL;
    try {
      url = new URL(repositoryUrl.trim());
    } catch {
      setRepositoryError("Enter a full public GitHub repository URL.");
      return;
    }

    const parts = url.pathname.split("/").filter(Boolean);
    if (
      !["github.com", "www.github.com"].includes(url.hostname.toLowerCase()) ||
      parts.length < 2
    ) {
      setRepositoryError("Use a URL in the form github.com/owner/repository.");
      return;
    }

    const owner = parts[0];
    const repositoryName = parts[1].replace(/\.git$/i, "");
    const name = `${owner}/${repositoryName}`;
    const id = name.toLowerCase();
    if (repositories.some((repository) => repository.id === id)) {
      setRepositoryError("That repository is already in your local list.");
      return;
    }

    setRepositories((current) => [
      ...current,
      {
        id,
        name,
        url: `https://github.com/${owner}/${repositoryName}`,
        selected: false,
      },
    ]);
    setRepositoryUrl("");
    setRepositoryMessage(`${name} was added to this session.`);
  };

  const toggleRepository = (id: string) => {
    setRepositories((current) =>
      current.map((repository) =>
        repository.id === id
          ? { ...repository, selected: !repository.selected }
          : repository,
      ),
    );
    setSavedRepositoryIds([]);
    setRepositoryMessage("Selection changed. Save it to keep this session's selection.");
    setSyncMessage("");
  };

  const saveRepositorySelection = () => {
    const selectedIds = repositories
      .filter((repository) => repository.selected)
      .map((repository) => repository.id);
    setSavedRepositoryIds(selectedIds);
    setRepositoryMessage(
      `${selectedIds.length} ${selectedIds.length === 1 ? "repository" : "repositories"} saved in this session.`,
    );
  };

  const syncRepositories = () => {
    if (!isGithubConnected) {
      setSyncMessage("Connect GitHub in this local preview before starting a sync.");
      return;
    }
    if (selectedRepositoryCount === 0) {
      setSyncMessage("Select at least one repository before starting a sync.");
      return;
    }
    setSyncMessage(
      `Local sync preview completed for ${selectedRepositoryCount} ${selectedRepositoryCount === 1 ? "repository" : "repositories"}. No remote data was fetched.`,
    );
  };

  const scrollToProofline = () => {
    document.getElementById("profile-proofline")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  const viewedSnapshot = snapshots.find(
    (snapshot) => snapshot.version === viewingSnapshotVersion,
  );
  const profileInitials = initials(profile.name);

  return (
    <div className="min-h-[calc(100svh-4rem)] w-full min-w-0 overflow-x-clip text-[#090D16] dark:text-white">
      <div className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-5 sm:gap-6">
        <header className="flex min-w-0 flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-white/10">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                <span className="size-1.5 rounded-full bg-amber-600 dark:bg-amber-300" />
                Profile not assigned
              </span>
              <span className="text-xs text-slate-600 dark:text-zinc-400">
                Changes stay in this browser session
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#090D16] sm:text-3xl dark:text-white">
              Candidate Profile &amp; Evidence Ingestion
            </h1>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600 dark:text-zinc-400">
              Add your professional identity, CV snapshots, and repositories.
              Evidence is not ingested or verified in this local preview.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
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
              onClick={() => saveProfile()}
              className={primaryButtonClass}
            >
              {profileSaved ? (
                <Check aria-hidden="true" className="size-4" />
              ) : (
                <Save aria-hidden="true" className="size-4" />
              )}
              {profileSaved ? "Saved in session" : "Save changes"}
            </button>
          </div>
        </header>

        {profileSaved && (
          <p
            className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
            role="status"
          >
            <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
            Profile changes saved locally at {profileSavedAt}.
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
                      Identity and portfolio details
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                  <ShieldCheck aria-hidden="true" className="size-3.5" />
                  Not verified
                </span>
              </div>

              <form className="space-y-5" onSubmit={saveProfile}>
                <div className="flex min-w-0 flex-col gap-4 sm:flex-row">
                  <div
                    aria-label={
                      profileInitials
                        ? `Profile initials ${profileInitials}`
                        : "No profile photo assigned"
                    }
                    className="flex size-16 shrink-0 items-center justify-center self-start rounded-xl border border-slate-200 bg-[#F8FAFC] text-xl font-bold text-slate-600 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-300"
                  >
                    {profileInitials || <UserRound aria-hidden="true" className="size-7" />}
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
                        onChange={(event) =>
                          updateProfile("name", event.target.value)
                        }
                        placeholder="Add your name"
                        value={profile.name}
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
                        onChange={(event) =>
                          updateProfile("headline", event.target.value)
                        }
                        placeholder="Add your professional headline"
                        value={profile.headline}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label className={fieldLabelClass} htmlFor="candidate-email">
                      Email
                    </label>
                    <input
                      autoComplete="email"
                      className={inputClass}
                      id="candidate-email"
                      onChange={(event) =>
                        updateProfile("email", event.target.value)
                      }
                      placeholder="you@example.com"
                      type="email"
                      value={profile.email}
                    />
                  </div>
                  <div className="min-w-0">
                    <label className={fieldLabelClass} htmlFor="candidate-phone">
                      Phone
                    </label>
                    <div className="relative">
                      <Phone
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-500 dark:text-zinc-500"
                      />
                      <input
                        autoComplete="tel"
                        className={`${inputClass} pl-9`}
                        id="candidate-phone"
                        onChange={(event) =>
                          updateProfile("phone", event.target.value)
                        }
                        placeholder="Add a phone number"
                        type="tel"
                        value={profile.phone}
                      />
                    </div>
                  </div>
                  <div className="min-w-0 sm:col-span-2">
                    <label
                      className={fieldLabelClass}
                      htmlFor="candidate-location"
                    >
                      Location
                    </label>
                    <div className="relative">
                      <MapPin
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-500 dark:text-zinc-500"
                      />
                      <input
                        autoComplete="address-level2"
                        className={`${inputClass} pl-9`}
                        id="candidate-location"
                        onChange={(event) =>
                          updateProfile("location", event.target.value)
                        }
                        placeholder="City, country"
                        value={profile.location}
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
                      Unassigned
                    </span>
                  </div>
                  <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      aria-label="Institution"
                      className={inputClass}
                      onChange={(event) =>
                        setEducationDraft((draft) => ({
                          ...draft,
                          institution: event.target.value,
                        }))
                      }
                      placeholder="Institution"
                      value={educationDraft.institution}
                    />
                    <input
                      aria-label="Degree or field of study"
                      className={inputClass}
                      onChange={(event) =>
                        setEducationDraft((draft) => ({
                          ...draft,
                          degree: event.target.value,
                        }))
                      }
                      placeholder="Degree or field of study"
                      value={educationDraft.degree}
                    />
                    <input
                      aria-label="Graduation year"
                      className={inputClass}
                      onChange={(event) =>
                        setEducationDraft((draft) => ({
                          ...draft,
                          graduation: event.target.value,
                        }))
                      }
                      placeholder="Graduation year"
                      value={educationDraft.graduation}
                    />
                    <div className="flex min-w-0 gap-2">
                      <input
                        aria-label="Grade or GPA"
                        className={inputClass}
                        onChange={(event) =>
                          setEducationDraft((draft) => ({
                            ...draft,
                            result: event.target.value,
                          }))
                        }
                        placeholder="Grade or GPA (optional)"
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
                    <p className="mt-2 text-xs font-medium text-red-700 dark:text-red-300" role="alert">
                      {educationError}
                    </p>
                  )}
                  {education.length === 0 ? (
                    <p className={`mt-3 ${quietTextClass}`}>
                      No academic entries added.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {education.map((entry) => (
                        <li
                          className="flex min-w-0 items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#121417]"
                          key={entry.id}
                        >
                          <div className="min-w-0">
                            <p className="break-words text-sm font-semibold">
                              {entry.institution}
                            </p>
                            <p className={quietTextClass}>
                              {[entry.degree, entry.graduation, entry.result]
                                .filter(Boolean)
                                .join(" · ") || "Details not provided"}
                            </p>
                          </div>
                          <button
                            aria-label={`Remove ${entry.institution}`}
                            className="rounded-md p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-zinc-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                            onClick={() => removeEducation(entry.id)}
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
                  <div className="flex items-center gap-2">
                    <Link2
                      aria-hidden="true"
                      className="size-4 text-[#E85D04] dark:text-[#F97316]"
                    />
                    <h3 className="text-sm font-semibold">
                      Public Portfolio Links
                    </h3>
                  </div>
                  <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      aria-label="GitHub profile URL"
                      className={inputClass}
                      onChange={(event) =>
                        updateProfile("github", event.target.value)
                      }
                      placeholder="GitHub profile URL"
                      type="url"
                      value={profile.github}
                    />
                    <input
                      aria-label="LinkedIn profile URL"
                      className={inputClass}
                      onChange={(event) =>
                        updateProfile("linkedin", event.target.value)
                      }
                      placeholder="LinkedIn profile URL"
                      type="url"
                      value={profile.linkedin}
                    />
                    <input
                      aria-label="Portfolio or website URL"
                      className={`${inputClass} sm:col-span-2`}
                      onChange={(event) =>
                        updateProfile("portfolio", event.target.value)
                      }
                      placeholder="Portfolio or website URL"
                      type="url"
                      value={profile.portfolio}
                    />
                  </div>
                </div>

                <div>
                  <label
                    className={fieldLabelClass}
                    htmlFor="candidate-summary"
                  >
                    Technical Summary &amp; Specialization
                  </label>
                  <textarea
                    className={`${inputClass} min-h-28 resize-y leading-6`}
                    id="candidate-summary"
                    maxLength={1500}
                    onChange={(event) =>
                      updateProfile("summary", event.target.value)
                    }
                    placeholder="Describe your technical focus and experience."
                    value={profile.summary}
                  />
                </div>

                <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-white/10">
                  <button className={primaryButtonClass} type="submit">
                    <Save aria-hidden="true" className="size-4" />
                    Save profile details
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
                      Active CV &amp; Document Ingestion
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      Upload a document to create a local snapshot
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                    activeCv
                      ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                      : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                  }`}
                >
                  {activeCv ? "Added this session" : "No CV uploaded"}
                </span>
              </div>

              {activeCv ? (
                <div className="mb-4 flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.08] dark:bg-[#0B0C0E]">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200">
                      <FileText aria-hidden="true" className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="break-all text-sm font-semibold">
                        {activeCv.file.name}
                      </p>
                      <p className={quietTextClass}>
                        {formatFileSize(activeCv.file.size)} · Added{" "}
                        {activeCv.uploadedAt} · {activeCv.version}
                      </p>
                    </div>
                  </div>
                  <button
                    aria-label="Download current CV"
                    className={secondaryButtonClass}
                    onClick={downloadCv}
                    type="button"
                  >
                    <Download aria-hidden="true" className="size-4" />
                    Download
                  </button>
                </div>
              ) : (
                <div className="mb-4 rounded-lg border border-dashed border-slate-300 bg-[#F8FAFC] px-4 py-5 text-center dark:border-white/15 dark:bg-[#0B0C0E]">
                  <FileText
                    aria-hidden="true"
                    className="mx-auto size-6 text-slate-500 dark:text-zinc-400"
                  />
                  <p className="mt-2 text-sm font-semibold">No CV assigned</p>
                  <p className={quietTextClass}>
                    Your snapshot ledger will appear here after you add a file.
                  </p>
                </div>
              )}

              <input
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="sr-only"
                onChange={(event) => {
                  addCvSnapshot(event.currentTarget.files?.[0]);
                  event.currentTarget.value = "";
                }}
                ref={cvInputRef}
                type="file"
              />
              <button
                className={`group flex w-full min-w-0 flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] ${
                  isDraggingFile
                    ? "border-[#F97316] bg-orange-50 dark:bg-orange-950/30"
                    : "border-slate-300 bg-[#F8FAFC] hover:border-[#F97316] hover:bg-orange-50/60 dark:border-white/15 dark:bg-[#0B0C0E] dark:hover:bg-orange-950/20"
                }`}
                onClick={() => cvInputRef.current?.click()}
                onDragEnter={(event) => {
                  event.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={(event) => {
                  event.preventDefault();
                  setIsDraggingFile(false);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={handleCvDrop}
                type="button"
              >
                <span className="mb-3 flex size-11 items-center justify-center rounded-full bg-orange-100 text-[#E85D04] transition-transform group-hover:scale-105 dark:bg-orange-950 dark:text-[#F97316]">
                  <CloudUpload aria-hidden="true" className="size-5" />
                </span>
                <span className="text-sm font-semibold">
                  Drop a CV snapshot or{" "}
                  <span className="text-[#E85D04] underline underline-offset-2 dark:text-[#F97316]">
                    browse files
                  </span>
                </span>
                <span className={`mt-1 max-w-xl ${quietTextClass}`}>
                  PDF or DOCX, up to 10 MB. Files and parsing are not sent to a
                  service in this local preview.
                </span>
              </button>
              {cvMessage && (
                <p className="mt-3 text-sm text-slate-700 dark:text-zinc-300" role="status">
                  {cvMessage}
                </p>
              )}

              <div className="mt-5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className={eyebrowClass}>Immutable Snapshot Ledger</h3>
                  <span className="text-xs text-slate-600 dark:text-zinc-400">
                    {snapshots.length}{" "}
                    {snapshots.length === 1 ? "snapshot" : "snapshots"}
                  </span>
                </div>
                {snapshots.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 p-4 text-center dark:border-white/15">
                    <Archive
                      aria-hidden="true"
                      className="mx-auto size-5 text-slate-500 dark:text-zinc-400"
                    />
                    <p className={`mt-2 ${quietTextClass}`}>
                      No snapshots stored in this session.
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {snapshots.map((snapshot, index) => {
                      const isActive = index === snapshots.length - 1;
                      const isViewing =
                        snapshot.version === viewingSnapshotVersion;
                      return (
                        <li key={snapshot.version}>
                          <button
                            aria-pressed={isViewing}
                            className={`flex w-full min-w-0 items-start justify-between gap-3 rounded-lg border p-3 text-left transition-colors ${
                              isViewing
                                ? "border-[#F97316]/60 bg-orange-50 dark:bg-orange-950/25"
                                : "border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:hover:bg-[#17191C]"
                            }`}
                            onClick={() =>
                              setViewingSnapshotVersion(snapshot.version)
                            }
                            type="button"
                          >
                            <span className="flex min-w-0 items-start gap-2.5">
                              {isActive ? (
                                <CheckCircle2
                                  aria-hidden="true"
                                  className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-300"
                                />
                              ) : (
                                <Archive
                                  aria-hidden="true"
                                  className="mt-0.5 size-4 shrink-0 text-slate-500 dark:text-zinc-400"
                                />
                              )}
                              <span className="min-w-0">
                                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                                  {snapshot.version}
                                  {isActive && (
                                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                                      Active
                                    </span>
                                  )}
                                  {isViewing && (
                                    <span className="text-xs font-medium text-[#B94F0B] dark:text-orange-300">
                                      Viewing
                                    </span>
                                  )}
                                </span>
                                <span className="mt-0.5 block break-all text-xs text-slate-600 dark:text-zinc-400">
                                  {snapshot.file.name} · Added{" "}
                                  {snapshot.uploadedAt}
                                </span>
                              </span>
                            </span>
                            <span className="shrink-0 text-xs text-slate-600 dark:text-zinc-400">
                              {formatFileSize(snapshot.file.size)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {viewedSnapshot && (
                  <p className="mt-2 text-xs text-slate-600 dark:text-zinc-400" aria-live="polite">
                    Viewing {viewedSnapshot.version}. Submitted applications
                    are not modified by this session preview.
                  </p>
                )}
              </div>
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
                      Choose repositories for evidence ingestion
                    </p>
                  </div>
                </div>
                <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 dark:bg-[#1B1E22] dark:text-zinc-300">
                  Read-only scope
                </span>
              </div>

              <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">GitHub account</p>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      {isGithubConnected
                        ? "Connected in this local preview only"
                        : "No account connected"}
                    </p>
                  </div>
                  <button
                    className={secondaryButtonClass}
                    onClick={() => {
                      setIsGithubConnected((connected) => !connected);
                      setSyncMessage("");
                    }}
                    type="button"
                  >
                    <GithubIcon aria-hidden="true" className="size-4" />
                    {isGithubConnected
                      ? "Disconnect preview"
                      : "Connect GitHub"}
                  </button>
                </div>
                <p className="mt-2 text-xs text-slate-600 dark:text-zinc-400">
                  This control does not start OAuth or contact GitHub.
                </p>
              </div>

              <div className="mt-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className={eyebrowClass}>Repository selection</h3>
                  <span className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                    {selectedRepositoryCount} selected · {repositories.length}{" "}
                    added
                  </span>
                </div>
                <div className="relative">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-500 dark:text-zinc-500"
                  />
                  <input
                    aria-label="Search added repositories"
                    className={`${inputClass} pl-9`}
                    onChange={(event) =>
                      setRepositorySearch(event.target.value)
                    }
                    placeholder="Search added repositories..."
                    type="search"
                    value={repositorySearch}
                  />
                </div>

                {repositories.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-center dark:border-white/15">
                    <GithubIcon
                      aria-hidden="true"
                      className="mx-auto size-6 text-slate-500 dark:text-zinc-400"
                    />
                    <p className="mt-2 text-sm font-semibold">
                      No repositories added
                    </p>
                    <p className={`mt-1 ${quietTextClass}`}>
                      Add a public repository URL below. No sample repositories
                      are preloaded.
                    </p>
                  </div>
                ) : visibleRepositories.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 p-4 text-center text-sm text-slate-600 dark:border-white/10 dark:text-zinc-400">
                    No added repositories match this search.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {visibleRepositories.map((repository) => {
                      const selectionWasSaved =
                        savedRepositoryIds.includes(repository.id) &&
                        repository.selected;
                      return (
                        <li
                          className="flex min-w-0 items-start gap-3 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#0B0C0E]"
                          key={repository.id}
                        >
                          <input
                            checked={repository.selected}
                            className="mt-1 size-4 shrink-0 accent-[#E85D04] dark:accent-[#F97316]"
                            id={`repo-${repository.id}`}
                            onChange={() => toggleRepository(repository.id)}
                            type="checkbox"
                          />
                          <div className="min-w-0 flex-1">
                            <label
                              className="block cursor-pointer break-all text-sm font-semibold"
                              htmlFor={`repo-${repository.id}`}
                            >
                              {repository.name}
                            </label>
                            <a
                              className="mt-0.5 inline-flex max-w-full items-center gap-1 break-all text-xs text-[#B94F0B] hover:underline dark:text-orange-300"
                              href={repository.url}
                              rel="noreferrer"
                              target="_blank"
                            >
                              {repository.url}
                              <ExternalLink
                                aria-hidden="true"
                                className="size-3 shrink-0"
                              />
                            </a>
                            <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                              {selectionWasSaved
                                ? "Selection saved locally"
                                : repository.selected
                                  ? "Selected · not saved"
                                  : "Added · not selected"}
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
                    onChange={(event) => setRepositoryUrl(event.target.value)}
                    placeholder="https://github.com/owner/repository"
                    type="url"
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
                  <p className="text-xs font-medium text-red-700 dark:text-red-300" role="alert">
                    {repositoryError}
                  </p>
                )}
                {repositoryMessage && (
                  <p className="text-xs text-slate-700 dark:text-zinc-300" role="status">
                    {repositoryMessage}
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-col gap-2 border-t border-slate-200 pt-4 dark:border-white/10">
                <button
                  className={secondaryButtonClass}
                  onClick={saveRepositorySelection}
                  type="button"
                >
                  <CheckCircle2 aria-hidden="true" className="size-4" />
                  Save selection ({selectedRepositoryCount})
                </button>
                <button
                  className={primaryButtonClass}
                  onClick={syncRepositories}
                  type="button"
                >
                  <BookOpen aria-hidden="true" className="size-4" />
                  Sync selected repositories
                </button>
                {syncMessage && (
                  <p className="text-xs leading-5 text-slate-700 dark:text-zinc-300" role="status">
                    {syncMessage}
                  </p>
                )}
                {repositories.length > 0 && (
                  <p className="text-xs text-slate-600 dark:text-zinc-400">
                    {savedRepositoryIds.length} saved in this session. Sync
                    preview does not fetch, analyze, or verify repository data.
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
                      Normalized Skills &amp; Proofline Anchors
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      Evidence-linked skill summary
                    </p>
                  </div>
                </div>
                <span className="text-xs text-slate-600 dark:text-zinc-400">
                  Not yet extracted
                </span>
              </div>

              <div className="rounded-lg border border-dashed border-slate-300 bg-[#F8FAFC] px-4 py-6 text-center dark:border-white/15 dark:bg-[#0B0C0E]">
                <ShieldCheck
                  aria-hidden="true"
                  className="mx-auto size-6 text-slate-500 dark:text-zinc-400"
                />
                <p className="mt-2 text-sm font-semibold">
                  No verified skills to show
                </p>
                <p className={`mx-auto mt-1 max-w-md ${quietTextClass}`}>
                  Skills and provenance will appear after evidence is processed.
                  This local preview does not parse CVs or repository contents.
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-white/10">
                <span className="text-xs text-slate-600 dark:text-zinc-400">
                  No claims or evidence have been added.
                </span>
                <button
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#B94F0B] hover:underline dark:text-orange-300"
                  onClick={scrollToProofline}
                  type="button"
                >
                  View Proofline
                  <ArrowRight aria-hidden="true" className="size-4" />
                </button>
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
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className={eyebrowClass}>Profile preview</p>
                <h2
                  className="mt-1 text-xl font-bold"
                  id="profile-preview-heading"
                >
                  {profile.name.trim() || "Name not added"}
                </h2>
                <p className="mt-1 text-sm text-[#B94F0B] dark:text-orange-300">
                  {profile.headline.trim() || "Professional headline not added"}
                </p>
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
              {profile.email && <p className="break-all">{profile.email}</p>}
              {profile.location && <p>{profile.location}</p>}
              {profile.summary ? (
                <p className="whitespace-pre-wrap leading-6 text-slate-700 dark:text-zinc-300">
                  {profile.summary}
                </p>
              ) : (
                <p className={quietTextClass}>No technical summary added.</p>
              )}
              {education.length > 0 && (
                <div>
                  <h3 className="font-semibold">Academic background</h3>
                  <ul className="mt-2 space-y-2">
                    {education.map((entry) => (
                      <li key={entry.id}>
                        {entry.degree && <span>{entry.degree} · </span>}
                        {entry.institution}
                        {entry.graduation && ` · ${entry.graduation}`}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
