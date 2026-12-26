"use client";

import { ChevronLeft, ChevronRight, Lightbulb, X } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import {
  computeTooltipPosition,
  DESKTOP_TOOLTIP_WIDTH,
  getTopNavbarBottom,
  MOBILE_BREAKPOINT,
} from "./tour.geometry";
import type { TourMode, TourRect, TourStep } from "./tour.types";

const emptySubscribe = () => () => {};

interface TourTooltipProps {
  isActive: boolean;
  isTransitioning: boolean;
  mode: TourMode;
  step: TourStep | null;
  stepIndex: number;
  totalSteps: number;
  stepRangeStart: number;
  stepRangeEnd: number;
  targetRect: TourRect | null;
  hasTarget?: boolean;
  isMobile: boolean;
  onJumpToStep: (index: number) => void;
  onNext: () => void;
  onPrev: () => void;
  onSkip: () => void;
  onFinish: () => void;
}

export function TourTooltip({
  isActive,
  isTransitioning,
  mode,
  step,
  stepIndex,
  totalSteps,
  stepRangeStart,
  stepRangeEnd,
  targetRect,
  hasTarget = false,
  isMobile,
  onJumpToStep,
  onNext,
  onPrev,
  onSkip,
  onFinish,
}: TourTooltipProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const cardRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  const [size, setSize] = useState({
    width: DESKTOP_TOOLTIP_WIDTH,
    height: 270,
    viewportWidth: 1280,
    viewportHeight: 800,
  });

  useEffect(() => {
    if (!isActive || isTransitioning || !isClient) return undefined;

    const measure = () => {
      const node = cardRef.current;
      const rect = node?.getBoundingClientRect();
      setSize({
        width: rect?.width || DESKTOP_TOOLTIP_WIDTH,
        height: rect?.height || 270,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      });
    };

    const raf = window.requestAnimationFrame(measure);
    const observer =
      typeof ResizeObserver !== "undefined" && cardRef.current
        ? new ResizeObserver(() => {
            window.requestAnimationFrame(measure);
          })
        : null;

    if (observer && cardRef.current) {
      observer.observe(cardRef.current);
    }

    window.addEventListener("resize", measure, { passive: true });
    return () => {
      window.cancelAnimationFrame(raf);
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [isActive, isClient, isMobile, isTransitioning, stepIndex]);

  useEffect(() => {
    if (!isActive || isTransitioning || !isClient || !step) return undefined;
    const raf = window.requestAnimationFrame(() => {
      cardRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isActive, isClient, isTransitioning, step]);

  // Clean pop-in only: unmount tooltip while transitioning to the next element/route
  if (!isClient || !isActive || isTransitioning || !step) {
    return null;
  }

  const safeEnd = Math.max(stepRangeStart, Math.min(stepRangeEnd, totalSteps - 1));
  const rangeIndices = Array.from(
    { length: Math.max(1, safeEnd - stepRangeStart + 1) },
    (_, offset) => stepRangeStart + offset,
  );
  const currentInRange = Math.max(1, stepIndex - stepRangeStart + 1);
  const totalInRange = rangeIndices.length;
  const isFirst = stepIndex <= stepRangeStart;
  const isLast = stepIndex >= safeEnd;
  const isCenteredFallback = !targetRect && !hasTarget;
  const isPageMode = mode === "page";
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const headerBottom = getTopNavbarBottom();

  const pos = computeTooltipPosition({
    targetRect,
    tooltipWidth: size.width,
    tooltipHeight: size.height,
    preferredPlacement: step.placement ?? "auto",
    viewportWidth:
      isMobile && !isCenteredFallback
        ? Math.min(viewportWidth, MOBILE_BREAKPOINT - 1)
        : viewportWidth,
    viewportHeight,
    headerBottom,
  });

  const useTopSheet =
    isMobile && !isCenteredFallback && pos.placement === "top-sheet";
  const useBottomSheet = isMobile && !isCenteredFallback && !useTopSheet;
  const isSheet = useBottomSheet || useTopSheet;

  const renderArrow = () => {
    if (
      isCenteredFallback ||
      isSheet ||
      pos.placement === "bottom-sheet" ||
      pos.placement === "top-sheet" ||
      pos.placement === "center"
    ) {
      return null;
    }

    const base =
      "pointer-events-none absolute size-3 rotate-45 border-[var(--border)] bg-[var(--card)]";
    if (pos.placement === "bottom") {
      return (
        <span
          aria-hidden="true"
          className={`${base} -top-[7px] border-l border-t`}
          style={{ left: `${pos.arrowOffset - 6}px` }}
        />
      );
    }
    if (pos.placement === "top") {
      return (
        <span
          aria-hidden="true"
          className={`${base} -bottom-[7px] border-b border-r`}
          style={{ left: `${pos.arrowOffset - 6}px` }}
        />
      );
    }
    if (pos.placement === "right") {
      return (
        <span
          aria-hidden="true"
          className={`${base} -left-[7px] border-b border-l`}
          style={{ top: `${pos.arrowOffset - 6}px` }}
        />
      );
    }
    return (
      <span
        aria-hidden="true"
        className={`${base} -right-[7px] border-r border-t`}
        style={{ top: `${pos.arrowOffset - 6}px` }}
      />
    );
  };

  const popoverStyle: CSSProperties | undefined = useTopSheet
    ? { top: `${pos.top}px` }
    : useBottomSheet || isCenteredFallback
      ? undefined
      : {
          top: `${pos.top}px`,
          left: `${pos.left}px`,
          width: `${DESKTOP_TOOLTIP_WIDTH}px`,
          maxWidth: "calc(100vw - 24px)",
        };

  const containerClassName = useTopSheet
    ? "tg-tour-tooltip-top-sheet fixed inset-x-2 z-[91] flex max-h-[42dvh] flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2.5 text-[var(--foreground)] shadow-[0_16px_48px_-12px_rgba(0,0,0,0.45)] focus:outline-none"
    : useBottomSheet
      ? "tg-tour-tooltip-sheet fixed inset-x-0 bottom-0 z-[91] flex max-h-[42dvh] flex-col rounded-t-2xl border-t border-[var(--border)] bg-[var(--card)] px-3.5 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-[var(--foreground)] shadow-[0_-16px_48px_-12px_rgba(0,0,0,0.45)] focus:outline-none"
      : isCenteredFallback
        ? "tg-tour-tooltip-centered fixed left-1/2 top-1/2 z-[91] w-[calc(100vw-24px)] max-w-[380px] rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-[var(--foreground)] shadow-[0_24px_60px_-16px_rgba(0,0,0,0.5)] focus:outline-none"
        : "tg-tour-tooltip-popover fixed z-[91] rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-[var(--foreground)] shadow-[0_24px_60px_-16px_rgba(0,0,0,0.5)] focus:outline-none";

  return createPortal(
    <div className="tg-modern-portal">
      <div
        ref={cardRef}
        key={step.id}
        aria-describedby={descId}
        aria-labelledby={titleId}
        aria-modal="true"
        className={containerClassName}
        data-tour-tooltip={
          useTopSheet ? "top-sheet" : useBottomSheet ? "bottom-sheet" : "popover"
        }
        role="dialog"
        style={popoverStyle}
        tabIndex={-1}
      >
        {renderArrow()}

        {useBottomSheet && (
          <div className="mb-1.5 flex shrink-0 justify-center">
            <span
              aria-hidden="true"
              className="h-1 w-9 rounded-full bg-[var(--border)]"
            />
          </div>
        )}

        <div className="flex shrink-0 items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="inline-flex w-fit max-w-full items-center truncate rounded-md border border-[#d4621a]/30 bg-[#d4621a]/12 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#b94f0b] dark:text-[#fb923c]">
              {isPageMode
                ? `Page Guide • ${currentInRange} of ${totalInRange}`
                : `Chapter ${step.chapterNumber} • ${step.chapterTitle}`}
            </span>
            <span className="font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
              {isPageMode
                ? step.pageName
                : `Step ${currentInRange} of ${totalInRange} · ${step.pageName}`}
            </span>
          </div>
          <button
            aria-label="Close tour"
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            onClick={onSkip}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        <div
          className={
            isSheet
              ? "mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5"
              : "mt-3"
          }
        >
          <h3
            className={
              isSheet
                ? "text-sm font-bold leading-snug tracking-tight text-[var(--foreground)]"
                : "text-base font-bold leading-snug tracking-tight text-[var(--foreground)]"
            }
            id={titleId}
          >
            {step.title}
          </h3>
          <p
            className={
              isSheet
                ? "mt-1 text-xs leading-relaxed text-[var(--muted-foreground)]"
                : "mt-1.5 text-sm leading-relaxed text-[var(--muted-foreground)]"
            }
            id={descId}
          >
            {step.description}
          </p>

          {step.tip && (
            <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#d4621a]/25 bg-[#d4621a]/8 px-2.5 py-1.5 text-xs leading-relaxed text-[var(--foreground)]">
              <Lightbulb
                aria-hidden="true"
                className="mt-0.5 size-3.5 shrink-0 text-[#d4621a]"
              />
              <span>{step.tip}</span>
            </div>
          )}
        </div>

        {/* Clickable step progress dots */}
        <div
          aria-label="Tour step progress"
          className={
            isSheet
              ? "mt-2.5 flex shrink-0 flex-wrap items-center gap-1.5"
              : "mt-3.5 flex flex-wrap items-center gap-1.5"
          }
          role="navigation"
        >
          {rangeIndices.map((idx, posIdx) => {
            const isCurrent = idx === stepIndex;
            const isDone = idx < stepIndex;
            return (
              <button
                key={idx}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={`Go to step ${posIdx + 1} of ${totalInRange}`}
                className={`h-2 cursor-pointer rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                  isCurrent
                    ? "w-5 bg-[#d4621a]"
                    : isDone
                      ? "w-2 bg-[#d4621a]/45 hover:bg-[#d4621a]/75"
                      : "w-2 bg-[var(--border)] hover:bg-[var(--muted-foreground)]"
                }`}
                onClick={() => onJumpToStep(idx)}
                type="button"
              />
            );
          })}
        </div>

        <div className="mt-3 hidden items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)] md:flex">
          <span className="truncate">
            {step.shortcutHint ?? "Navigate with keyboard"}
          </span>
          <span className="flex shrink-0 items-center gap-1 font-mono">
            <kbd className="rounded border border-[var(--border)] bg-[var(--secondary)] px-1.5 py-0.5 text-[10px] font-semibold">
              ←
            </kbd>
            <kbd className="rounded border border-[var(--border)] bg-[var(--secondary)] px-1.5 py-0.5 text-[10px] font-semibold">
              →
            </kbd>
            <kbd className="rounded border border-[var(--border)] bg-[var(--secondary)] px-1.5 py-0.5 text-[10px] font-semibold">
              Esc
            </kbd>
          </span>
        </div>

        <div
          className={
            isSheet
              ? "mt-2.5 flex shrink-0 items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5"
              : "mt-3.5 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3"
          }
        >
          <button
            className="inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-lg px-2.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] md:min-h-[36px]"
            onClick={onSkip}
            type="button"
          >
            Skip
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-3 text-xs font-semibold text-[var(--foreground)] transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] md:min-h-[36px]"
                onClick={onPrev}
                type="button"
              >
                <ChevronLeft aria-hidden="true" className="size-3.5" />
                Back
              </button>
            )}
            <button
              className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1 rounded-lg bg-[#d4621a] px-4 text-xs font-bold text-[#18181b] transition-colors hover:bg-[#b94f0b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] dark:hover:bg-[#e47735] md:min-h-[36px]"
              onClick={isLast ? onFinish : onNext}
              type="button"
            >
              {isLast ? (isPageMode ? "Done" : "Finish") : "Next"}
              {!isLast && <ChevronRight aria-hidden="true" className="size-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
