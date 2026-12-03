"use client";

import {
  ArrowRight,
  BarChart3,
  BellRing,
  CalendarDays,
  Check,
  CheckCheck,
  FileText,
  GitBranch,
  LockKeyhole,
  Link2,
  Radio,
  Search,
  Shield,
  SlidersHorizontal,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

type FeedFilter = "all" | "unread";
type CategoryFilter = "applications" | "assessments" | "skillgraph" | "all";
type StatusFilter = "all" | "action" | "info";

const cardClassName =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#141414] sm:p-5";

const filterButtonClassName =
  "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500";

const fieldClassName =
  "h-9 min-w-0 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-100";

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

function ChannelRow({ label, detail }: { label: string; detail: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-lg bg-[#F8FAFC] px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2 dark:bg-[#0B0C0E]">
      <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200">
        <span
          aria-label="Active"
          className="size-1.5 shrink-0 rounded-full bg-emerald-500"
        />
        <span className="truncate">{label}</span>
      </span>
      <span className="pl-3.5 text-left text-[10px] text-slate-600 sm:pl-0 sm:text-right dark:text-slate-400">
        {detail}
      </span>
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
      className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10px] font-semibold ${className}`}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {label}
    </span>
  );
}

export function CandidateNotificationsView() {
  const [feedFilter, setFeedFilter] = useState<FeedFilter>("all");
  const [categoryFilter, setCategoryFilter] =
    useState<CategoryFilter>("applications");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  return (
    <div className="mx-auto min-w-0 max-w-[1440px] overflow-x-clip">
      <div className="flex min-w-0 flex-col gap-4 pb-8 sm:gap-5">
        <section
          aria-labelledby="notifications-heading"
          className={`${cardClassName} flex flex-col gap-4`}
        >
          <div className="flex min-w-0 flex-col justify-between gap-4 xl:flex-row xl:items-center">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">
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
                  <span className="rounded-full bg-orange-100 px-2.5 py-1 text-[10px] font-bold text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">
                    0 Actionable
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Shared cross-device event stream
                </p>
              </div>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="inline-flex min-h-9 min-w-0 items-center gap-2 rounded-lg bg-[#F8FAFC] px-3 py-2 text-[10px] font-medium text-slate-700 dark:bg-[#0B0C0E] dark:text-slate-300">
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full bg-emerald-500"
                />
                <span>
                  Cross-device sync ready <span aria-hidden="true">·</span> No
                  device paired
                </span>
              </span>
              <button
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:bg-[#0B0C0E] dark:text-slate-200 dark:hover:bg-white/10"
                onClick={() =>
                  setActionMessage("You're all caught up. There are no alerts to mark as read.")
                }
                type="button"
              >
                <CheckCheck
                  aria-hidden="true"
                  className="size-4 text-emerald-600 dark:text-emerald-400"
                />
                Mark all as read
              </button>
              <Link
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:bg-[#0B0C0E] dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                href="/candidate/settings"
              >
                <SlidersHorizontal
                  aria-hidden="true"
                  className="size-4 text-slate-600 dark:text-slate-400"
                />
                Preferences
              </Link>
            </div>
          </div>
          {actionMessage && (
            <p
              aria-live="polite"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200"
              role="status"
            >
              {actionMessage}
            </p>
          )}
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
                  onClick={() => setFeedFilter("all")}
                  type="button"
                >
                  All (0)
                </button>
                <button
                  aria-pressed={feedFilter === "unread"}
                  className={`${filterButtonClassName} ${
                    feedFilter === "unread"
                      ? "bg-orange-100 text-orange-900 dark:bg-orange-500/20 dark:text-orange-200"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100"
                  }`}
                  onClick={() => setFeedFilter("unread")}
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-full bg-orange-500"
                  />
                  Unread (0)
                </button>

                <label className="sr-only" htmlFor="notification-category">
                  Notification category
                </label>
                <select
                  className={fieldClassName}
                  id="notification-category"
                  onChange={(event) =>
                    setCategoryFilter(event.target.value as CategoryFilter)
                  }
                  value={categoryFilter}
                >
                  <option value="applications">Application</option>
                  <option value="assessments">Assessment</option>
                  <option value="skillgraph">SkillGraph &amp; GitHub</option>
                  <option value="all">All categories</option>
                </select>

                <label className="sr-only" htmlFor="notification-status">
                  Notification status
                </label>
                <select
                  className={fieldClassName}
                  id="notification-status"
                  onChange={(event) =>
                    setStatusFilter(event.target.value as StatusFilter)
                  }
                  value={statusFilter}
                >
                  <option value="all">Status: All</option>
                  <option value="action">Action Required</option>
                  <option value="info">Informational</option>
                </select>

                <label className="relative min-w-0 flex-1 basis-full sm:basis-40">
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

            <div className="flex min-w-0 flex-col gap-5">
              <section
                aria-labelledby="today-heading"
                className="flex min-w-0 flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <h2
                      className="text-[10px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-400"
                      id="today-heading"
                    >
                      Today
                    </h2>
                    <span
                      aria-hidden="true"
                      className="size-1 rounded-full bg-slate-400"
                    />
                    <span className="text-[10px] text-slate-600 dark:text-slate-400">
                      Asia/Dhaka
                    </span>
                  </div>
                  <span className="text-[10px] font-medium text-slate-600 dark:text-slate-400">
                    0 events
                  </span>
                </div>

                <div className={`${cardClassName} flex flex-col gap-4`}>
                  <div className="flex flex-col items-center text-center">
                    <span className="flex size-12 items-center justify-center rounded-full bg-[#F8FAFC] text-slate-500 dark:bg-[#0B0C0E] dark:text-slate-400">
                      <BellRing aria-hidden="true" className="size-5" />
                    </span>
                    <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
                      No new verification or pipeline alerts
                    </h3>
                    <p className="mt-2 max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-400 sm:text-sm">
                      Proctored assessment invitations, formal offer dispatches,
                      interview confirmations, and SkillGraph AST sync logs will
                      appear here in real time.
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
                      label="Formal Offer Letter"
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
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-xs font-bold text-[#090D16] transition-colors hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#141414]"
                      href="/candidate/jobs"
                    >
                      Explore Open Roles
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                    <Link
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-200 dark:hover:bg-white/10"
                      href="/candidate/assessments"
                    >
                      Open Assessment Center
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  </div>
                </div>
              </section>

              <section
                aria-labelledby="earlier-heading"
                className="flex min-w-0 flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <h2
                      className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
                      id="earlier-heading"
                    >
                      Earlier this week
                    </h2>
                    <span
                      aria-hidden="true"
                      className="size-1 rounded-full bg-slate-400"
                    />
                    <span className="text-[10px] text-slate-600 dark:text-slate-400">
                      0 archived notifications
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-slate-600 dark:text-slate-400">
                    <Shield
                      aria-hidden="true"
                      className="size-3.5 text-sky-600 dark:text-sky-400"
                    />
                    Audit trail active
                  </span>
                </div>
                <div className="flex min-h-20 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-4 py-5 text-center dark:border-white/15 dark:bg-[#141414]">
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    No earlier notifications yet. Your audit trail is ready.
                  </p>
                </div>
              </section>
            </div>
            <span className="sr-only" aria-live="polite">
              {feedFilter === "unread" ? "Showing unread notifications." : "Showing all notifications."}{" "}
              {categoryFilter !== "all" ? "Category filter applied." : ""}
              {statusFilter !== "all" ? " Status filter applied." : ""}
              {searchQuery ? " Search filter applied." : ""}
            </span>
          </section>

          <aside
            aria-label="Notification delivery and account status"
            className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[calc(var(--landing-navbar-height)+1rem)] lg:col-span-4"
          >
            <section
              aria-labelledby="delivery-heading"
              className={`${cardClassName} flex flex-col gap-3`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Radio
                    aria-hidden="true"
                    className="size-5 shrink-0 text-orange-600 dark:text-orange-400"
                  />
                  <h2
                    className="text-sm font-bold text-slate-900 dark:text-slate-100"
                    id="delivery-heading"
                  >
                    Delivery Channels
                  </h2>
                </div>
                <span className="shrink-0 rounded-md bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                  4 Active
                </span>
              </div>
              <div className="flex flex-col gap-2">
                <ChannelRow
                  detail="Real-time WebSocket"
                  label="In-App Stream"
                />
                <ChannelRow
                  detail="Awaiting Device Pair"
                  label="Mobile Push"
                />
                <ChannelRow detail="Daily at 08:00 BST" label="Email Digests" />
                <ChannelRow
                  detail="Scoped (Read-only)"
                  label="GitHub Webhooks"
                />
              </div>
              <Link
                className="inline-flex min-h-8 items-center gap-1.5 text-xs font-semibold text-orange-700 transition-colors hover:text-orange-800 dark:text-orange-400 dark:hover:text-orange-300"
                href="/candidate/settings"
              >
                Configure delivery rules
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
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
                  description="Automated proctor flags require employer human ratification before any violation is recorded."
                  icon={UserCheck}
                  iconClassName="text-amber-600 dark:text-amber-400"
                  title="Human Integrity Decisions"
                />
                <IntegrityRow
                  description="Every score release and offer dispatch is cryptographically signed and stored in immutable log storage."
                  icon={Link2}
                  iconClassName="text-sky-600 dark:text-sky-400"
                  title="Immutable Audit Trail"
                />
              </div>
            </section>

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
                <span className="shrink-0 rounded bg-orange-100 px-2 py-1 text-[10px] font-bold text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">
                  Free Plan
                </span>
              </div>

              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                    <span className="text-slate-600 dark:text-slate-400">
                      GitHub Monthly Sync
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-slate-900 dark:text-slate-100">
                      0 / 3 Repos (0%)
                    </span>
                  </div>
                  <div
                    aria-label="GitHub sync quota: 0 of 3 repositories used"
                    className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"
                    role="progressbar"
                    aria-valuemax={3}
                    aria-valuemin={0}
                    aria-valuenow={0}
                  >
                    <div className="h-full w-0 rounded-full bg-orange-500" />
                  </div>
                  <span className="text-[10px] text-slate-600 dark:text-slate-400">
                    Resets monthly
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg bg-[#F8FAFC] px-3 py-2.5 text-xs dark:bg-[#0B0C0E]">
                  <span className="text-slate-600 dark:text-slate-400">
                    Active Applications
                  </span>
                  <span className="font-mono text-[10px] font-semibold text-slate-900 dark:text-slate-100">
                    0 In Pipeline
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 dark:bg-emerald-500/10">
                  <span className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    <Check
                      aria-hidden="true"
                      className="size-4 text-emerald-600 dark:text-emerald-400"
                    />
                    Formal Offer
                  </span>
                  <span className="rounded bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                    0 Awaiting Action
                  </span>
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
