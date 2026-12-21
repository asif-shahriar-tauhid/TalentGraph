"use client";

import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSearch,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserRoundSearch,
  Users,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  useGetAllUsers,
  useGetUserById,
  useRestoreUserByAdmin,
  useSoftDeleteUserByAdmin,
  useUpdateAssessmentBan,
  useUpdateUserStatus,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import { UserAvatar } from "@/components/common/UserAvatar";
import type { User, UserRole } from "@/types/auth.types";

type DirectoryTab = "all" | "candidates" | "recruiters";
type AccountState = "all" | User["status"];

function isRecruiter(role: UserRole) {
  return role === "RECRUITER" || role === "SUB_RECRUITER";
}

function getRoleLabel(role: UserRole) {
  switch (role) {
    case "CANDIDATE":
      return "Candidate";
    case "SUB_RECRUITER":
      return "Sub-recruiter";
    case "RECRUITER":
      return "Recruiter";
    case "SYSTEM_ADMIN":
      return "System admin";
    case "ADMIN":
      return "Admin";
  }
}

function getAuthProviderLabel(provider?: User["authProvider"]) {
  switch (provider) {
    case "GOOGLE":
      return "Google OAuth";
    case "GITHUB":
      return "GitHub OAuth";
    case "CREDENTIAL":
      return "Email & Password";
    default:
      return provider ?? "Unknown";
  }
}

function formatDate(value?: string | null) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Not recorded"
    : new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}

function accountStateLabel(status: User["status"]) {
  switch (status) {
    case "ACTIVE":
      return "Active";
    case "BLOCKED":
      return "Blocked";
    case "DELETED":
      return "Deleted";
  }
}

function accountStateClass(status: User["status"]) {
  switch (status) {
    case "ACTIVE":
      return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]";
    case "BLOCKED":
      return "border-rose-300 bg-rose-50 text-rose-800 dark:border-[#482026] dark:bg-[#2E181D] dark:text-[#F87171]";
    case "DELETED":
      return "border-slate-300 bg-slate-100 text-slate-800 dark:border-[#3A3A40] dark:bg-[#2A2A2E] dark:text-[#B3B3B3]";
  }
}

