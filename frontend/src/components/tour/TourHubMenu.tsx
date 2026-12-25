"use client";

import {
  CheckCircle2,
  ChevronRight,
  Compass,
  Keyboard,
  ListFilter,
  MapPin,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useId, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  openTourReplayDrawer,
  openTourShortcutsModal,
} from "./replay/replay.events";
import { isMobileViewport } from "./tour.geometry";
import { TOUR_STEPS } from "./tour.steps";
import { useTour } from "./TourProvider";

const emptySubscribe = () => () => {};

interface TourHubMenuProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRect: DOMRect | null;
  enableReplayTools?: boolean;
  onOpenReplayDrawer?: () => void;
  onOpenShortcuts?: () => void;
}

export function TourHubMenu({
  isOpen,
  onClose,
  anchorRect,
  enableReplayTools = true,
  onOpenReplayDrawer,
  onOpenShortcuts,
}: TourHubMenuProps) {
  const {
    availableRole,
    pages,
    currentPageGuide,
    completedPages,
    startPageTour,
    replayTour,
    resetTourProgress,
  } = useTour();

  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const titleId = useId();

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

  if (!isClient || !isOpen || !availableRole) {
    return null;
  }

  const isMobile = isMobileViewport(window.innerWidth);
  const completedCount = pages.filter((page) =>
    completedPages.includes(page.route),
  ).length;
  const totalFullSteps = TOUR_STEPS[availableRole].length;
  const roleLabel =
    availableRole === "candidate" ? "Candidate Guide" : "Recruiter Guide";

  const popoverStyle =
    !isMobile && anchorRect
      ? {
          top: `${Math.max(12, Math.min(anchorRect.bottom + 8, window.innerHeight - 520))}px`,
          right: `${Math.max(12, window.innerWidth - anchorRect.right)}px`,
        }
      : undefined;

  const panelContent = (
    <div
      aria-labelledby={titleId}
      aria-modal="true"
      className={
        isMobile
          ? "tg-tour-tooltip-sheet fixed inset-x-0 bottom-0 z-[95] flex max-h-[85svh] flex-col rounded-t-2xl border-t border-[var(--border)] bg-[var(--card)] px-4 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] text-[var(--foreground)] shadow-[0_-16px_48px_-12px_rgba(0,0,0,0.45)]"
          : "tg-tour-hub-popover fixed z-[95] flex max-h-[min(560px,calc(100svh-24px))] w-[356px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-[0_24px_60px_-16px_rgba(0,0,0,0.5)]"
      }
      role="dialog"
      style={popoverStyle}
    >
      {isMobile && (
        <div className="mb-2 flex shrink-0 justify-center">
          <span
            aria-hidden="true"
            className="h-1 w-10 rounded-full bg-[var(--border)]"
          />
        </div>
      )}

      <div className="flex shrink-0 items-start justify-between gap-2 border-b border-[var(--border)] px-1 pb-3 pt-1 sm:px-4 sm:pt-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Compass
              aria-hidden="true"
              className="size-4 shrink-0 text-[#d4621a]"
            />
            <h2
              className="text-sm font-bold tracking-tight text-[var(--foreground)]"
              id={titleId}
            >
              Interactive Guide
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
            {roleLabel} · {completedCount} / {pages.length} pages reviewed
          </p>
        </div>
        <button
          aria-label="Close guide menu"
          className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          onClick={onClose}
          type="button"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto py-3 sm:px-4">
        {/* Top Priority: Contextual Page Tour */}
        {currentPageGuide && (
          <button
            className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl bg-[#d4621a] px-3.5 py-2 text-left text-xs font-bold text-[#18181b] transition-colors hover:bg-[#b94f0b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] dark:hover:bg-[#e47735]"
            onClick={() => {
              onClose();
              startPageTour(currentPageGuide.route);
            }}
            type="button"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Sparkles aria-hidden="true" className="size-4 shrink-0" />
              <span className="truncate">
                Tour This Page ({currentPageGuide.pageName})
              </span>
            </span>
            <span className="shrink-0 rounded-md bg-black/15 px-1.5 py-0.5 font-mono text-[10px] font-bold">
              {currentPageGuide.stepCount}{" "}
              {currentPageGuide.stepCount === 1 ? "step" : "steps"}
            </span>
          </button>
        )}

        {/* Full Guided Walkthrough */}
        <button
          className={`inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
            currentPageGuide
              ? "border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] hover:opacity-90"
              : "bg-[#d4621a] font-bold text-[#18181b] hover:bg-[#b94f0b] dark:hover:bg-[#e47735]"
          }`}
          onClick={() => {
            onClose();
            replayTour();
          }}
          type="button"
        >
          <Play aria-hidden="true" className="size-3.5 fill-current" />
          Start Full Guided Tour ({totalFullSteps} steps)
        </button>

        {/* Opt-in Replay Library & Keyboard Shortcuts */}
        {enableReplayTools && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              className="inline-flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-transparent px-2 text-[11px] font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              onClick={() => {
                onClose();
                (onOpenReplayDrawer ?? openTourReplayDrawer)();
              }}
              type="button"
            >
              <ListFilter aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="truncate">Browse &amp; Search Steps</span>
            </button>
            <button
              className="inline-flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-transparent px-2 text-[11px] font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              onClick={() => {
                onClose();
                (onOpenShortcuts ?? openTourShortcutsModal)();
              }}
              type="button"
            >
              <Keyboard aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="truncate">Shortcuts</span>
            </button>
          </div>
        )}

        {/* Page-by-Page Directory */}
        <div className="pt-1">
          <p className="mb-1.5 px-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            Page-by-Page Guides
          </p>
          <ul className="space-y-1">
            {pages.map((page, index) => {
              const isDone = completedPages.includes(page.route);
              const isCurrent = currentPageGuide?.route === page.route;
              return (
                <li key={page.route}>
                  <button
                    className={`group flex min-h-[42px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                      isCurrent
                        ? "border-[#d4621a]/35 bg-[#d4621a]/8"
                        : "border-transparent hover:border-[var(--border)] hover:bg-[var(--secondary)]"
                    }`}
                    onClick={() => {
                      onClose();
                      startPageTour(page.route);
                    }}
                    type="button"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex size-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${
                          isDone
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                            : isCurrent
                              ? "bg-[#d4621a]/20 text-[#b94f0b] dark:text-[#fb923c]"
                              : "bg-[var(--secondary)] text-[var(--muted-foreground)]"
                        }`}
                      >
                        {isDone ? (
                          <CheckCircle2
                            aria-hidden="true"
                            className="size-3.5"
                          />
                        ) : isCurrent ? (
                          <MapPin aria-hidden="true" className="size-3.5" />
                        ) : (
                          index + 1
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-[var(--foreground)]">
                          <span className="truncate">{page.pageName}</span>
                          {isCurrent && (
                            <span className="shrink-0 rounded bg-[#d4621a]/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#b94f0b] dark:text-[#fb923c]">
                              Current
                            </span>
                          )}
                        </p>
                        <p className="truncate text-[11px] text-[var(--muted-foreground)]">
                          {page.stepCount}{" "}
                          {page.stepCount === 1 ? "step" : "steps"} ·{" "}
                          {page.chapterTitle}
                        </p>
                      </div>
                    </div>
                    <ChevronRight
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-[var(--muted-foreground)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--foreground)]"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--border)] px-1 pt-2.5 sm:px-4 sm:pb-3">
        <span className="text-[11px] text-[var(--muted-foreground)]">
          Progress saved locally
        </span>
        <button
          className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          onClick={() => {
            resetTourProgress();
          }}
          type="button"
        >
          <RotateCcw aria-hidden="true" className="size-3.5" />
          Reset Tour Progress
        </button>
      </div>
    </div>
  );

  return createPortal(
    <div className="tg-modern-portal">
      <div
        aria-hidden="true"
        className="fixed inset-0 z-[94] bg-black/35 backdrop-blur-[1px] sm:bg-transparent sm:backdrop-blur-none"
        onClick={onClose}
      />
      {panelContent}
    </div>,
    document.body,
  );
}
