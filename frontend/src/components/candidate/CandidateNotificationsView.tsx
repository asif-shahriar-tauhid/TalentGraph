"use client";

import {
  ArrowRight,
  BarChart3,
  BellRing,
  CalendarDays,
  Check,
  CheckCheck,
  ExternalLink,
  FileText,
  GitBranch,
  Link2,
  LockKeyhole,
  Mail,
  Search,
  Shield,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  useCandidateApplications,
  useCandidateProfile,
  useDeleteNotification,
  useEmailPreferences,
  useGithubSyncStatus,
  useMarkAllNotificationsAsRead,
  useMarkNotificationAsRead,
  useNotifications,
  useUnreadNotificationCount,
  useUpdateEmailPreferences,
} from "@/hooks";
import type { NotificationItem } from "@/types";

type FeedFilter = "all" | "unread";

const cardClassName =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#141414] sm:p-5";

const filterButtonClassName =
  "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500";

const fieldClassName =
  "h-9 min-w-0 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-100";

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function IntegrityRow({
  icon: Icon,
  title,
  description,
  iconClassName,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  iconClassName: string;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <Icon
        aria-hidden="true"
        className={`mt-0.5 size-4 shrink-0 ${iconClassName}`}
      />
      <div className="min-w-0">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          {title}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {description}
        </p>
      </div>
    </div>
  );
}

