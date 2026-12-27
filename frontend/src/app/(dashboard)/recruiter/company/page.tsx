"use client";

import {
  AlertTriangle,
  ArrowDownToLine,
  Building2,
  Camera,
  Check,
  CircleHelp,
  Copy,
  ExternalLink,
  FileCheck2,
  Info,
  LoaderCircle,
  LockKeyhole,
  Mail,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Upload,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  useCreateCompany,
  useCreateSubRecruiter,
  useGetMySubRecruiters,
  useMyCompany,
  useRemoveSubRecruiter,
  useSubmitCompanyVerification,
  useUpdateMyCompany,
  useUploadCompanyLogo,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import { UserAvatar } from "@/components/common/UserAvatar";
import { normalizeHttpUrl } from "@/lib/url";
import type { CompanyVerificationStatus } from "@/types";

const panelClass =
  "min-w-0 rounded-xl border border-border bg-card p-4 dark:border-[#25252A] dark:bg-[#121417] sm:p-5";
const fieldClass =
  "min-h-10 w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-[13px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
const buttonSecondaryClass =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

function formatVerificationStatus(status?: CompanyVerificationStatus): string {
  switch (status) {
    case "VERIFIED":
      return "Verified";
    case "PENDING":
      return "Pending Review";
    case "NEEDS_MORE_INFO":
      return "Needs More Information";
    case "REJECTED":
      return "Rejected";
    default:
      return "Unverified Draft";
  }
}

export default function RecruiterCompanyPage() {
  const { user } = useAuth();
  const isPrimaryRecruiter = user?.role === "RECRUITER";
  const {
    data: companyRes,
    isLoading: isCompanyLoading,
    isError: isCompanyError,
  } = useMyCompany(Boolean(user));
  const company = companyRes?.data;
  const hasCompany = Boolean(company);

  const { data: subRecruitersRes } = useGetMySubRecruiters(Boolean(hasCompany));
  const { mutate: createCompany, isPending: isCreatingCompany } =
    useCreateCompany();
  const { mutate: updateCompany, isPending: isUpdatingCompany } =
    useUpdateMyCompany();
  const { mutate: uploadLogo, isPending: isUploadingLogo } =
    useUploadCompanyLogo();
  const { mutate: submitVerification, isPending: isSubmittingVerification } =
    useSubmitCompanyVerification();
  const { mutate: createSubRecruiter, isPending: isCreatingSubRecruiter } =
    useCreateSubRecruiter();
  const { mutate: removeSubRecruiter, isPending: isRemovingSubRecruiter } =
    useRemoveSubRecruiter();

  const [entityOverrides, setEntityOverrides] = useState<{
    name?: string;
    website?: string;
    description?: string;
  } | null>(null);
  const [search, setSearch] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [provisionedCreds, setProvisionedCreds] = useState<{
    name: string;
    email: string;
    temporaryPassword: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [securityInfoOpen, setSecurityInfoOpen] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Compliance verification form state
  const [stagedDocs, setStagedDocs] = useState<
    Array<{ label: string; file: File }>
  >([]);
  const [docLabel, setDocLabel] = useState("Trade License");
  const [officialEmail, setOfficialEmail] = useState("");
  const [registrationRef, setRegistrationRef] = useState("");
  const [affiliationRole, setAffiliationRole] = useState("");
  const [verificationNotes, setVerificationNotes] = useState("");

  const entity = useMemo(
    () => ({
      name: entityOverrides?.name ?? company?.name ?? "",
      website: entityOverrides?.website ?? company?.website ?? "",
      description: entityOverrides?.description ?? company?.description ?? "",
    }),
    [entityOverrides, company],
  );

  const isDirty = entityOverrides !== null;
  const query = search.trim().toLowerCase();

  const subRecruiters = useMemo(
    () => subRecruitersRes?.data ?? [],
    [subRecruitersRes?.data],
  );
  const visibleMembers = useMemo(() => {
    if (!query) return subRecruiters;
    return subRecruiters.filter((m) =>
      `${m.name} ${m.email} ${m.status}`.toLowerCase().includes(query),
    );
  }, [subRecruiters, query]);

  const canSubmitVerification =
    isPrimaryRecruiter &&
    hasCompany &&
    company?.verificationStatus !== "VERIFIED" &&
    company?.verificationStatus !== "PENDING";

  const handleSaveCompany = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isPrimaryRecruiter) return;
    if (!entity.name.trim() || entity.name.trim().length < 2) return;

    const website = normalizeHttpUrl(entity.website);

    if (!hasCompany) {
      createCompany(
        {
          name: entity.name.trim(),
          website,
          description: entity.description.trim(),
        },
        {
          onSuccess: () => setEntityOverrides(null),
        },
      );
      return;
    }

    updateCompany(
      {
        name: entity.name.trim(),
        website,
        description: entity.description.trim(),
      },
      {
        onSuccess: () => setEntityOverrides(null),
      },
    );
  };

  const handleVerificationSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmitVerification) return;

    submitVerification(
      {
        files: stagedDocs.map((d) => d.file),
        documentLabels: stagedDocs.map((d) => d.label),
        officialEmail: officialEmail.trim() || undefined,
        registrationReference: registrationRef.trim() || undefined,
        affiliationRole: affiliationRole.trim() || undefined,
        notes: verificationNotes.trim() || undefined,
      },
      {
        onSuccess: () => {
          setStagedDocs([]);
          setVerificationNotes("");
        },
      },
    );
  };

  const closeInviteModal = () => {
    setInviteOpen(false);
    setProvisionedCreds(null);
    setCopiedCreds(false);
  };

  const handleCopyCredentials = async () => {
    if (!provisionedCreds || typeof navigator === "undefined" || !navigator.clipboard) return;
    const loginUrl = `${window.location.origin}/login`;
    const text = [
      `TalentGraph Sub-Recruiter Access`,
      `Name: ${provisionedCreds.name}`,
      `Email: ${provisionedCreds.email}`,
      `Temporary Password: ${provisionedCreds.temporaryPassword}`,
      `Sign in at: ${loginUrl} (expand "Sub-Recruiter & Admin sign-in")`,
    ].join("\n");
    await navigator.clipboard.writeText(text);
    setCopiedCreds(true);
    window.setTimeout(() => setCopiedCreds(false), 2000);
  };

  const handleInviteRecruiter = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formEl = event.currentTarget;
    const formData = new FormData(formEl);
    const name = String(formData.get("name") ?? "").trim();
    const email = String(formData.get("email") ?? "").trim();
    const temporaryPassword = String(
      formData.get("temporaryPassword") ?? "",
    ).trim();
    if (!name || !email || temporaryPassword.length < 8) return;

    createSubRecruiter(
      { name, email, temporaryPassword },
      {
        onSuccess: () => {
          setProvisionedCreds({ name, email, temporaryPassword });
          setCopiedCreds(false);
          formEl.reset();
        },
      },
    );
  };

  const downloadProfile = () => {
    const payload = company ?? entity;
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "company-profile.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip">
      <header className="border-b border-slate-200 pb-4 dark:border-white/[0.08]">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              <span>RECRUITER</span>
              <span aria-hidden="true">/</span>
              <span>Company Profile</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
              Company Profile &amp; Accreditation
            </h1>
          </div>

          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center xl:justify-end">
            <label className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
              <Search
                aria-hidden="true"
                className="absolute left-2.5 top-1/2 size-[18px] -translate-y-1/2 text-slate-500 dark:text-zinc-400"
              />
              <span className="sr-only">Filter team members</span>
              <input
                className="min-h-9 w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-[13px] text-[#090D16] placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4621A] dark:border-white/[0.12] dark:bg-[#161619] dark:text-white dark:placeholder:text-zinc-400"
                onChange={(e) => setSearch(e.currentTarget.value)}
                placeholder="Filter team members..."
                type="search"
                value={search}
              />
            </label>
            <button
              className={buttonSecondaryClass}
              onClick={downloadProfile}
              type="button"
            >
              <ArrowDownToLine aria-hidden="true" className="size-4" />
              Export JSON
            </button>
            <button
              aria-expanded={securityInfoOpen}
              aria-label="Accreditation security information"
              className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#171A1F] dark:text-zinc-400 dark:hover:bg-[#1F242D] dark:hover:text-white"
              onClick={() => setSecurityInfoOpen((open) => !open)}
              type="button"
            >
              <ShieldCheck aria-hidden="true" className="size-[18px]" />
            </button>
          </div>
        </div>
        {securityInfoOpen && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#171A1F] dark:text-zinc-400">
            <LockKeyhole aria-hidden="true" className="size-4 shrink-0" />
            Company legitimacy and recruiter affiliation are reviewed together by
            System Admins before active job publishing is unlocked.
          </div>
        )}
      </header>

      {company?.rejectionReason && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-bold">
              Admin Feedback ({formatVerificationStatus(company.verificationStatus)})
            </p>
            <p className="mt-1">{company.rejectionReason}</p>
          </div>
        </div>
      )}

      {!isCompanyLoading && !hasCompany && isCompanyError && (
        <div className="rounded-xl border border-orange-300 bg-orange-50 p-4 text-sm text-orange-950 dark:border-orange-500/30 dark:bg-orange-950/30 dark:text-orange-200">
          No company profile is linked yet.{" "}
          {isPrimaryRecruiter
            ? "Create your company profile below to unlock team management and verification."
            : "Ask your primary recruiter to configure the company profile."}
        </div>
      )}

      <section
        aria-label="Company accreditation overview"
        className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          title="Accreditation Status"
          value={formatVerificationStatus(company?.verificationStatus)}
          detail={
            company?.verificationStatus === "VERIFIED"
              ? "Active job publishing enabled"
              : "Verification required to publish"
          }
          Icon={ShieldCheck}
          tone={company?.verificationStatus === "VERIFIED" ? "neutral" : "warning"}
        />
        <MetricCard
          title="Job Postings"
          value={String(company?._count?.jobs ?? 0)}
          detail={`Tier: ${company?.subscriptionTier ?? "FREE"}`}
          Icon={Building2}
          tone="neutral"
        />
        <MetricCard
          title="Team Members"
          value={`${company?._count?.recruiters ?? subRecruiters.length + (hasCompany ? 1 : 0)}`}
          detail={`${subRecruiters.length} sub-recruiters`}
          Icon={Users}
          tone="neutral"
        />
        <MetricCard
          title="Verification Docs"
          value={String(company?.verificationDocuments?.length ?? 0)}
          detail="Stored in compliance dossier"
          Icon={FileCheck2}
          tone="neutral"
        />
      </section>

      <section className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-8">
          <section
            className={`${panelClass} space-y-5`}
            data-tour="recruiter-company-entity"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
              <div className="flex items-center gap-2">
                <Building2 className="size-5 text-[#F97316]" />
                <h2 className="text-base font-bold text-foreground">
                  {hasCompany
                    ? "Entity Dossier & Official Information"
                    : "Create Company Profile"}
                </h2>
              </div>
              {hasCompany && isPrimaryRecruiter && (
                <div>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.currentTarget.files?.[0];
                      if (file) uploadLogo(file);
                      e.currentTarget.value = "";
                    }}
                  />
                  <button
                    type="button"
                    disabled={isUploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    className={buttonSecondaryClass}
                  >
                    <Camera className="size-4" />
                    {isUploadingLogo ? "Uploading logo..." : "Upload Logo"}
                  </button>
                </div>
              )}
            </div>

            <form className="space-y-4" onSubmit={handleSaveCompany}>
              <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                    htmlFor="company-name"
                  >
                    Official Legal Name *
                  </label>
                  <input
                    id="company-name"
                    required
                    minLength={2}
                    maxLength={120}
                    disabled={!isPrimaryRecruiter}
                    className={fieldClass}
                    value={entity.name}
                    onChange={(e) => {
                      const value = e.currentTarget.value;
                      setEntityOverrides((prev) => ({
                        ...(prev ?? {}),
                        name: value,
                      }));
                    }}
                    placeholder="e.g. Acme Engineering Ltd."
                  />
                </div>
                <div>
                  <label
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                    htmlFor="company-website"
                  >
                    Official Website (http/https)
                  </label>
                  <input
                    id="company-website"
                    inputMode="url"
                    type="text"
                    disabled={!isPrimaryRecruiter}
                    className={fieldClass}
                    value={entity.website}
                    onChange={(e) => {
                      const value = e.currentTarget.value;
                      setEntityOverrides((prev) => ({
                        ...(prev ?? {}),
                        website: value,
                      }));
                    }}
                    placeholder="https://company.com"
                  />
                </div>
              </div>

              <div>
                <label
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  htmlFor="company-description"
                >
                  Business Description &amp; Engineering Focus
                </label>
                <textarea
                  id="company-description"
                  rows={4}
                  maxLength={2000}
                  disabled={!isPrimaryRecruiter}
                  className={`${fieldClass} min-h-24 resize-y leading-relaxed`}
                  value={entity.description}
                  onChange={(e) => {
                    const value = e.currentTarget.value;
                    setEntityOverrides((prev) => ({
                      ...(prev ?? {}),
                      description: value,
                    }));
                  }}
                  placeholder="Describe your organization and engineering work."
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <span className="text-xs text-muted-foreground">
                  {!isPrimaryRecruiter
                    ? "Only primary recruiters can edit company details."
                    : isDirty
                      ? "Unsaved changes"
                      : hasCompany
                        ? "Synced with backend"
                        : "Required before posting jobs"}
                </span>
                {isPrimaryRecruiter && (
                  <button
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-5 py-2 text-[13px] font-semibold text-[#18181B] transition-colors hover:bg-[#EA580C] disabled:opacity-50"
                    disabled={
                      isCreatingCompany ||
                      isUpdatingCompany ||
                      !entity.name.trim()
                    }
                    type="submit"
                  >
                    {isCreatingCompany || isUpdatingCompany ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <Save className="size-4" />
                    )}
                    {hasCompany ? "Save Changes" : "Create Company"}
                  </button>
                )}
              </div>
            </form>
          </section>

          <section
            className={`${panelClass} space-y-4`}
            data-tour="recruiter-company-team"
          >
            <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Users className="size-5 shrink-0 text-[#F97316]" />
                  <h2 className="text-base font-bold tracking-tight text-foreground">
                    Sub-Recruiters &amp; Team Access
                  </h2>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {isPrimaryRecruiter
                    ? "Sub-recruiters share your company workspace for job posting and applicant review."
                    : "View-only team directory. Only primary recruiters can provision or remove sub-recruiters."}
                </p>
              </div>
              {isPrimaryRecruiter && hasCompany && (
                <button
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[#F97316] px-3 text-xs font-semibold text-[#F97316] transition-colors hover:bg-[#F97316] hover:text-[#18181B]"
                  onClick={() => setInviteOpen(true)}
                  type="button"
                >
                  <Plus aria-hidden="true" className="size-4" />
                  Provision Sub-Recruiter
                </button>
              )}
            </div>

            {visibleMembers.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center">
                <UserRound
                  aria-hidden="true"
                  className="mx-auto size-5 text-muted-foreground"
                />
                <p className="mt-2 text-sm font-medium text-foreground">
                  No sub-recruiters provisioned yet
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {hasCompany
                    ? "Provision sub-recruiters to collaborate on hiring."
                    : "Create your company profile first to add sub-recruiters."}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleMembers.map((member) => (
                  <article
                    key={member.id}
                    className="flex flex-col gap-3 rounded-lg border border-border bg-secondary/30 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar
                        name={member.name}
                        imageUrl={member.imageUrl}
                        size="md"
                        className="size-9"
                      />
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-foreground">
                          {member.name}
                        </p>
                        <p className="break-all font-mono text-xs text-muted-foreground">
                          {member.email} · {member.role}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {member.needPasswordChange && (
                        <span className="inline-flex items-center rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                          Password Change Pending
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-xs text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-emerald-300">
                        {member.status}
                      </span>
                      {isPrimaryRecruiter && (
                        <button
                          type="button"
                          disabled={isRemovingSubRecruiter}
                          onClick={() => removeSubRecruiter(member.id)}
                          className="rounded border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground hover:border-destructive/40 hover:text-destructive disabled:opacity-50"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="min-w-0 space-y-6 xl:col-span-4">
          <section
            className={`${panelClass} flex flex-col gap-5`}
            data-tour="recruiter-company-verification"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border pb-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-5 text-[#F97316]" />
                <h2 className="text-base font-bold text-foreground">
                  Compliance Verification
                </h2>
              </div>
              <span className="rounded border border-amber-300/60 bg-amber-50 px-2 py-0.5 font-mono text-xs font-medium text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200">
                {formatVerificationStatus(company?.verificationStatus)}
              </span>
            </div>

            {company?.verificationDocuments &&
              company.verificationDocuments.length > 0 && (
                <div className="space-y-2">
                  <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                    Submitted Documents
                  </p>
                  <ul className="space-y-2">
                    {company.verificationDocuments.map((doc) => (
                      <li
                        key={doc.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/60 p-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{doc.label}</p>
                          <p className="truncate font-mono text-muted-foreground">
                            {doc.fileName}
                          </p>
                        </div>
                        <a
                          href={doc.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#F97316] hover:underline"
                        >
                          View
                          <ExternalLink className="size-3" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

            {canSubmitVerification ? (
              <form className="space-y-3" onSubmit={handleVerificationSubmit}>
                <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                  Submit / Add Verification Evidence
                </p>

                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      aria-label="Document label"
                      className={fieldClass}
                      value={docLabel}
                      onChange={(e) => setDocLabel(e.currentTarget.value)}
                      placeholder="Label (e.g. Trade License)"
                    />
                    <label className={`${buttonSecondaryClass} shrink-0 cursor-pointer`}>
                      <Upload className="size-3.5" />
                      Add File
                      <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.currentTarget.files?.[0];
                          if (file && stagedDocs.length < 5) {
                            setStagedDocs((prev) => [
                              ...prev,
                              { label: docLabel.trim() || file.name, file },
                            ]);
                          }
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                  </div>
                  {stagedDocs.length > 0 && (
                    <ul className="space-y-1.5">
                      {stagedDocs.map((item, idx) => (
                        <li
                          key={`${item.file.name}-${idx}`}
                          className="flex items-center justify-between gap-2 rounded border border-border bg-secondary/40 px-2.5 py-1.5 text-xs"
                        >
                          <span className="truncate">
                            <strong>{item.label}:</strong> {item.file.name}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setStagedDocs((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            className="text-red-500 hover:underline"
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <input
                  type="email"
                  className={fieldClass}
                  value={officialEmail}
                  onChange={(e) => setOfficialEmail(e.currentTarget.value)}
                  placeholder="Official company email (optional)"
                />
                <input
                  type="text"
                  className={fieldClass}
                  value={registrationRef}
                  onChange={(e) => setRegistrationRef(e.currentTarget.value)}
                  placeholder="Registration / Trade License ref (optional)"
                />
                <input
                  type="text"
                  className={fieldClass}
                  value={affiliationRole}
                  onChange={(e) => setAffiliationRole(e.currentTarget.value)}
                  placeholder="Your affiliation role (e.g. CTO, HR Lead)"
                />
                <textarea
                  rows={2}
                  className={`${fieldClass} resize-y`}
                  value={verificationNotes}
                  onChange={(e) => setVerificationNotes(e.currentTarget.value)}
                  placeholder="Notes for admin reviewer..."
                />

                <button
                  type="submit"
                  disabled={
                    isSubmittingVerification ||
                    (stagedDocs.length === 0 &&
                      !(company?.verificationDocuments?.length ?? 0))
                  }
                  className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B] hover:bg-[#EA580C] disabled:opacity-50"
                >
                  {isSubmittingVerification ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : (
                    <Check className="size-4" />
                  )}
                  Submit for Admin Verification
                </button>
              </form>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-border bg-secondary/40 p-3 text-xs text-muted-foreground">
                <Info className="mt-0.5 size-4 shrink-0" />
                <span>
                  {company?.verificationStatus === "VERIFIED"
                    ? "Your company is verified and cleared to publish active job openings."
                    : company?.verificationStatus === "PENDING"
                      ? "Your verification dossier is currently under administrator review."
                      : !hasCompany
                        ? "Create your company profile before submitting verification documents."
                        : "Only primary recruiters can submit verification documents."}
                </span>
              </div>
            )}
          </section>
        </div>
      </section>

      <footer className="flex flex-col items-start justify-between gap-2 border-t border-border py-4 text-xs text-muted-foreground sm:flex-row sm:items-center">
        <span>
          Company accreditation and recruiter affiliation are reviewed by System
          Admins.
        </span>
        <span className="inline-flex items-center gap-1">
          <CircleHelp aria-hidden="true" className="size-3.5" />
          Verification unlocks active job publishing.
        </span>
      </footer>

      {inviteOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeInviteModal();
          }}
        >
          <section
            aria-labelledby="invite-recruiter-title"
            aria-modal="true"
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-white/[0.1] dark:bg-[#121417]"
            role="dialog"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2
                  className="text-base font-semibold text-foreground"
                  id="invite-recruiter-title"
                >
                  {provisionedCreds
                    ? "Sub-Recruiter Provisioned"
                    : "Provision Sub-Recruiter"}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {provisionedCreds
                    ? "Share these one-time credentials with the new sub-recruiter."
                    : "Creates an active Sub-Recruiter account linked to your company."}
                </p>
              </div>
              <button
                aria-label="Close invite form"
                className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary"
                onClick={closeInviteModal}
                type="button"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
            {provisionedCreds ? (
              <div className="space-y-4">
                <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                  <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 font-mono">
                    <span className="text-amber-800 dark:text-amber-300">Name:</span>
                    <span className="break-words font-semibold">{provisionedCreds.name}</span>
                    <span className="text-amber-800 dark:text-amber-300">Email:</span>
                    <span className="break-all font-semibold">{provisionedCreds.email}</span>
                    <span className="text-amber-800 dark:text-amber-300">Password:</span>
                    <span className="break-all font-semibold">{provisionedCreds.temporaryPassword}</span>
                  </div>
                  <p className="border-t border-amber-300/70 pt-2 text-[11px] leading-relaxed dark:border-amber-500/20">
                    Sign in at <span className="font-mono font-semibold">/login</span> → expand{" "}
                    <span className="font-semibold">&ldquo;Sub-Recruiter &amp; Admin sign-in&rdquo;</span>.
                    They will be prompted to change this password in Settings.
                  </p>
                </div>
                <div className="flex justify-end gap-2 border-t border-border pt-4">
                  <button
                    className={buttonSecondaryClass}
                    onClick={handleCopyCredentials}
                    type="button"
                  >
                    {copiedCreds ? (
                      <Check aria-hidden="true" className="size-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy aria-hidden="true" className="size-4" />
                    )}
                    {copiedCreds ? "Copied" : "Copy Credentials"}
                  </button>
                  <button
                    className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-4 text-xs font-semibold text-[#18181B] hover:bg-[#EA580C]"
                    onClick={closeInviteModal}
                    type="button"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
            <form className="space-y-4" onSubmit={handleInviteRecruiter}>
              <div>
                <label
                  htmlFor="invite-name"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  Full Name
                </label>
                <input
                  id="invite-name"
                  name="name"
                  required
                  className={fieldClass}
                  placeholder="Jane Doe"
                />
              </div>
              <div>
                <label
                  htmlFor="invite-email"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  Email Address
                </label>
                <input
                  id="invite-email"
                  name="email"
                  type="email"
                  required
                  className={fieldClass}
                  placeholder="jane@company.com"
                />
              </div>
              <div>
                <label
                  htmlFor="invite-temp-password"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  Temporary Password (min 8 characters)
                </label>
                <input
                  id="invite-temp-password"
                  name="temporaryPassword"
                  type="password"
                  minLength={8}
                  required
                  className={fieldClass}
                  placeholder="Strong temporary password"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <button
                  className={buttonSecondaryClass}
                  onClick={closeInviteModal}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-3.5 text-xs font-semibold text-[#18181B] hover:bg-[#EA580C] disabled:opacity-50"
                  disabled={isCreatingSubRecruiter}
                  type="submit"
                >
                  <Mail aria-hidden="true" className="size-4" />
                  {isCreatingSubRecruiter
                    ? "Provisioning..."
                    : "Create Sub-Recruiter"}
                </button>
              </div>
            </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function MetricCard({
  title,
  value,
  detail,
  Icon,
  tone,
}: {
  title: string;
  value: string;
  detail: string;
  Icon: LucideIcon;
  tone: "warning" | "neutral";
}) {
  const iconClasses =
    tone === "warning"
      ? "border-amber-300/60 bg-amber-50 text-amber-700 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-300"
      : "border-border bg-secondary text-muted-foreground";

  return (
    <article className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-4 dark:border-[#25252A] dark:bg-[#121417]">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-xs font-medium text-muted-foreground">{title}</h2>
        <span
          className={`flex size-8 shrink-0 items-center justify-center rounded-md border ${iconClasses}`}
        >
          <Icon aria-hidden="true" className="size-4" />
        </span>
      </div>
      <p className="break-words text-xl font-bold leading-tight tracking-tight text-foreground sm:text-2xl">
        {value}
      </p>
      <div className="mt-3 border-t border-border pt-2 dark:border-[#222226]">
        <span className="text-xs text-muted-foreground">{detail}</span>
      </div>
    </article>
  );
}