export default function UserDirectoryPage() {
  const [activeTab, setActiveTab] = useState<DirectoryTab>("all");
  const [accountState, setAccountState] = useState<AccountState>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [banReason, setBanReason] = useState("");
  const [pendingConfirm, setPendingConfirm] = useState<
    | null
    | { type: "BLOCK" }
    | { type: "DELETE" }
    | { type: "ROLE"; role: "CANDIDATE" | "RECRUITER" | "SUB_RECRUITER" }
  >(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const { user } = useAuth();

  const {
    data: usersRes,
    isLoading: isDirectoryLoading,
    isError: isDirectoryError,
    refetch: refetchDirectory,
  } = useGetAllUsers(
    { includeDeleted: "true", limit: 100 },
    Boolean(user),
  );

  const directoryUsers = useMemo(() => usersRes?.data ?? [], [usersRes?.data]);

  const { data: inspectedUserRes } = useGetUserById(
    user && selectedUserId ? selectedUserId : null,
  );

  const selectedUser = useMemo(() => {
    if (!selectedUserId) return null;
    if (inspectedUserRes?.data && inspectedUserRes.data.id === selectedUserId) {
      return inspectedUserRes.data;
    }
    return directoryUsers.find((u) => u.id === selectedUserId) ?? null;
  }, [selectedUserId, inspectedUserRes?.data, directoryUsers]);

  const { mutate: updateStatus, isPending: isStatusUpdating } =
    useUpdateUserStatus();
  const { mutate: updateBan, isPending: isBanUpdating } =
    useUpdateAssessmentBan();
  const { mutate: softDeleteUser, isPending: isSoftDeleting } =
    useSoftDeleteUserByAdmin();
  const { mutate: restoreUser, isPending: isRestoring } =
    useRestoreUserByAdmin();

  const filteredUsers = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return directoryUsers.filter((directoryUser) => {
      const matchesTab =
        activeTab === "all" ||
        (activeTab === "candidates" && directoryUser.role === "CANDIDATE") ||
        (activeTab === "recruiters" && isRecruiter(directoryUser.role));
      const matchesState =
        accountState === "all" || directoryUser.status === accountState;
      const matchesSearch =
        query.length === 0 ||
        `${directoryUser.id} ${directoryUser.name} ${directoryUser.email}`
          .toLowerCase()
          .includes(query);

      return matchesTab && matchesState && matchesSearch;
    });
  }, [directoryUsers, activeTab, accountState, searchTerm]);

  const totalAccounts = directoryUsers.length;
  const candidateCount = directoryUsers.filter(
    (directoryUser) => directoryUser.role === "CANDIDATE",
  ).length;
  const recruiterCount = directoryUsers.filter((directoryUser) =>
    isRecruiter(directoryUser.role),
  ).length;
  const verifiedGithubCount = directoryUsers.filter(
    (directoryUser) => directoryUser.authProvider === "GITHUB",
  ).length;
  const flaggedCount = directoryUsers.filter(
    (directoryUser) =>
      directoryUser.status === "BLOCKED" || directoryUser.isAssessmentBanned,
  ).length;

  const exportDirectory = () => {
    const rows = [
      ["User ID", "Name", "Email", "Role", "Auth provider", "Status", "Joined"],
      ...filteredUsers.map((directoryUser) => [
        directoryUser.id,
        directoryUser.name,
        directoryUser.email,
        getRoleLabel(directoryUser.role),
        getAuthProviderLabel(directoryUser.authProvider),
        accountStateLabel(directoryUser.status),
        directoryUser.createdAt ?? "",
      ]),
    ];
    const csv = rows
      .map((row) =>
        row.map((value) => `"${value.replaceAll('"', '""')}"`).join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "talentgraph-user-directory.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const resetFilters = () => {
    setActiveTab("all");
    setAccountState("all");
    setSearchTerm("");
  };

  const renderAffiliationCell = (directoryUser: User) => {
    if (isRecruiter(directoryUser.role)) {
      const company = directoryUser.recruiterProfile?.company;
      if (company) {
        return (
          <div>
            <span className="block text-zinc-700 dark:text-[#D4D4D8] font-medium">
              {company.name}
            </span>
            <span className="block font-mono text-xs text-[#71717A]">
              {company.verificationStatus} · {company.subscriptionTier}
            </span>
          </div>
        );
      }
      return <span className="text-[#71717A]">No company linked</span>;
    }

    if (directoryUser.role === "CANDIDATE") {
      const cp = directoryUser.candidateProfile;
      if (cp) {
        return (
          <div>
            <span className="block text-zinc-700 dark:text-[#D4D4D8] truncate max-w-[200px]">
              {cp.headline || "Candidate profile"}
            </span>
            <span className="block font-mono text-xs text-[#71717A]">
              Syncs: {cp.githubSyncCount}/3 · {cp.subscriptionTier}
            </span>
          </div>
        );
      }
      return <span className="text-[#71717A]">Candidate</span>;
    }

    return <span className="text-[#71717A]">Platform Governance</span>;
  };

  const canModifySelected =
    Boolean(selectedUser) &&
    selectedUser?.role !== "SYSTEM_ADMIN" &&
    selectedUser?.id !== user?.id;

  return (
    <div className="min-w-0 w-full space-y-6 overflow-x-clip text-[#090D16] dark:text-[#D4D4D8]">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 dark:border-white/[0.08] xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-[#71717A]">
              <span>Admin</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-[#D4621A]">
                User Directory
              </span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-[#090D16] dark:text-white sm:text-2xl">
              User Directory &amp; Account Governance
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            aria-label="Refresh user directory"
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={() => refetchDirectory()}
            title="Refresh directory"
            type="button"
          >
            <RefreshCw
              aria-hidden="true"
              className={`size-4 ${isDirectoryLoading ? "animate-spin" : ""}`}
            />
          </button>
          <button
            aria-label="Focus user search"
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={() => searchInputRef.current?.focus()}
            title="Quick search"
            type="button"
          >
            <Search aria-hidden="true" className="size-4" />
          </button>
          <button
            aria-label="Download user directory CSV"
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={exportDirectory}
            title="Download directory"
            type="button"
          >
            <Download aria-hidden="true" className="size-4" />
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1600px] min-w-0 flex-1 flex-col gap-6">
        {isDirectoryError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-[#482026] dark:bg-[#2E181D] dark:text-[#F87171]"
          >
            <span className="flex items-center gap-2 font-medium">
              <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
              Failed to load user directory. Verify admin authentication or retry.
            </span>
            <button
              className="rounded-md border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100 dark:border-[#482026] dark:bg-[#1B1215] dark:text-[#F87171]"
              onClick={() => refetchDirectory()}
              type="button"
            >
              Retry
            </button>
          </div>
        )}
          <section
            aria-label="Account metrics"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            {[
              {
                label: "Total Accounts",
                value: totalAccounts,
                detail: `${candidateCount} candidates · ${recruiterCount} recruiters`,
                icon: Users,
                iconClass: "text-zinc-600 dark:text-[#A1A1AA]",
              },
              {
                label: "GitHub OAuth Verified",
                value: verifiedGithubCount,
                detail: "Accounts connected with GitHub",
                icon: CheckCircle2,
                iconClass: "text-emerald-700 dark:text-[#4ADE80]",
              },
              {
                label: "Enterprise Recruiters",
                value: recruiterCount,
                detail: "Recruiter & Sub-recruiter accounts",
                icon: Building2,
                iconClass: "text-zinc-600 dark:text-[#A1A1AA]",
              },
              {
                label: "Flagged / Restricted",
                value: flaggedCount,
                detail: "Blocked or assessment-banned accounts",
                icon: ShieldAlert,
                iconClass: "text-amber-800 dark:text-[#E5933A]",
              },
            ].map(({ label, value, detail, icon: Icon, iconClass }) => (
              <article
                className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121417] p-4"
                key={label}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-zinc-600 dark:text-[#A1A1AA]">{label}</p>
                    <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                      {value}
                    </p>
                  </div>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24]">
                    <Icon aria-hidden="true" className={`size-4 ${iconClass}`} />
                  </span>
                </div>
                <p className="mt-3 border-t border-zinc-200 dark:border-[#222227] pt-3 text-xs text-[#71717A]">
                  {detail}
                </p>
              </article>
            ))}
          </section>

          <section aria-label="User directory" className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121417] p-3 xl:flex-row xl:items-center xl:justify-between">
              <div
                aria-label="Filter by account type"
                className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-lg border border-zinc-200 dark:border-[#222227] bg-zinc-50 dark:bg-[#101013] p-1"
                role="tablist"
              >
                {[
                  { id: "all", label: "All Accounts", count: totalAccounts },
                  {
                    id: "candidates",
                    label: "Candidates",
                    count: candidateCount,
                  },
                  {
                    id: "recruiters",
                    label: "Recruiters",
                    count: recruiterCount,
                  },
                ].map((tab) => (
                  <button
                    aria-selected={activeTab === tab.id}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      activeTab === tab.id
                        ? "bg-zinc-100 dark:bg-[#25252A] text-zinc-950 dark:text-white"
                        : "text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white"
                    }`}
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as DirectoryTab)}
                    role="tab"
                    type="button"
                  >
                    {tab.label}
                    <span className="ml-1 font-mono text-xs text-[#71717A]">
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                <label className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
                  <Search
                    aria-hidden="true"
                    className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#71717A]"
                  />
                  <input
                    aria-label="Search users"
                    className="h-9 w-full rounded-lg border border-slate-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#161619] py-2 pl-8 pr-3 text-xs text-zinc-950 dark:text-white outline-none placeholder:text-[#71717A] focus:border-[#D4621A] focus:ring-1 focus:ring-[#D4621A]"
                    onChange={(event) => setSearchTerm(event.target.value)}
                    placeholder="Search name, email or ID"
                    ref={searchInputRef}
                    type="search"
                    value={searchTerm}
                  />
                </label>
                <label className="relative sm:w-36">
                  <span className="sr-only">Filter by account state</span>
                  <select
                    className="h-9 w-full appearance-none rounded-lg border border-slate-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#161619] px-2.5 pr-8 text-xs text-zinc-700 dark:text-[#D4D4D8] outline-none focus:border-[#D4621A]"
                    onChange={(event) =>
                      setAccountState(event.target.value as AccountState)
                    }
                    value={accountState}
                  >
                    <option value="all">All States</option>
                    <option value="ACTIVE">Active</option>
                    <option value="BLOCKED">Blocked</option>
                    <option value="DELETED">Deleted</option>
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#71717A]"
                  />
                </label>
                <button
                  className="h-9 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#161619] px-3 text-xs text-zinc-600 dark:text-[#A1A1AA] transition-colors hover:bg-zinc-100 dark:hover:bg-[#202024] hover:text-zinc-950 dark:hover:text-white"
                  onClick={resetFilters}
                  type="button"
                >
                  Reset
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121417]">
              <div className="w-full overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead className="bg-white dark:bg-[#121215] text-xs uppercase tracking-wider text-[#71717A]">
                    <tr className="border-b border-zinc-200 dark:border-[#222227]">
                      <th className="px-4 py-3 font-semibold">User Identity</th>
                      <th className="px-4 py-3 font-semibold">Role &amp; Auth</th>
                      <th className="px-4 py-3 font-semibold">
                        Affiliation / Profile
                      </th>
                      <th className="px-4 py-3 font-semibold">
                        Governance Status
                      </th>
                      <th className="px-4 py-3 text-right font-semibold">
                        Last Active
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#222227]">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td className="px-4 py-14 text-center" colSpan={5}>
                          <div className="mx-auto flex max-w-md flex-col items-center">
                            {directoryUsers.length === 0 ? (
                              <>
                                <span className="mb-3 flex size-11 items-center justify-center rounded-full border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24] text-zinc-600 dark:text-[#A1A1AA]">
                                  <UserRoundSearch
                                    aria-hidden="true"
                                    className="size-5"
                                  />
                                </span>
                                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                                  {isDirectoryLoading
                                    ? "Loading user directory..."
                                    : "No registered users found"}
                                </h2>
                                <p className="mt-1 text-xs leading-5 text-[#71717A]">
                                  Newly onboarded candidates and recruiters will
                                  appear here.
                                </p>
                              </>
                            ) : (
                              <>
                                <span className="mb-3 flex size-11 items-center justify-center rounded-full border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24] text-zinc-600 dark:text-[#A1A1AA]">
                                  <FileSearch
                                    aria-hidden="true"
                                    className="size-5"
                                  />
                                </span>
                                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                                  No accounts match these filters
                                </h2>
                                <p className="mt-1 text-xs text-[#71717A]">
                                  Try a different search or reset your filters.
                                </p>
                                <button
                                  className="mt-3 text-xs font-medium text-[#D4621A] hover:text-[#E47735]"
                                  onClick={resetFilters}
                                  type="button"
                                >
                                  Clear filters
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((directoryUser) => (
                        <tr
                          aria-selected={selectedUser?.id === directoryUser.id}
                          className={`cursor-pointer transition-colors hover:bg-slate-100 dark:hover:bg-[#1A1A1E] ${
                            selectedUser?.id === directoryUser.id
                              ? "border-l-2 border-l-[#D4621A] bg-orange-50/50 dark:bg-[#1B1B1F]"
                              : ""
                          }`}
                          key={directoryUser.id}
                          onClick={() => {
                            setSelectedUserId(directoryUser.id);
                            setPendingConfirm(null);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setSelectedUserId(directoryUser.id);
                              setPendingConfirm(null);
                            }
                          }}
                          tabIndex={0}
                        >
                          <td className="px-4 py-3.5">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <UserAvatar
                                name={directoryUser.name}
                                imageUrl={directoryUser.imageUrl}
                                size="sm"
                                className="size-8"
                              />
                              <span className="min-w-0">
                                <span className="block truncate font-medium text-zinc-950 dark:text-white">
                                  {directoryUser.name}
                                </span>
                                <span className="block truncate font-mono text-xs text-[#71717A]">
                                  {directoryUser.email}
                                </span>
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="block text-zinc-700 dark:text-[#D4D4D8]">
                              {getRoleLabel(directoryUser.role)}
                            </span>
                            <span className="mt-1 block font-mono text-xs text-[#71717A]">
                              {getAuthProviderLabel(directoryUser.authProvider)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-[#71717A]">
                            {renderAffiliationCell(directoryUser)}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex rounded border px-2 py-0.5 text-xs ${accountStateClass(
                                  directoryUser.status,
                                )}`}
                              >
                                {accountStateLabel(directoryUser.status)}
                              </span>
                              {directoryUser.isAssessmentBanned && (
                                <span className="inline-flex rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-xs text-rose-800 dark:border-[#482026] dark:bg-[#2E181D] dark:text-[#F87171]">
                                  Assessment Banned
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs text-[#71717A]">
                            {formatDate(
                              directoryUser.updatedAt || directoryUser.createdAt,
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-col gap-2 border-t border-zinc-200 dark:border-[#222227] px-4 py-3 text-xs text-[#71717A] sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {filteredUsers.length === 0
                    ? "Showing 0 of 0 accounts"
                    : `Showing ${filteredUsers.length} of ${totalAccounts} accounts`}
                </span>
                <span className="font-mono">
                  {usersRes?.meta
                    ? `Page ${usersRes.meta.page} of ${Math.max(1, usersRes.meta.totalPages)}`
                    : "Directory records"}
                </span>
              </div>
            </div>
          </section>

          <section
            aria-labelledby="inspector-heading"
            className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121417] p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 dark:border-[#222227] pb-3">
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-[#D4621A]" />
                <h2
                  className="font-mono text-xs font-semibold uppercase tracking-wider text-[#D4621A]"
                  id="inspector-heading"
                >
                  User Inspector
                </h2>
              </div>
              {selectedUser && (
                <button
                  aria-label="Clear selected user"
                  className="rounded p-1 text-[#71717A] hover:bg-zinc-100 dark:hover:bg-[#202024] hover:text-zinc-950 dark:hover:text-white"
                  onClick={() => setSelectedUserId(null)}
                  type="button"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              )}
            </div>

            {!selectedUser ? (
              <div className="flex min-h-40 flex-col items-center justify-center px-4 text-center">
                <span className="mb-3 flex size-10 items-center justify-center rounded-full border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24] text-[#71717A]">
                  <Search aria-hidden="true" className="size-4" />
                </span>
                <p className="max-w-lg text-sm text-zinc-600 dark:text-[#A1A1AA]">
                  Select a user row from the directory to inspect account
                  governance and security status
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 pt-4 xl:grid-cols-3">
                <div className="space-y-4 xl:col-span-1">
                  <div className="flex min-w-0 items-center gap-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-zinc-100 dark:bg-[#17171B] p-3">
                    <UserAvatar
                      name={selectedUser.name}
                      imageUrl={selectedUser.imageUrl}
                      size="xl"
                      shape="rounded"
                      className="size-12"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-zinc-950 dark:text-white">
                        {selectedUser.name}
                      </p>
                      <p className="truncate font-mono text-xs text-[#71717A]">
                        {selectedUser.email}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-lg border border-zinc-200 dark:border-[#222227] bg-white dark:bg-[#121215] p-3">
                    <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                      Identity &amp; Authentication
                    </h3>
                    <dl className="space-y-2.5 text-xs">
                      <div className="flex justify-between gap-3">
                        <dt className="text-[#71717A]">User ID</dt>
                        <dd className="max-w-[65%] break-all text-right font-mono text-zinc-700 dark:text-[#D4D4D8]">
                          {selectedUser.id}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-[#71717A]">Role</dt>
                        <dd className="text-right text-zinc-700 dark:text-[#D4D4D8]">
                          {getRoleLabel(selectedUser.role)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-[#71717A]">Provider</dt>
                        <dd className="text-right text-zinc-700 dark:text-[#D4D4D8]">
                          {getAuthProviderLabel(selectedUser.authProvider)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-[#71717A]">Joined</dt>
                        <dd className="text-right text-zinc-700 dark:text-[#D4D4D8]">
                          {formatDate(selectedUser.createdAt)}
                        </dd>
                      </div>
                      {selectedUser.candidateProfile?._count && (
                        <>
                          <div className="flex justify-between gap-3">
                            <dt className="text-[#71717A]">Verified Skills</dt>
                            <dd className="text-right font-mono text-zinc-700 dark:text-[#D4D4D8]">
                              {selectedUser.candidateProfile._count.skills}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt className="text-[#71717A]">GitHub Repos</dt>
                            <dd className="text-right font-mono text-zinc-700 dark:text-[#D4D4D8]">
                              {selectedUser.candidateProfile._count.githubRepos}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt className="text-[#71717A]">Applications</dt>
                            <dd className="text-right font-mono text-zinc-700 dark:text-[#D4D4D8]">
                              {selectedUser.candidateProfile._count.applications}
                            </dd>
                          </div>
                        </>
                      )}
                      {selectedUser.recruiterProfile?.company && (
                        <div className="flex justify-between gap-3">
                          <dt className="text-[#71717A]">Company</dt>
                          <dd className="text-right text-zinc-700 dark:text-[#D4D4D8]">
                            {selectedUser.recruiterProfile.company.name} (
                            {
                              selectedUser.recruiterProfile.company
                                .verificationStatus
                            }
                            )
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>
                </div>

                <div className="space-y-4 xl:col-span-2">
                  <div className="rounded-lg border border-zinc-200 dark:border-[#222227] bg-white dark:bg-[#121215] p-3">
                    <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                      Governance &amp; Security Status
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                      <div className="rounded-lg border border-zinc-200 dark:border-[#222227] bg-zinc-100 dark:bg-[#17171B] p-3">
                        <p className="text-xs text-[#71717A]">
                          Account state
                        </p>
                        <span
                          className={`mt-2 inline-flex rounded border px-2 py-0.5 text-xs ${accountStateClass(
                            selectedUser.status,
                          )}`}
                        >
                          {accountStateLabel(selectedUser.status)}
                        </span>
                      </div>
                      <div className="rounded-lg border border-zinc-200 dark:border-[#222227] bg-zinc-100 dark:bg-[#17171B] p-3">
                        <p className="text-xs text-[#71717A]">
                          Email verification
                        </p>
                        <p className="mt-2 flex items-center gap-1.5 text-xs text-zinc-700 dark:text-[#D4D4D8]">
                          {selectedUser.emailVerified ? (
                            <CheckCircle2
                              aria-hidden="true"
                              className="size-3.5 text-emerald-700 dark:text-[#4ADE80]"
                            />
                          ) : (
                            <ShieldAlert
                              aria-hidden="true"
                              className="size-3.5 text-amber-800 dark:text-[#E5933A]"
                            />
                          )}
                          {selectedUser.emailVerified
                            ? "Verified"
                            : "Not verified"}
                        </p>
                      </div>
                      <div className="rounded-lg border border-zinc-200 dark:border-[#222227] bg-zinc-100 dark:bg-[#17171B] p-3">
                        <p className="text-xs text-[#71717A]">
                          Assessment Standing
                        </p>
                        <p className="mt-2 text-xs text-zinc-700 dark:text-[#D4D4D8]">
                          {selectedUser.isAssessmentBanned
                            ? "Permanently Banned"
                            : "Eligible"}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Governance Controls */}
                  {canModifySelected && (
                    <div className="rounded-lg border border-zinc-200 dark:border-[#222227] bg-white dark:bg-[#121215] p-3 space-y-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                        Administrative Governance Controls
                      </h3>

                      <div className="flex flex-wrap items-center gap-2">
                        {selectedUser.status !== "ACTIVE" &&
                          selectedUser.status !== "DELETED" && (
                            <button
                              type="button"
                              disabled={isStatusUpdating}
                              onClick={() =>
                                updateStatus({
                                  id: selectedUser.id,
                                  payload: { status: "ACTIVE" },
                                })
                              }
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80] dark:hover:bg-[#193528]"
                            >
                              <CheckCircle2 className="size-3.5" />
                              <span>Unblock Account</span>
                            </button>
                          )}

                        {selectedUser.status === "ACTIVE" && (
                          <button
                            type="button"
                            disabled={isStatusUpdating}
                            onClick={() => setPendingConfirm({ type: "BLOCK" })}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-50 dark:border-[#482026] dark:bg-[#2E181D] dark:text-[#F87171] dark:hover:bg-[#3B1E25]"
                          >
                            <ShieldAlert className="size-3.5" />
                            <span>Block Account</span>
                          </button>
                        )}

                        {selectedUser.status === "DELETED" ||
                        selectedUser.isDeleted ? (
                          <button
                            type="button"
                            disabled={isRestoring}
                            onClick={() => restoreUser(selectedUser.id)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80] dark:hover:bg-[#193528]"
                          >
                            <RotateCcw className="size-3.5" />
                            <span>Restore Deleted Account</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isSoftDeleting}
                            onClick={() => setPendingConfirm({ type: "DELETE" })}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-3 text-xs font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:border-[#3A3A40] dark:bg-[#202024] dark:text-[#A1A1AA] dark:hover:text-[#F87171]"
                          >
                            <Trash2 className="size-3.5" />
                            <span>Soft-Delete Account</span>
                          </button>
                        )}

                        <select
                          aria-label="Change user role"
                          disabled={isStatusUpdating}
                          value={
                            selectedUser.role === "CANDIDATE" ||
                            selectedUser.role === "RECRUITER" ||
                            selectedUser.role === "SUB_RECRUITER"
                              ? selectedUser.role
                              : "CANDIDATE"
                          }
                          onChange={(e) => {
                            const nextRole = e.target.value as
                              | "CANDIDATE"
                              | "RECRUITER"
                              | "SUB_RECRUITER";
                            if (nextRole !== selectedUser.role) {
                              setPendingConfirm({
                                type: "ROLE",
                                role: nextRole,
                              });
                            }
                          }}
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-[#090D16] outline-none focus:border-[#D4621A] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#D4D4D8]"
                        >
                          <option value="CANDIDATE">Role: Candidate</option>
                          <option value="RECRUITER">Role: Recruiter</option>
                          <option value="SUB_RECRUITER">
                            Role: Sub-Recruiter
                          </option>
                        </select>
                      </div>

                      {pendingConfirm && (
                        <div
                          role="alertdialog"
                          aria-label="Confirm governance action"
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-[#44301B] dark:bg-[#211910] dark:text-[#F4D6BF]"
                        >
                          <span>
                            {pendingConfirm.type === "BLOCK"
                              ? `Confirm blocking ${selectedUser.name}'s account?`
                              : pendingConfirm.type === "DELETE"
                                ? `Confirm soft-deleting ${selectedUser.name}'s account?`
                                : `Confirm changing ${selectedUser.name}'s role to ${getRoleLabel(pendingConfirm.role)}?`}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setPendingConfirm(null)}
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-[#090D16] hover:bg-slate-100 dark:border-white/[0.1] dark:bg-[#171A1F] dark:text-zinc-200"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (pendingConfirm.type === "BLOCK") {
                                  updateStatus({
                                    id: selectedUser.id,
                                    payload: { status: "BLOCKED" },
                                  });
                                } else if (pendingConfirm.type === "DELETE") {
                                  softDeleteUser(selectedUser.id);
                                } else {
                                  updateStatus({
                                    id: selectedUser.id,
                                    payload: { role: pendingConfirm.role },
                                  });
                                }
                                setPendingConfirm(null);
                              }}
                              className="rounded-md bg-[#D4621A] px-2.5 py-1 text-xs font-semibold text-[#18181B] hover:bg-[#B94F0B] dark:hover:bg-[#E47735]"
                            >
                              Confirm
                            </button>
                          </div>
                        </div>
                      )}

                      {selectedUser.role === "CANDIDATE" && (
                        <div className="border-t border-zinc-200 dark:border-[#222227] pt-3 space-y-2">
                          <label
                            htmlFor="ban-audit-reason"
                            className="block text-xs text-zinc-600 dark:text-[#A1A1AA]"
                          >
                            Candidate Assessment Integrity Override (Mandatory
                            Audit Reason)
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              id="ban-audit-reason"
                              type="text"
                              value={banReason}
                              onChange={(e) => setBanReason(e.target.value)}
                              placeholder="Enter audit reason (min 5 characters)..."
                              className="h-8 flex-1 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#161619] px-3 text-xs text-zinc-950 dark:text-white outline-none placeholder:text-[#71717A] focus:border-[#D4621A]"
                            />
                            <button
                              type="button"
                              disabled={
                                isBanUpdating || banReason.trim().length < 5
                              }
                              onClick={() => {
                                updateBan(
                                  {
                                    id: selectedUser.id,
                                    payload: {
                                      isAssessmentBanned:
                                        !selectedUser.isAssessmentBanned,
                                      reason: banReason.trim(),
                                    },
                                  },
                                  {
                                    onSuccess: () => setBanReason(""),
                                  },
                                );
                              }}
                              className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#D4621A] px-3 text-xs font-semibold text-[#18181B] hover:bg-[#B94F0B] dark:hover:bg-[#E47735] disabled:opacity-50"
                            >
                              <span>
                                {selectedUser.isAssessmentBanned
                                  ? "Lift Assessment Ban"
                                  : "Ban from Assessments"}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-start gap-2 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-zinc-100 dark:bg-[#17171B] p-3 text-xs leading-relaxed text-[#71717A]">
                    <ShieldCheck
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-zinc-600 dark:text-[#A1A1AA]"
                    />
                    <p>
                      <strong className="font-medium text-zinc-700 dark:text-[#D4D4D8]">
                        Privacy safeguards:
                      </strong>{" "}
                      Sensitive profile documents and authentication credentials
                      are never exposed in the directory inspector.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        <footer className="mt-auto flex flex-col gap-2 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-white/[0.08] dark:text-[#71717A] sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-slate-400 dark:bg-[#71717A]" />
            TalentGraph governance shell
          </span>
          <span className="flex items-center gap-1.5">
            <ShieldCheck aria-hidden="true" className="size-3.5" />
            Need help? Contact platform security
          </span>
        </footer>
    </div>
  );
}