function CategoryPreview({
  icon: Icon,
  label,
  className,
}: {
  icon: LucideIcon;
  label: string;
  className: string;
}) {
  return (
    <span
      className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${className}`}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {label}
    </span>
  );
}

export function CandidateNotificationsView() {
  const router = useRouter();
  const [feedFilter, setFeedFilter] = useState<FeedFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const notificationsQuery = useNotifications({
    page,
    limit: 20,
    isRead: feedFilter === "unread" ? "false" : undefined,
    category: categoryFilter === "all" ? undefined : categoryFilter,
  });
  const unreadQuery = useUnreadNotificationCount();
  const markReadMutation = useMarkNotificationAsRead();
  const markAllMutation = useMarkAllNotificationsAsRead();
  const deleteMutation = useDeleteNotification();

  const profileQuery = useCandidateProfile();
  const syncStatusQuery = useGithubSyncStatus();
  const applicationsQuery = useCandidateApplications({ limit: 50 });
  const emailPrefsQuery = useEmailPreferences();
  const updateEmailPrefsMutation = useUpdateEmailPreferences();
  const jobDigestEnabled = Boolean(
    emailPrefsQuery.data?.data?.jobRecommendationEmailsEnabled,
  );
  const lastJobDigestSentAt =
    emailPrefsQuery.data?.data?.lastJobDigestSentAt ?? null;

  const notifications = useMemo(
    () => notificationsQuery.data?.data ?? [],
    [notificationsQuery.data?.data],
  );
  const meta = notificationsQuery.data?.meta;
  const totalPages = meta?.totalPages ?? 1;
  const totalCount = meta?.total ?? notifications.length;
  const unreadCount = unreadQuery.data?.data?.unreadCount ?? 0;

  const availableCategories = useMemo(() => {
    const base = new Set<string>([
      "APPLICATION",
      "ASSESSMENT",
      "GITHUB",
      "SKILLGRAPH",
      "SYSTEM",
    ]);
    for (const item of notifications) {
      if (item.category) base.add(item.category);
    }
    return Array.from(base);
  }, [notifications]);

  const filteredNotifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notifications;
    return notifications.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q),
    );
  }, [notifications, searchQuery]);

  const { todayItems, earlierItems } = useMemo(() => {
    const now = new Date();
    const today: NotificationItem[] = [];
    const earlier: NotificationItem[] = [];
    for (const item of filteredNotifications) {
      const created = new Date(item.createdAt);
      if (!Number.isNaN(created.getTime()) && isSameCalendarDay(created, now)) {
        today.push(item);
      } else {
        earlier.push(item);
      }
    }
    return { todayItems: today, earlierItems: earlier };
  }, [filteredNotifications]);

  const handleOpenNotification = (item: NotificationItem) => {
    if (!item.isRead) {
      markReadMutation.mutate(item.id);
    }
    const target = item.targetUrl?.trim();
    if (!target) return;
    if (target.startsWith("/") && !target.startsWith("//")) {
      router.push(target);
    } else if (/^https?:\/\//i.test(target)) {
      window.open(target, "_blank", "noopener,noreferrer");
    }
  };

  const subscriptionTier =
    profileQuery.data?.data?.subscriptionTier ?? "FREE";
  const quotaUsed = syncStatusQuery.data?.data?.quotaDetails?.used ?? 0;
  const quotaTotal = syncStatusQuery.data?.data?.quotaDetails?.total ?? 3;
  const quotaPct =
    quotaTotal > 0 ? Math.min(100, Math.round((quotaUsed / quotaTotal) * 100)) : 0;

  const applications = applicationsQuery.data?.data ?? [];
  const activePipelineCount = applications.filter(
    (app) => app.status !== "REJECTED",
  ).length;
  const interviewCount = applications.filter(
    (app) => app.status === "INTERVIEW" || app.status === "SHORTLISTED",
  ).length;

  const renderNotificationCard = (item: NotificationItem) => {
    const hasLink = Boolean(item.targetUrl?.trim());
    return (
      <article
        className={`flex items-start justify-between gap-3 rounded-xl border p-4 transition-colors ${
          item.isRead
            ? "border-slate-200 bg-white dark:border-white/10 dark:bg-[#141414]"
            : "border-orange-300/70 bg-orange-50/50 dark:border-orange-500/30 dark:bg-[#1B1612]"
        }`}
        key={item.id}
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {!item.isRead && (
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold uppercase text-orange-900 dark:bg-orange-500/20 dark:text-orange-300">
                Unread
              </span>
            )}
            <span className="rounded border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-700 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-300">
              {item.category}
            </span>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {formatTimestamp(item.createdAt)}
            </span>
          </div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {item.title}
          </h3>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {item.message}
          </p>
          {hasLink && (
            <button
              className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-orange-700 hover:underline dark:text-orange-400"
              onClick={() => handleOpenNotification(item)}
              type="button"
            >
              Open linked view
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </button>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {!item.isRead && (
            <button
              aria-label={`Mark "${item.title}" as read`}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-emerald-50 hover:text-emerald-800 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-300 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-300"
              disabled={markReadMutation.isPending}
              onClick={() => markReadMutation.mutate(item.id)}
              type="button"
            >
              <Check aria-hidden="true" className="size-3.5" />
              <span className="hidden sm:inline">Mark read</span>
            </button>
          )}
          <button
            aria-label={`Delete "${item.title}"`}
            className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
            disabled={deleteMutation.isPending}
            onClick={() => deleteMutation.mutate(item.id)}
            title="Delete notification"
            type="button"
          >
            <Trash2 aria-hidden="true" className="size-3.5" />
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="min-w-0 w-full overflow-x-clip bg-[#F8FAFC] text-[#090D16] dark:bg-[#0B0C0E] dark:text-[#FFFFFF]">
      <div className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-5 sm:gap-6">
        <section
          aria-labelledby="notifications-heading"
          className={`${cardClassName} flex flex-col gap-4`}
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-400">
                <BellRing aria-hidden="true" className="size-5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1
                    className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl"
                    id="notifications-heading"
                  >
                    Notifications
                  </h1>
                  <span className="rounded-full bg-orange-100 px-2.5 py-1 text-xs font-bold text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">
                    {unreadCount} Unread
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Live application, assessment, and SkillGraph event feed
                </p>
              </div>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="inline-flex min-h-9 min-w-0 items-center gap-2 rounded-lg bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-slate-700 dark:bg-[#0B0C0E] dark:text-slate-300">
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full bg-emerald-500"
                />
                <span>Polling live every 60s</span>
              </span>
              <button
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#0B0C0E] dark:text-slate-200 dark:hover:bg-white/10"
                disabled={unreadCount === 0 || markAllMutation.isPending}
                onClick={() => markAllMutation.mutate()}
                type="button"
              >
                <CheckCheck
                  aria-hidden="true"
                  className="size-4 text-emerald-600 dark:text-emerald-400"
                />
                {markAllMutation.isPending ? "Marking..." : "Mark all as read"}
              </button>
              <Link
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:bg-[#0B0C0E] dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                href="/candidate/settings"
              >
                <SlidersHorizontal
                  aria-hidden="true"
                  className="size-4 text-slate-600 dark:text-slate-400"
                />
                Account Settings
              </Link>
            </div>
          </div>
        </section>

        <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-5">
          <section
            aria-label="Notification event stream"
            className="flex min-w-0 flex-col gap-4 lg:col-span-8"
          >
            <div className={`${cardClassName} flex min-w-0 flex-col gap-3`}>
              <div
                aria-label="Notification read status"
                className="flex min-w-0 flex-wrap items-center gap-1.5"
              >
                <button
                  aria-pressed={feedFilter === "all"}
                  className={`${filterButtonClassName} ${
                    feedFilter === "all"
                      ? "bg-orange-100 text-orange-900 dark:bg-orange-500/20 dark:text-orange-200"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100"
                  }`}
                  onClick={() => {
                    setFeedFilter("all");
                    setPage(1);
                  }}
                  type="button"
                >
                  All ({totalCount})
                </button>
                <button
                  aria-pressed={feedFilter === "unread"}
                  className={`${filterButtonClassName} ${
                    feedFilter === "unread"
                      ? "bg-orange-100 text-orange-900 dark:bg-orange-500/20 dark:text-orange-200"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100"
                  }`}
                  onClick={() => {
                    setFeedFilter("unread");
                    setPage(1);
                  }}
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-full bg-orange-500"
                  />
                  Unread ({unreadCount})
                </button>

                <label className="sr-only" htmlFor="notification-category">
                  Notification category
                </label>
                <select
                  className={fieldClassName}
                  id="notification-category"
                  onChange={(event) => {
                    setCategoryFilter(event.target.value);
                    setPage(1);
                  }}
                  value={categoryFilter}
                >
                  <option value="all">All categories</option>
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <label className="relative min-w-0 flex-1 basis-full sm:basis-44">
                  <span className="sr-only">Filter alerts</span>
                  <Search
                    aria-hidden="true"
                    className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                  />
                  <input
                    className={`${fieldClassName} w-full pl-9 placeholder:text-slate-500 dark:placeholder:text-slate-400`}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Filter alerts..."
                    type="search"
                    value={searchQuery}
                  />
                </label>
              </div>
            </div>

            {notificationsQuery.isLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#141414]"
                    key={idx}
                  />
                ))}
              </div>
            ) : notificationsQuery.isError ? (
              <div className={`${cardClassName} text-xs text-rose-700 dark:text-rose-300`}>
                Failed to load notifications from backend API.
              </div>
            ) : filteredNotifications.length === 0 ? (
              <div className={`${cardClassName} flex flex-col gap-4`}>
                <div className="flex flex-col items-center text-center">
                  <span className="flex size-12 items-center justify-center rounded-full bg-[#F8FAFC] text-slate-500 dark:bg-[#0B0C0E] dark:text-slate-400">
                    <BellRing aria-hidden="true" className="size-5" />
                  </span>
                  <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
                    {searchQuery.trim()
                      ? `No notifications match "${searchQuery.trim()}"`
                      : feedFilter === "unread"
                        ? "No unread notifications"
                        : "No notifications yet"}
                  </h2>
                  <p className="mt-2 max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-400 sm:text-sm">
                    Proctored assessment invitations, application status updates,
                    interview confirmations, and SkillGraph sync logs will appear
                    here.
                  </p>
                </div>

                <div className="flex flex-wrap justify-center gap-2 border-t border-slate-200 pt-4 dark:border-white/10">
                  <CategoryPreview
                    className="bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300"
                    icon={CalendarDays}
                    label="Proctored Assessment"
                  />
                  <CategoryPreview
                    className="bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                    icon={FileText}
                    label="Application Update"
                  />
                  <CategoryPreview
                    className="bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300"
                    icon={CalendarDays}
                    label="Interview Confirmed"
                  />
                  <CategoryPreview
                    className="bg-orange-100 text-orange-900 dark:bg-orange-500/15 dark:text-orange-300"
                    icon={GitBranch}
                    label="SkillGraph & GitHub"
                  />
                </div>

                <div className="flex flex-col justify-center gap-2 border-t border-slate-200 pt-4 sm:flex-row dark:border-white/10">
                  <Link
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-xs font-bold text-[#090D16] transition-colors hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                    href="/candidate/jobs"
                  >
                    Explore Open Roles
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                  <Link
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-200 dark:hover:bg-white/10"
                    href="/candidate/assessments"
                  >
                    Open Assessment Center
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                </div>
              </div>
            ) : (
              <div className="flex min-w-0 flex-col gap-5">
                {todayItems.length > 0 && (
                  <section
                    aria-labelledby="today-heading"
                    className="flex min-w-0 flex-col gap-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                      <h2
                        className="text-xs font-bold uppercase tracking-wider text-orange-700 dark:text-orange-400"
                        id="today-heading"
                      >
                        Today
                      </h2>
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        {todayItems.length} event{todayItems.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {todayItems.map(renderNotificationCard)}
                    </div>
                  </section>
                )}

                {earlierItems.length > 0 && (
                  <section
                    aria-labelledby="earlier-heading"
                    className="flex min-w-0 flex-col gap-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                      <h2
                        className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
                        id="earlier-heading"
                      >
                        Earlier
                      </h2>
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        {earlierItems.length} event
                        {earlierItems.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {earlierItems.map(renderNotificationCard)}
                    </div>
                  </section>
                )}

                {totalPages > 1 && (
                  <div className={`${cardClassName} flex items-center justify-between text-xs`}>
                    <span className="font-mono text-slate-600 dark:text-slate-400">
                      Page {page} of {totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium disabled:opacity-50 dark:border-white/10"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        type="button"
                      >
                        Previous
                      </button>
                      <button
                        className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium disabled:opacity-50 dark:border-white/10"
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
          </section>

          <aside
            aria-label="Sync status and integrity charter"
            className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-16 lg:col-span-4"
          >
            <section
              aria-labelledby="status-heading"
              className={`${cardClassName} flex flex-col gap-4`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <BarChart3
                    aria-hidden="true"
                    className="size-5 shrink-0 text-orange-600 dark:text-orange-400"
                  />
                  <h2
                    className="text-sm font-bold text-slate-900 dark:text-slate-100"
                    id="status-heading"
                  >
                    Sync &amp; Pipeline Status
                  </h2>
                </div>
                <span className="shrink-0 rounded bg-orange-100 px-2 py-1 font-mono text-xs font-bold text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">
                  {subscriptionTier}
                </span>
              </div>

              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                    <span className="text-slate-600 dark:text-slate-400">
                      GitHub Monthly Sync
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {quotaUsed} / {quotaTotal} ({quotaPct}%)
                    </span>
                  </div>
                  <div
                    aria-label={`GitHub sync quota: ${quotaUsed} of ${quotaTotal}`}
                    className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"
                    role="progressbar"
                    aria-valuemax={quotaTotal}
                    aria-valuemin={0}
                    aria-valuenow={quotaUsed}
                  >
                    <div
                      className="h-full rounded-full bg-orange-500 transition-all"
                      style={{ width: `${quotaPct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg bg-[#F8FAFC] px-3 py-2.5 text-xs dark:bg-[#0B0C0E]">
                  <span className="text-slate-600 dark:text-slate-400">
                    Active Applications
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {activePipelineCount} In Pipeline
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 dark:bg-emerald-500/10">
                  <span className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    <Check
                      aria-hidden="true"
                      className="size-4 text-emerald-600 dark:text-emerald-400"
                    />
                    Shortlisted / Interview
                  </span>
                  <span className="rounded bg-emerald-100 px-2 py-1 font-mono text-xs font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                    {interviewCount} Active
                  </span>
                </div>
              </div>
            </section>

            <section
              aria-labelledby="email-prefs-heading"
              className={`${cardClassName} flex flex-col gap-3`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Mail
                    aria-hidden="true"
                    className="size-5 shrink-0 text-[#E85D04] dark:text-[#F97316]"
                  />
                  <h2
                    className="text-sm font-bold text-[#090D16] dark:text-slate-100"
                    id="email-prefs-heading"
                  >
                    Job recommendation emails
                  </h2>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    jobDigestEnabled
                      ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-300"
                      : "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300"
                  }`}
                >
                  {jobDigestEnabled ? "Opted in" : "Off"}
                </span>
              </div>

              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Opt in to receive a digest of open roles matching your verified
                skills (max once per 7 days). Unsubscribe anytime.
              </p>

              <div className="flex items-center justify-between gap-3 rounded-lg bg-[#F8FAFC] px-3 py-2.5 dark:bg-[#0B0C0E]">
                <span className="text-xs font-semibold text-[#090D16] dark:text-slate-200">
                  Weekly role digest
                </span>
                <button
                  aria-checked={jobDigestEnabled}
                  aria-label="Toggle job recommendation emails"
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] disabled:cursor-not-allowed disabled:opacity-50 ${
                    jobDigestEnabled
                      ? "border-[#E85D04] bg-[#F97316]"
                      : "border-slate-300 bg-slate-200 dark:border-white/20 dark:bg-white/10"
                  }`}
                  disabled={
                    emailPrefsQuery.isLoading ||
                    emailPrefsQuery.isError ||
                    updateEmailPrefsMutation.isPending
                  }
                  onClick={() =>
                    updateEmailPrefsMutation.mutate({
                      jobRecommendationEmailsEnabled: !jobDigestEnabled,
                    })
                  }
                  role="switch"
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block size-4 rounded-full bg-white shadow transition-transform ${
                      jobDigestEnabled ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              {emailPrefsQuery.isError && (
                <p className="text-xs text-rose-700 dark:text-rose-300">
                  Could not load email preferences right now.
                </p>
              )}

              {lastJobDigestSentAt && (
                <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                  Last digest sent: {formatTimestamp(lastJobDigestSentAt)}
                </p>
              )}
            </section>

            <section
              aria-labelledby="privacy-heading"
              className={`${cardClassName} flex flex-col gap-4`}
            >
              <div className="flex items-center gap-2">
                <Shield
                  aria-hidden="true"
                  className="size-5 shrink-0 text-sky-600 dark:text-sky-400"
                />
                <h2
                  className="text-sm font-bold text-slate-900 dark:text-slate-100"
                  id="privacy-heading"
                >
                  Privacy &amp; Integrity Charter
                </h2>
              </div>
              <div className="flex flex-col gap-4">
                <IntegrityRow
                  description="Notifications never disclose competitor identities, peer names, or peer scores."
                  icon={LockKeyhole}
                  iconClassName="text-emerald-600 dark:text-emerald-400"
                  title="Zero Peer Disclosure"
                />
                <IntegrityRow
                  description="Automated proctor flags require human ratification before any violation is recorded."
                  icon={UserCheck}
                  iconClassName="text-amber-600 dark:text-amber-400"
                  title="Human Integrity Decisions"
                />
                <IntegrityRow
                  description="Score releases and pipeline transitions are recorded under your authenticated account."
                  icon={Link2}
                  iconClassName="text-sky-600 dark:text-sky-400"
                  title="Audited Event Feed"
                />
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
