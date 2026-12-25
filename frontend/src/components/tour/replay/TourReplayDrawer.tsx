"use client";

import {
  CheckCircle2,
  Compass,
  Keyboard,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { filterReplaySteps } from "./replay.data";
import "./replay.css";
import type {
  TourReplayDrawerProps,
  TourReplayStatusFilter,
} from "./replay.types";
import { useReducedMotion } from "./useReducedMotion";

const emptySubscribe = () => () => {};

const STATUS_FILTERS: readonly {
  id: TourReplayStatusFilter;
  label: string;
}[] = [
  { id: "all", label: "All" },
  { id: "current-page", label: "This Page" },
  { id: "remaining", label: "Remaining" },
  { id: "completed", label: "Completed" },
];

export function TourReplayDrawer({
  isOpen,
  role,
  steps,
  chapters,
  progress,
  onClose,
  onReplayStep,
  onStartFullTour,
  onResetProgress,
  onOpenShortcuts,
}: TourReplayDrawerProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const reducedMotion = useReducedMotion();
  const titleId = useId();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<TourReplayStatusFilter>("all");
  const [chapterId, setChapterId] = useState("all");

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const raf = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isOpen]);

  const filteredSteps = useMemo(
    () =>
      filterReplaySteps(steps, {
        query,
        status: statusFilter,
        chapterId,
      }),
    [chapterId, query, statusFilter, steps],
  );

  if (!isClient || !isOpen) {
    return null;
  }

  const hasActiveFilters =
    query.trim().length > 0 || statusFilter !== "all" || chapterId !== "all";
  const roleLabel = role === "candidate" ? "Candidate" : "Recruiter";

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("all");
    setChapterId("all");
  };

  return createPortal(
    <div className="tg-modern-portal">
      <div
        aria-hidden="true"
        className="tg-tour-replay-backdrop fixed inset-0 z-[96] bg-black/45 backdrop-blur-[1px]"
        data-reduced-motion={reducedMotion ? "true" : "false"}
        onClick={onClose}
      />
      <aside
        aria-labelledby={titleId}
        aria-modal="true"
        className="tg-tour-replay-drawer fixed inset-y-0 right-0 z-[97] flex w-full max-w-full flex-col overflow-x-clip border-l border-slate-200 bg-white text-[#090D16] shadow-2xl sm:w-[440px] dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-50"
        data-reduced-motion={reducedMotion ? "true" : "false"}
        data-tour-replay-drawer="true"
        role="dialog"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 bg-[#F8FAFC] px-4 py-4 dark:border-white/10 dark:bg-[#121417]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Compass
                aria-hidden="true"
                className="size-4 shrink-0 text-[#E85D04] dark:text-[#F97316]"
              />
              <h2
                className="text-sm font-bold tracking-tight text-[#090D16] dark:text-zinc-50"
                id={titleId}
              >
                Tour Replay Library
              </h2>
              <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                {roleLabel}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
              Search, filter, and replay any guided step across your portal.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              aria-label="Open keyboard shortcuts"
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-[#090D16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white"
              onClick={onOpenShortcuts}
              title="Keyboard shortcuts (?)"
              type="button"
            >
              <Keyboard aria-hidden="true" className="size-4" />
            </button>
            <button
              aria-label="Close replay drawer"
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-[#090D16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
              onClick={onClose}
              type="button"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
        </div>

        {/* Progress Summary */}
        <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#0B0C0E]">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#090D16] dark:text-zinc-100">
              {progress.completedSteps} / {progress.totalSteps} steps ·{" "}
              {progress.percentComplete}%
            </span>
            <span className="text-slate-600 dark:text-zinc-400">
              {progress.completedPagesCount} / {progress.totalPagesCount} pages
              reviewed
            </span>
          </div>
          <div
            aria-label="Tour completion progress"
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={progress.percentComplete}
            className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"
            role="progressbar"
          >
            <div
              className="h-full rounded-full bg-[#E85D04] transition-all duration-300 dark:bg-[#F97316]"
              style={{ width: `${progress.percentComplete}%` }}
            />
          </div>
        </div>

        {/* Search & Filters */}
        <div className="shrink-0 space-y-2.5 border-b border-slate-200 bg-[#F8FAFC] px-4 py-3 dark:border-white/10 dark:bg-[#121417]">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400"
            />
            <input
              ref={searchInputRef}
              aria-label="Search tour steps"
              className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-9 text-xs text-[#090D16] placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:border-white/15 dark:bg-[#0B0C0E] dark:text-zinc-50 dark:placeholder:text-zinc-500"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search steps, pages, or chapters..."
              type="text"
              value={query}
            />
            {query.length > 0 && (
              <button
                aria-label="Clear search"
                className="absolute right-2 top-1/2 inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-[#090D16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
                onClick={() => setQuery("")}
                type="button"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_FILTERS.map((filter) => {
              const isSelected = statusFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  aria-pressed={isSelected}
                  className={`inline-flex min-h-[28px] cursor-pointer items-center rounded-full border px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] ${
                    isSelected
                      ? "border-[#E85D04] bg-[#E85D04] text-white dark:border-[#F97316] dark:bg-[#F97316] dark:text-[#090D16]"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-zinc-300 dark:hover:bg-white/10"
                  }`}
                  onClick={() => setStatusFilter(filter.id)}
                  type="button"
                >
                  {filter.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by chapter"
              className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-[#090D16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:border-white/15 dark:bg-[#0B0C0E] dark:text-zinc-50"
              onChange={(event) => setChapterId(event.target.value)}
              value={chapterId}
            >
              <option value="all">All chapters</option>
              {chapters.map((chapter) => (
                <option key={chapter.id} value={chapter.id}>
                  Ch {chapter.number}: {chapter.title}
                </option>
              ))}
            </select>
            <span className="shrink-0 font-mono text-[11px] text-slate-600 dark:text-zinc-400">
              {filteredSteps.length} shown
            </span>
          </div>
        </div>

        {/* Scrollable Step List */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {filteredSteps.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] px-4 py-10 text-center dark:border-white/15 dark:bg-[#121417]">
              <p className="text-sm font-semibold text-[#090D16] dark:text-zinc-100">
                No matching tour steps
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                Try adjusting your search query, status pill, or chapter filter.
              </p>
              {hasActiveFilters && (
                <button
                  className="mt-3 inline-flex min-h-[34px] cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#090D16] transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:border-white/15 dark:bg-[#0B0C0E] dark:text-zinc-50 dark:hover:bg-white/10"
                  onClick={clearFilters}
                  type="button"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <ul className="space-y-2">
              {filteredSteps.map((step) => {
                const stepNumber = String(step.index + 1).padStart(2, "0");
                return (
                  <li
                    key={step.id}
                    className={`rounded-xl border p-3 transition-colors ${
                      step.status === "current"
                        ? "border-[#E85D04] bg-orange-50/70 dark:border-[#F97316]/60 dark:bg-[#F97316]/10"
                        : "border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-[#121417] dark:hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[10px] font-bold text-slate-500 dark:text-zinc-400">
                            #{stepNumber}
                          </span>
                          {step.status === "completed" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                              <CheckCircle2
                                aria-hidden="true"
                                className="size-3"
                              />
                              Completed
                            </span>
                          )}
                          {step.status === "current" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-900 dark:border-[#F97316]/40 dark:bg-[#F97316]/20 dark:text-orange-200">
                              Active
                            </span>
                          )}
                          {step.isCurrentPage && step.status !== "current" && (
                            <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                              This Page
                            </span>
                          )}
                          {step.status === "remaining" && !step.isCurrentPage && (
                            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
                              Remaining
                            </span>
                          )}
                          {step.hasPreClick && (
                            <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300">
                              Auto-switches tab
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-xs font-bold text-[#090D16] dark:text-zinc-50">
                          {step.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-400">
                          {step.pageName} · Ch {step.chapterNumber}:{" "}
                          {step.chapterTitle}
                        </p>
                      </div>
                      <button
                        aria-label={`Replay step: ${step.title}`}
                        className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-[#E85D04] px-2.5 text-[11px] font-bold text-white transition-colors hover:bg-[#c94e03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:bg-[#F97316] dark:text-[#090D16] dark:hover:bg-[#fb923c]"
                        onClick={() => onReplayStep(step)}
                        type="button"
                      >
                        <Play aria-hidden="true" className="size-3 fill-current" />
                        Replay
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-[#F8FAFC] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-white/10 dark:bg-[#121417]">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#E85D04] px-3 text-xs font-bold text-white transition-colors hover:bg-[#c94e03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:bg-[#F97316] dark:text-[#090D16] dark:hover:bg-[#fb923c]"
              onClick={onStartFullTour}
              type="button"
            >
              <Sparkles aria-hidden="true" className="size-3.5" />
              Start Full Tour
            </button>
            <button
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-[#090D16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:border-white/15 dark:bg-[#0B0C0E] dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white"
              onClick={onResetProgress}
              type="button"
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              Reset Progress
            </button>
          </div>
          <button
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-[#090D16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
            onClick={onOpenShortcuts}
            type="button"
          >
            <Keyboard aria-hidden="true" className="size-3.5" />
            Shortcuts
          </button>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
