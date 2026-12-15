"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownToLine,
  Building2,
  CheckCircle2,
  CircleHelp,
  Clock3,
  ExternalLink,
  FileText,
  Globe,
  Lock,
  MessageSquareWarning,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import {
  useAdminCompanyVerificationDetail,
  useAdminCompanyVerifications,
  useRejectCompany,
  useRequestCompanyInfo,
  useVerifyCompany,
} from "@/hooks";
import type { CompanyVerificationStatus } from "@/types";

type StatusTab = CompanyVerificationStatus | "ALL";

function formatDate(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function statusBadgeClasses(status: CompanyVerificationStatus): string {
  if (status === "VERIFIED") {
    return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";
  }
  if (status === "REJECTED") {
    return "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300";
  }
  return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300";
}

function safeHref(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function CompanyVerificationPage() {
  const [statusTab, setStatusTab] = useState<StatusTab>("PENDING");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [verifyNotes, setVerifyNotes] = useState("");
  const [reasonInput, setReasonInput] = useState("");

  const listQuery = useAdminCompanyVerifications({
    status: statusTab,
    searchTerm: searchTerm.trim() || undefined,
    page,
    limit: 15,
    sortOrder: "desc",
  });

  const pendingCountQuery = useAdminCompanyVerifications({
    status: "PENDING",
    limit: 1,
  });
  const verifiedCountQuery = useAdminCompanyVerifications({
    status: "VERIFIED",
    limit: 1,
  });
  const rejectedCountQuery = useAdminCompanyVerifications({
    status: "REJECTED",
    limit: 1,
  });
  const allCountQuery = useAdminCompanyVerifications({
    status: "ALL",
    limit: 1,
  });

  const companies = useMemo(
    () => listQuery.data?.data ?? [],
    [listQuery.data?.data],
  );
  const meta = listQuery.data?.meta;
  const totalPages = meta?.totalPages ?? 1;

  const activeCompanyId = useMemo(() => {
    if (selectedId && companies.some((item) => item.id === selectedId)) {
      return selectedId;
    }
    return companies[0]?.id ?? null;
  }, [companies, selectedId]);

  const detailQuery = useAdminCompanyVerificationDetail(activeCompanyId);
  const selectedCompany = detailQuery.data?.data ?? null;

  const verifyMutation = useVerifyCompany();
  const rejectMutation = useRejectCompany();
  const requestInfoMutation = useRequestCompanyInfo();

  const isMutating =
    verifyMutation.isPending ||
    rejectMutation.isPending ||
    requestInfoMutation.isPending;

  const trimmedReason = reasonInput.trim();
  const hasValidReason = trimmedReason.length >= 5;

  const handleSelectCompany = (id: string) => {
    setSelectedId(id);
    setVerifyNotes("");
    setReasonInput("");
  };

  const handleVerify = () => {
    if (!activeCompanyId) return;
    verifyMutation.mutate(
      {
        companyId: activeCompanyId,
        payload: verifyNotes.trim() ? { notes: verifyNotes.trim() } : undefined,
      },
      {
        onSuccess: () => {
          setVerifyNotes("");
        },
      },
    );
  };

  const handleRequestInfo = () => {
    if (!activeCompanyId || !hasValidReason) return;
    requestInfoMutation.mutate(
      {
        companyId: activeCompanyId,
        payload: { reason: trimmedReason },
      },
      {
        onSuccess: () => {
          setReasonInput("");
        },
      },
    );
  };

  const handleReject = () => {
    if (!activeCompanyId || !hasValidReason) return;
    rejectMutation.mutate(
      {
        companyId: activeCompanyId,
        payload: { rejectionReason: trimmedReason },
      },
      {
        onSuccess: () => {
          setReasonInput("");
        },
      },
    );
  };

  const exportAuditLog = () => {
    const rows = [
      ["Company", "Website", "Status", "Tier", "Recruiters", "Jobs", "Updated"],
      ...companies.map((c) => [
        c.name,
        c.website || "",
        c.verificationStatus,
        c.subscriptionTier,
        String(c._count.recruiters),
        String(c._count.jobs),
        c.updatedAt || c.createdAt,
      ]),
    ];
    const csv = rows
      .map((row) =>
        row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `talentgraph-company-verifications-${statusTab.toLowerCase()}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const metrics = [
    {
      title: "Pending review",
      value: String(pendingCountQuery.data?.meta?.total ?? 0),
      detail: "Awaiting governance triage",
      icon: Clock3,
    },
    {
      title: "Verified companies",
      value: String(verifiedCountQuery.data?.meta?.total ?? 0),
      detail: "Approved to publish jobs",
      icon: CheckCircle2,
    },
    {
      title: "Rejected dossiers",
      value: String(rejectedCountQuery.data?.meta?.total ?? 0),
      detail: "Blocked or info-flagged",
      icon: ShieldAlert,
    },
    {
      title: "Total organizations",
      value: String(allCountQuery.data?.meta?.total ?? 0),
      detail: "All verification statuses",
      icon: Building2,
    },
  ];

  const affiliationEntries = useMemo(() => {
    const proof = selectedCompany?.recruiterAffiliationProof;
    if (!proof || typeof proof !== "object") return [];
    return Object.entries(proof).filter(
      ([, val]) => val !== null && val !== undefined && String(val).trim() !== "",
    );
  }, [selectedCompany?.recruiterAffiliationProof]);

  return (
    <div className="min-w-0 w-full space-y-6 overflow-x-clip font-sans text-[#090D16] dark:text-[#D4D4D8]">
      <div className="mx-auto w-full max-w-[1440px] min-w-0 space-y-6">
        <header className="flex min-w-0 flex-col gap-4 border-b border-slate-200 pb-5 dark:border-white/[0.08] lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-xs font-medium tracking-wider text-slate-500 dark:text-[#71717A]">
              ADMIN /{" "}
              <span className="font-semibold text-[#D4621A]">
                VERIFICATION QUEUE
              </span>
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
              Company Verification Queue
            </h1>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {searchOpen && (
              <label className="relative flex h-9 items-center rounded-lg border border-slate-200 bg-white px-2.5 dark:border-white/[0.08] dark:bg-[#161619]">
                <Search
                  aria-hidden="true"
                  className="mr-2 size-4 text-slate-500 dark:text-[#71717A]"
                />
                <input
                  aria-label="Search verification queue"
                  autoFocus
                  className="w-44 bg-transparent text-xs text-[#090D16] outline-none placeholder:text-slate-500 dark:text-white dark:placeholder:text-[#71717A]"
                  onChange={(event) => {
                    setSearchTerm(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search company or website..."
                  value={searchTerm}
                />
                {searchTerm && (
                  <button
                    aria-label="Clear search"
                    className="ml-1 text-slate-500 hover:text-[#090D16] dark:text-zinc-400 dark:hover:text-white"
                    onClick={() => {
                      setSearchTerm("");
                      setPage(1);
                    }}
                    type="button"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                )}
              </label>
            )}
            <button
              aria-label={searchOpen ? "Close search" : "Search verification queue"}
              className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
              onClick={() => setSearchOpen((prev) => !prev)}
              title="Search verification queue"
              type="button"
            >
              <Search aria-hidden="true" className="size-4" />
            </button>
            <button
              aria-label="Export verification CSV"
              className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
              onClick={exportAuditLog}
              title="Export verification CSV"
              type="button"
            >
              <ArrowDownToLine aria-hidden="true" className="size-4" />
            </button>
          </div>
        </header>

        <section
          aria-label="Verification queue metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {metrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <article
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]"
                key={metric.title}
              >
                <div className="flex items-start justify-between">
                  <span className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                    {metric.title}
                  </span>
                  <div className="flex size-7 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-[#D4621A] dark:border-white/[0.08] dark:bg-[#1F1F24]">
                    <Icon aria-hidden="true" className="size-3.5" />
                  </div>
                </div>
                <p className="my-2 font-mono text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
                  {metric.value}
                </p>
                <p className="border-t border-slate-200 pt-2 text-xs text-slate-600 dark:border-white/[0.08] dark:text-zinc-400">
                  {metric.detail}
                </p>
              </article>
            );
          })}
        </section>

        <section className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-3">
          <div className="min-w-0 space-y-4 xl:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3 px-1">
              <div className="flex flex-wrap items-center gap-1.5" role="tablist">
                {(
                  [
                    { id: "PENDING", label: "Pending" },
                    { id: "ALL", label: "All" },
                    { id: "VERIFIED", label: "Verified" },
                    { id: "REJECTED", label: "Rejected" },
                  ] as const
                ).map((tab) => (
                  <button
                    aria-selected={statusTab === tab.id}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      statusTab === tab.id
                        ? "bg-[#D4621A] font-semibold text-[#18181B]"
                        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300 dark:hover:bg-[#202024]"
                    }`}
                    key={tab.id}
                    onClick={() => {
                      setStatusTab(tab.id);
                      setPage(1);
                    }}
                    role="tab"
                    type="button"
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="font-mono text-xs tracking-wider text-slate-500 dark:text-[#71717A]">
                {meta?.total ?? companies.length} MATCHING DOSSIERS
              </span>
            </div>

            {listQuery.isLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]"
                    key={idx}
                  />
                ))}
              </div>
            ) : listQuery.isError ? (
              <div className="rounded-xl border border-rose-300 bg-rose-50 p-6 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                Could not load company verification dossiers.
              </div>
            ) : companies.length === 0 ? (
              <div className="flex min-h-56 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-white/[0.08] dark:bg-[#121417]">
                <p className="text-sm font-medium text-[#090D16] dark:text-white">
                  {searchTerm.trim()
                    ? `No dossiers match "${searchTerm.trim()}"`
                    : `No ${statusTab === "ALL" ? "" : statusTab.toLowerCase() + " "}company dossiers found`}
                </p>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-zinc-400">
                  Corporate legitimacy and recruiter affiliation submissions
                  will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {companies.map((company) => {
                  const selected = company.id === activeCompanyId;
                  const docsCount = company.verificationDocuments?.length ?? 0;
                  return (
                    <button
                      aria-pressed={selected}
                      className={`w-full rounded-xl border p-4 text-left transition-colors ${
                        selected
                          ? "border-[#F97316] bg-orange-50/50 dark:bg-[#1B1714]"
                          : "border-slate-200 bg-white hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#121417] dark:hover:border-white/20"
                      }`}
                      key={company.id}
                      onClick={() => handleSelectCompany(company.id)}
                      type="button"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
                              {company.name}
                            </h2>
                            <span
                              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${statusBadgeClasses(
                                company.verificationStatus,
                              )}`}
                            >
                              {company.verificationStatus}
                            </span>
                            <span className="rounded border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-mono text-[10px] text-slate-600 dark:border-white/[0.08] dark:bg-[#181B20] dark:text-zinc-300">
                              {company.subscriptionTier}
                            </span>
                          </div>
                          <p className="truncate text-xs text-slate-600 dark:text-zinc-400">
                            {company.website || "No website provided"} ·{" "}
                            {company.recruiters[0]?.user.email ??
                              "No primary recruiter email"}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3 font-mono text-xs text-slate-500 dark:text-zinc-400">
                          <span>{docsCount} doc(s)</span>
                          <span>{company._count.recruiters} recruiter(s)</span>
                          <span>{formatDate(company.updatedAt)}</span>
                        </div>
                      </div>
                      {company.rejectionReason && (
                        <p className="mt-2 rounded border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-xs text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
                          Last governance note: {company.rejectionReason}
                        </p>
                      )}
                    </button>
                  );
                })}

                {totalPages > 1 && (
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-white/[0.08] dark:bg-[#121417]">
                    <span className="font-mono text-slate-600 dark:text-zinc-400">
                      Page {page} of {totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        className="rounded-lg border border-slate-200 px-3 py-1 font-medium disabled:opacity-50 dark:border-white/[0.08]"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        type="button"
                      >
                        Previous
                      </button>
                      <button
                        className="rounded-lg border border-slate-200 px-3 py-1 font-medium disabled:opacity-50 dark:border-white/[0.08]"
                        disabled={page >= totalPages}
                        onClick={() =>
                          setPage((p) => Math.min(totalPages, p + 1))
                        }
                        type="button"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <aside className="min-w-0 xl:col-span-1">
            <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417]">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/[0.08]">
                <span className="font-mono text-xs font-semibold tracking-wider text-[#D4621A]">
                  DUAL AUDIT INSPECTOR
                </span>
                {selectedCompany && (
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${statusBadgeClasses(
                      selectedCompany.verificationStatus,
                    )}`}
                  >
                    {selectedCompany.verificationStatus}
                  </span>
                )}
              </div>

              {!activeCompanyId ? (
                <p className="py-8 text-center text-xs text-slate-600 dark:text-zinc-400">
                  No company selected — choose a dossier from the queue to
                  inspect documents and issue a verification decision.
                </p>
              ) : detailQuery.isLoading ? (
                <div className="space-y-3 py-4">
                  <div className="h-6 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-white/10" />
                  <div className="h-24 animate-pulse rounded bg-slate-100 dark:bg-white/5" />
                </div>
              ) : detailQuery.isError || !selectedCompany ? (
                <p className="text-xs text-rose-700 dark:text-rose-300">
                  Unable to load dossier details.
                </p>
              ) : (
                <div className="space-y-5 text-xs">
                  <div className="space-y-2">
                    <h3 className="text-base font-semibold text-[#090D16] dark:text-white">
                      {selectedCompany.name}
                    </h3>
                    {selectedCompany.description && (
                      <p className="leading-relaxed text-slate-600 dark:text-zinc-400">
                        {selectedCompany.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                      {safeHref(selectedCompany.website) ? (
                        <a
                          className="inline-flex items-center gap-1 font-medium text-[#D4621A] hover:underline"
                          href={safeHref(selectedCompany.website)!}
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          <Globe aria-hidden="true" className="size-3.5" />
                          {selectedCompany.website}
                          <ExternalLink aria-hidden="true" className="size-3" />
                        </a>
                      ) : (
                        <span className="text-slate-500">No website listed</span>
                      )}
                    </div>
                    <dl className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.06] dark:bg-[#16181D]">
                      <div>
                        <dt className="text-[11px] text-slate-500 dark:text-zinc-400">
                          Recruiters
                        </dt>
                        <dd className="font-mono font-semibold text-[#090D16] dark:text-white">
                          {selectedCompany._count.recruiters}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-slate-500 dark:text-zinc-400">
                          Posted jobs
                        </dt>
                        <dd className="font-mono font-semibold text-[#090D16] dark:text-white">
                          {selectedCompany._count.jobs}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="space-y-2">
                    <h4 className="flex items-center gap-1.5 font-semibold text-[#090D16] dark:text-white">
                      <FileText aria-hidden="true" className="size-3.5 text-[#D4621A]" />
                      Verification Documents (
                      {selectedCompany.verificationDocuments?.length ?? 0})
                    </h4>
                    {selectedCompany.verificationDocuments &&
                    selectedCompany.verificationDocuments.length > 0 ? (
                      <ul className="space-y-1.5">
                        {selectedCompany.verificationDocuments.map((doc) => (
                          <li
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 dark:border-white/[0.06] dark:bg-[#16181D]"
                            key={doc.id || doc.url}
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[#090D16] dark:text-white">
                                {doc.label || doc.fileName}
                              </p>
                              <p className="truncate font-mono text-[10px] text-slate-500 dark:text-zinc-400">
                                {doc.fileName} · {formatDate(doc.uploadedAt)}
                              </p>
                            </div>
                            <a
                              className="inline-flex shrink-0 items-center gap-1 font-medium text-[#D4621A] hover:underline"
                              href={doc.url}
                              rel="noopener noreferrer"
                              target="_blank"
                            >
                              Open
                              <ExternalLink aria-hidden="true" className="size-3" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="rounded-lg border border-dashed border-slate-200 p-3 text-slate-500 dark:border-white/[0.08] dark:text-zinc-400">
                        No corporate documents uploaded yet.
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h4 className="flex items-center gap-1.5 font-semibold text-[#090D16] dark:text-white">
                      <ShieldCheck aria-hidden="true" className="size-3.5 text-[#D4621A]" />
                      Recruiter Affiliation Proof
                    </h4>
                    {affiliationEntries.length > 0 ? (
                      <dl className="space-y-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.06] dark:bg-[#16181D]">
                        {affiliationEntries.map(([key, value]) => (
                          <div
                            className="flex flex-wrap justify-between gap-2"
                            key={key}
                          >
                            <dt className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                              {key}
                            </dt>
                            <dd className="break-all text-right font-medium text-[#090D16] dark:text-white">
                              {typeof value === "string"
                                ? value
                                : JSON.stringify(value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="rounded-lg border border-dashed border-slate-200 p-3 text-slate-500 dark:border-white/[0.08] dark:text-zinc-400">
                        No recruiter affiliation metadata provided yet.
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h4 className="flex items-center gap-1.5 font-semibold text-[#090D16] dark:text-white">
                      <Users aria-hidden="true" className="size-3.5 text-[#D4621A]" />
                      Company Recruiters ({selectedCompany.recruiters.length})
                    </h4>
                    <ul className="space-y-1.5">
                      {selectedCompany.recruiters.map((rec) => (
                        <li
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 dark:border-white/[0.06] dark:bg-[#16181D]"
                          key={rec.id}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[#090D16] dark:text-white">
                              {rec.user.name || rec.name}
                            </p>
                            <p className="truncate font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                              {rec.user.email}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-slate-600 dark:text-zinc-400">
                            {rec.user.emailVerified ? "Email verified" : "Unverified"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-white/[0.08]">
                    <div>
                      <label
                        className="mb-1 block font-medium text-[#090D16] dark:text-white"
                        htmlFor="verify-notes"
                      >
                        Approval Notes (optional)
                      </label>
                      <input
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#090D16] outline-none focus:border-[#F97316] dark:border-white/[0.08] dark:bg-[#161619] dark:text-white"
                        id="verify-notes"
                        onChange={(e) => setVerifyNotes(e.target.value)}
                        placeholder="Optional verification audit note..."
                        value={verifyNotes}
                      />
                    </div>
                    <button
                      className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={
                        isMutating ||
                        selectedCompany.verificationStatus === "VERIFIED"
                      }
                      onClick={handleVerify}
                      type="button"
                    >
                      <CheckCircle2 aria-hidden="true" className="size-4" />
                      {selectedCompany.verificationStatus === "VERIFIED"
                        ? "Already Verified"
                        : verifyMutation.isPending
                          ? "Verifying..."
                          : "Approve & Verify Company"}
                    </button>

                    <div>
                      <label
                        className="mb-1 flex items-center justify-between font-medium text-[#090D16] dark:text-white"
                        htmlFor="company-governance-reason"
                      >
                        <span>Request-Info or Rejection Reason</span>
                        <span className="font-mono text-[10px] text-slate-500">
                          Min 5 chars
                        </span>
                      </label>
                      <textarea
                        className="min-h-20 w-full resize-y rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-[#090D16] outline-none focus:border-[#F97316] dark:border-white/[0.08] dark:bg-[#161619] dark:text-white"
                        id="company-governance-reason"
                        onChange={(e) => setReasonInput(e.target.value)}
                        placeholder="Specify missing documents or rejection reason (at least 5 characters)..."
                        value={reasonInput}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                        disabled={isMutating || !hasValidReason}
                        onClick={handleRequestInfo}
                        type="button"
                      >
                        <MessageSquareWarning
                          aria-hidden="true"
                          className="size-3.5"
                        />
                        {requestInfoMutation.isPending
                          ? "Sending..."
                          : "Request Info"}
                      </button>
                      <button
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-semibold text-rose-800 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                        disabled={isMutating || !hasValidReason}
                        onClick={handleReject}
                        type="button"
                      >
                        <XCircle aria-hidden="true" className="size-3.5" />
                        {rejectMutation.isPending ? "Rejecting..." : "Reject"}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </aside>
        </section>

        <footer className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-center text-xs text-slate-600 dark:border-white/[0.08] dark:text-[#71717A] sm:text-left">
          <div className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-emerald-500 dark:bg-[#4ADE80]" />
            <span className="min-w-0 break-words">
              TalentGraph governance shell • Corporate verification state synced
              with backend API
            </span>
          </div>
          <a
            className="flex flex-wrap items-center justify-center gap-1.5 transition-colors hover:text-[#090D16] dark:hover:text-[#A1A1AA]"
            href="mailto:governance@talentgraph.com"
          >
            <Lock aria-hidden="true" className="size-3.5" />
            Need help? Contact platform security
            <CircleHelp aria-hidden="true" className="size-3.5" />
          </a>
        </footer>
      </div>
    </div>
  );
}
