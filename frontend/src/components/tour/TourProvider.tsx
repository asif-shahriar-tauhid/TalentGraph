"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import "./tour.css";
import { TourReplayHost } from "./replay/TourReplayHost";
import {
  doesRenderedTooltipOverlapRect,
  ensureTargetVisible,
  findVisibleTarget,
  isMobileViewport,
  isPinnedInTopBar,
  isTargetOutsideSafeViewport,
  measureTargetRect,
} from "./tour.geometry";
import {
  getTourChapters,
  getTourPageForPath,
  getTourPages,
  normalizeTourPath,
  TOUR_STEPS,
} from "./tour.steps";
import {
  clearActiveTourSession,
  getCompletedChapters,
  getCompletedPages,
  isTourCompleted,
  markAllChaptersCompleted,
  markAllPagesCompleted,
  markChapterCompleted,
  markPageCompleted,
  markTourCompleted,
  readActiveTourSession,
  resetTour,
  writeActiveTourSession,
} from "./tour.storage";
import { TourOverlay } from "./TourOverlay";
import { TourTooltip } from "./TourTooltip";
import type {
  TourContextValue,
  TourMode,
  TourRect,
  TourRole,
} from "./tour.types";

const TourContext = createContext<TourContextValue | null>(null);

const TARGET_RETRY_INTERVAL_MS = 120;
const PRE_CLICK_POLL_INTERVAL_MS = 60;
const PRE_CLICK_MAX_WAIT_MS = 2000;
const PRE_CLICK_DISABLED_GRACE_MS = 300;
const POST_CLICK_POLL_INTERVAL_MS = 60;
const POST_CLICK_MAX_WAIT_MS = 1000;
const POST_CLICK_RECLICK_DELAY_MS = 180;
const FALLBACK_DELAY_MS = 420;
const TARGET_MAX_WAIT_MS = 2600;
const SCROLL_SETTLE_MS = 80;
const NAVIGATION_MAX_WAIT_MS = 2500;

function routesMatch(currentPathname: string, targetRoute?: string): boolean {
  if (!targetRoute) return true;
  return normalizeTourPath(currentPathname) === normalizeTourPath(targetRoute);
}

function isOnDashboardRoute(pathname: string, role: TourRole): boolean {
  const normalized = normalizeTourPath(pathname);
  return role === "candidate"
    ? normalized === "/candidate/dashboard"
    : normalized === "/recruiter/dashboard";
}

function setMobileSidebarOpen(open: boolean): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("talentgraph:set-dashboard-sidebar", {
      detail: { open },
    }),
  );
}

interface TourProviderProps {
  role: TourRole | null;
  children: ReactNode;
  enableReplayTools?: boolean;
}

export function TourProvider({
  role,
  children,
  enableReplayTools = true,
}: TourProviderProps) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();

  const [isActive, setIsActive] = useState(false);
  const [mode, setMode] = useState<TourMode>("full");
  const [activeRole, setActiveRole] = useState<TourRole | null>(role);
  const [stepIndex, setStepIndex] = useState(0);
  const [rangeStart, setRangeStart] = useState(0);
  const [activeChapterEndIndex, setActiveChapterEndIndex] = useState<
    number | null
  >(null);
  const [targetRect, setTargetRect] = useState<TourRect | null>(null);
  const [hasResolvedTarget, setHasResolvedTarget] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [completedChapters, setCompletedChapters] = useState<string[]>([]);
  const [completedPages, setCompletedPages] = useState<string[]>([]);

  const autoTriggeredRef = useRef<Set<TourRole>>(new Set());
  const sessionCheckedRef = useRef(false);
  const sidebarOpenedByTourRef = useRef(false);
  const activeElementRef = useRef<HTMLElement | null>(null);

  const effectiveRole = activeRole ?? role;
  const steps = useMemo(
    () => (activeRole ? TOUR_STEPS[activeRole] : []),
    [activeRole],
  );
  const chapters = useMemo(
    () => (effectiveRole ? getTourChapters(effectiveRole) : []),
    [effectiveRole],
  );
  const pages = useMemo(
    () => (effectiveRole ? getTourPages(effectiveRole) : []),
    [effectiveRole],
  );
  const currentPageGuide = useMemo(
    () => (effectiveRole ? getTourPageForPath(effectiveRole, pathname) : null),
    [effectiveRole, pathname],
  );
  const activeStep = isActive && steps[stepIndex] ? steps[stepIndex] : null;

  // Hydrate completed chapters & pages from localStorage cleanly after mount
  useEffect(() => {
    if (!effectiveRole) return undefined;
    const raf = window.requestAnimationFrame(() => {
      setCompletedChapters(getCompletedChapters(effectiveRole));
      setCompletedPages(getCompletedPages(effectiveRole));
    });
    return () => window.cancelAnimationFrame(raf);
  }, [effectiveRole]);

  const stepRangeStart = useMemo(() => {
    if (mode === "page") return rangeStart;
    if (activeChapterEndIndex === null || !steps[stepIndex]) return 0;
    const targetChapterId = steps[stepIndex].chapterId;
    const found = chapters.find((ch) => ch.id === targetChapterId);
    return found ? found.startIndex : 0;
  }, [activeChapterEndIndex, chapters, mode, rangeStart, stepIndex, steps]);

  const stepRangeEnd = useMemo(() => {
    if (!steps.length) return 0;
    if (activeChapterEndIndex !== null) {
      return Math.min(activeChapterEndIndex, steps.length - 1);
    }
    return steps.length - 1;
  }, [activeChapterEndIndex, steps.length]);

  const closeTour = useCallback(
    (shouldMarkCompleted: boolean) => {
      clearActiveTourSession();
      if (shouldMarkCompleted && activeRole) {
        if (mode === "page") {
          const currentRoute = steps[stepIndex]?.route;
          if (currentRoute) {
            setCompletedPages(
              markPageCompleted(activeRole, normalizeTourPath(currentRoute)),
            );
          }
        } else if (activeChapterEndIndex === null) {
          markTourCompleted(activeRole);
          const allChapterIds = getTourChapters(activeRole).map((ch) => ch.id);
          const allPageRoutes = getTourPages(activeRole).map((p) => p.route);
          setCompletedChapters(
            markAllChaptersCompleted(activeRole, allChapterIds),
          );
          setCompletedPages(markAllPagesCompleted(activeRole, allPageRoutes));
        } else if (steps[stepIndex]) {
          setCompletedChapters(
            markChapterCompleted(activeRole, steps[stepIndex].chapterId),
          );
        }
      }
      if (sidebarOpenedByTourRef.current) {
        sidebarOpenedByTourRef.current = false;
        setMobileSidebarOpen(false);
      }
      activeElementRef.current = null;
      setIsActive(false);
      setActiveChapterEndIndex(null);
      setRangeStart(0);
      setMode("full");
      setTargetRect(null);
      setHasResolvedTarget(false);
      setIsMeasuring(false);
      setIsNavigating(false);
      setIsTransitioning(false);
    },
    [activeChapterEndIndex, activeRole, mode, stepIndex, steps],
  );

  const goToStep = useCallback(
    (
      targetRole: TourRole,
      index: number,
      options?: {
        mode?: TourMode;
        rangeStart?: number;
        rangeEnd?: number | null;
      },
    ) => {
      const roleSteps = TOUR_STEPS[targetRole];
      if (!roleSteps.length) return;
      const clampedIndex = Math.max(0, Math.min(index, roleSteps.length - 1));
      const targetStep = roleSteps[clampedIndex];
      const nextMode: TourMode = options?.mode ?? "full";
      const nextRangeStart = options?.rangeStart ?? 0;
      const nextRangeEnd = options?.rangeEnd ?? null;

      writeActiveTourSession(targetRole, clampedIndex, {
        mode: nextMode,
        rangeStart: nextRangeStart,
        rangeEnd: nextRangeEnd,
      });

      activeElementRef.current = null;
      // Immediately hide current tooltip & spotlight so nothing ever glides across screen
      setIsTransitioning(true);
      setTargetRect(null);
      setHasResolvedTarget(false);
      setIsMeasuring(true);
      setMode(nextMode);
      setActiveRole(targetRole);
      setStepIndex(clampedIndex);
      setRangeStart(nextRangeStart);
      setActiveChapterEndIndex(nextRangeEnd);
      setIsMobile(isMobileViewport(window.innerWidth));
      setIsActive(true);

      if (targetStep.route && !routesMatch(pathname, targetStep.route)) {
        if (sidebarOpenedByTourRef.current) {
          sidebarOpenedByTourRef.current = false;
          setMobileSidebarOpen(false);
        }
        setIsNavigating(true);
        router.push(targetStep.route);
      } else {
        setIsNavigating(false);
      }
    },
    [pathname, router],
  );

  const startTour = useCallback(
    (requestedRole?: TourRole) => {
      const resolvedRole = requestedRole ?? role;
      if (!resolvedRole) return;
      goToStep(resolvedRole, 0, { mode: "full", rangeStart: 0, rangeEnd: null });
    },
    [goToStep, role],
  );

  const startPageTour = useCallback(
    (targetPath?: string) => {
      const resolvedRole = role ?? activeRole;
      if (!resolvedRole) return;
      const pageGuide = getTourPageForPath(
        resolvedRole,
        targetPath ?? pathname,
      );
      if (!pageGuide) return;
      goToStep(resolvedRole, pageGuide.startIndex, {
        mode: "page",
        rangeStart: pageGuide.startIndex,
        rangeEnd: pageGuide.endIndex,
      });
    },
    [activeRole, goToStep, pathname, role],
  );

  const startChapter = useCallback(
    (chapterId: string) => {
      const resolvedRole = role ?? activeRole;
      if (!resolvedRole) return;
      const chapter = getTourChapters(resolvedRole).find(
        (ch) => ch.id === chapterId,
      );
      if (!chapter) return;
      goToStep(resolvedRole, chapter.startIndex, {
        mode: "full",
        rangeStart: chapter.startIndex,
        rangeEnd: chapter.endIndex,
      });
    },
    [activeRole, goToStep, role],
  );

  const jumpToStep = useCallback(
    (index: number) => {
      if (isActive && activeRole) {
        goToStep(activeRole, index, {
          mode,
          rangeStart: stepRangeStart,
          rangeEnd: activeChapterEndIndex,
        });
        return;
      }
      const resolvedRole = role ?? activeRole;
      if (!resolvedRole) return;
      goToStep(resolvedRole, index, {
        mode: "full",
        rangeStart: 0,
        rangeEnd: null,
      });
    },
    [
      activeChapterEndIndex,
      activeRole,
      goToStep,
      isActive,
      mode,
      role,
      stepRangeStart,
    ],
  );

  const replayTour = useCallback(() => {
    const resolvedRole = role ?? activeRole;
    if (!resolvedRole) return;
    resetTour(resolvedRole);
    setCompletedChapters([]);
    setCompletedPages([]);
    clearActiveTourSession();
    goToStep(resolvedRole, 0, { mode: "full", rangeStart: 0, rangeEnd: null });
  }, [activeRole, goToStep, role]);

  const resetTourProgress = useCallback(() => {
    const resolvedRole = role ?? activeRole;
    if (!resolvedRole) return;
    resetTour(resolvedRole);
    clearActiveTourSession();
    setCompletedChapters([]);
    setCompletedPages([]);
    autoTriggeredRef.current.add(resolvedRole);
  }, [activeRole, role]);

  const nextStep = useCallback(() => {
    if (!isActive || !activeRole || !steps.length) return;
    const currentStep = steps[stepIndex];
    const nextIdx = stepIndex + 1;

    if (mode === "full" && currentStep) {
      const nextStepObj = steps[nextIdx];
      if (!nextStepObj || nextStepObj.chapterId !== currentStep.chapterId) {
        setCompletedChapters(
          markChapterCompleted(activeRole, currentStep.chapterId),
        );
      }
      if (
        !nextStepObj ||
        normalizeTourPath(nextStepObj.route) !==
          normalizeTourPath(currentStep.route)
      ) {
        setCompletedPages(
          markPageCompleted(activeRole, normalizeTourPath(currentStep.route)),
        );
      }
    }

    if (stepIndex >= stepRangeEnd) {
      closeTour(true);
      return;
    }
    goToStep(activeRole, nextIdx, {
      mode,
      rangeStart: stepRangeStart,
      rangeEnd: activeChapterEndIndex,
    });
  }, [
    activeChapterEndIndex,
    activeRole,
    closeTour,
    goToStep,
    isActive,
    mode,
    stepIndex,
    stepRangeEnd,
    stepRangeStart,
    steps,
  ]);

  const prevStep = useCallback(() => {
    if (!isActive || !activeRole || !steps.length) return;
    if (stepIndex <= stepRangeStart) return;
    goToStep(activeRole, stepIndex - 1, {
      mode,
      rangeStart: stepRangeStart,
      rangeEnd: activeChapterEndIndex,
    });
  }, [
    activeChapterEndIndex,
    activeRole,
    goToStep,
    isActive,
    mode,
    stepIndex,
    stepRangeStart,
    steps.length,
  ]);

  const skipTour = useCallback(() => {
    clearActiveTourSession();
    // Only mark full tour as seen when dismissing a full walkthrough;
    // never overwrite full tour state from a "Tour This Page" recap.
    if (activeRole && mode === "full" && activeChapterEndIndex === null) {
      markTourCompleted(activeRole);
    }
    closeTour(false);
  }, [activeChapterEndIndex, activeRole, closeTour, mode]);

  const finishTour = useCallback(() => {
    closeTour(true);
  }, [closeTour]);

  // Restore active cross-route tour session on mount (if present in sessionStorage)
  useEffect(() => {
    if (!role || sessionCheckedRef.current) return undefined;
    sessionCheckedRef.current = true;

    const session = readActiveTourSession();
    if (!session || session.role !== role) return undefined;
    const roleSteps = TOUR_STEPS[session.role];
    if (session.stepIndex < 0 || session.stepIndex >= roleSteps.length) {
      clearActiveTourSession();
      return undefined;
    }

    const raf = window.requestAnimationFrame(() => {
      autoTriggeredRef.current.add(session.role);
      setMode(session.mode ?? "full");
      setActiveRole(session.role);
      setStepIndex(session.stepIndex);
      setRangeStart(session.rangeStart ?? 0);
      setActiveChapterEndIndex(
        session.rangeEnd ?? session.chapterEndIndex ?? null,
      );
      setIsMobile(isMobileViewport(window.innerWidth));
      setIsTransitioning(true);
      setIsMeasuring(true);
      setIsActive(true);
    });

    return () => window.cancelAnimationFrame(raf);
  }, [role]);

  // First-login auto-start on Candidate and Recruiter dashboards
  useEffect(() => {
    if (!role || isActive) return undefined;
    if (!isOnDashboardRoute(pathname, role)) return undefined;
    if (autoTriggeredRef.current.has(role)) return undefined;
    if (readActiveTourSession()?.role === role) return undefined;
    if (isTourCompleted(role)) return undefined;

    const timer = window.setTimeout(() => {
      if (isTourCompleted(role)) return;
      if (readActiveTourSession()?.role === role) return;
      autoTriggeredRef.current.add(role);
      goToStep(role, 0, { mode: "full", rangeStart: 0, rangeEnd: null });
    }, 650);

    return () => window.clearTimeout(timer);
  }, [goToStep, isActive, pathname, role]);

  // Add temporary bottom scroll cushion so elements near page end can scroll comfortably into view
  useEffect(() => {
    if (!isActive || typeof document === "undefined") return undefined;

    const scrollContainer =
      document.querySelector<HTMLElement>("[data-portal] main") ??
      document.querySelector<HTMLElement>("main") ??
      document.body;
    const prevPaddingBottom = scrollContainer.style.paddingBottom;
    scrollContainer.style.paddingBottom = "240px";

    return () => {
      scrollContainer.style.paddingBottom = prevPaddingBottom;
    };
  }, [isActive, pathname]);

  // Transition state machine: wait for route + target (or fallback) + scroll settle, THEN pop in cleanly
  useEffect(() => {
    if (!isActive || !activeStep) return undefined;

    let rafId = 0;
    let rafId2 = 0;
    let followUpRaf = 0;
    let settleTimer = 0;
    let verifyTimer1 = 0;
    let verifyTimer2 = 0;
    let retryTimer = 0;
    let preClickTimer = 0;
    let navTimeout = 0;
    let resizeObserver: ResizeObserver | null = null;
    let cancelled = false;
    let preClickDone = !activeStep.preClickSelector;
    let didPreClick = false;
    let preClickRetryCount = 0;
    let disabledSeenAt = 0;
    let currentTargetSelector = activeStep.selector;

    const updateRectOnly = () => {
      if (cancelled) return;
      setIsMobile(isMobileViewport(window.innerWidth));
      const target = activeElementRef.current;
      if (!target || !document.body.contains(target)) {
        const refound = findVisibleTarget(currentTargetSelector);
        activeElementRef.current = refound;
        if (!refound) {
          setTargetRect(null);
          return;
        }
      }
      if (activeElementRef.current) {
        setTargetRect(
          measureTargetRect(activeElementRef.current, activeStep.padding ?? 6),
        );
      }
    };

    const scheduleRectUpdate = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(updateRectOnly);
    };

    const onRouteReady = routesMatch(pathname, activeStep.route);

    if (!onRouteReady) {
      rafId = window.requestAnimationFrame(() => {
        if (cancelled) return;
        setIsTransitioning(true);
        setIsNavigating(true);
        setTargetRect(null);
        setHasResolvedTarget(false);
        setIsMeasuring(true);
      });

      navTimeout = window.setTimeout(() => {
        if (cancelled) return;
        setIsNavigating(false);
        setIsMeasuring(false);
        setTargetRect(null);
        setHasResolvedTarget(false);
        setIsTransitioning(false);
      }, NAVIGATION_MAX_WAIT_MS);

      return () => {
        cancelled = true;
        if (rafId) window.cancelAnimationFrame(rafId);
        if (navTimeout) window.clearTimeout(navTimeout);
      };
    }

    const mobileNow = isMobileViewport(window.innerWidth);
    if (activeStep.sidebarTarget && mobileNow && window.innerWidth < 1024) {
      sidebarOpenedByTourRef.current = true;
      setMobileSidebarOpen(true);
    } else if (sidebarOpenedByTourRef.current && !activeStep.sidebarTarget) {
      sidebarOpenedByTourRef.current = false;
      setMobileSidebarOpen(false);
    }

    const startedAt = Date.now();
    let targetWaitStartedAt = startedAt;

    const revealAtElement = (found: HTMLElement, matchedSelector: string) => {
      if (cancelled) return;
      currentTargetSelector = matchedSelector;
      activeElementRef.current = found;
      setIsNavigating(false);

      const stepPadding = activeStep.padding ?? 6;
      // Instant scroll across every scrollable ancestor (vertical + horizontal) into safe zone
      ensureTargetVisible(found, stepPadding);

      const reverifyPlacement = () => {
        if (cancelled || !document.body.contains(found)) return;
        const currentRect = measureTargetRect(found, stepPadding);
        if (
          !isPinnedInTopBar(found) &&
          (isTargetOutsideSafeViewport(found, stepPadding) ||
            doesRenderedTooltipOverlapRect(currentRect))
        ) {
          ensureTargetVisible(found, stepPadding);
          setTargetRect(measureTargetRect(found, stepPadding));
          return;
        }
        setTargetRect(currentRect);
      };

      // Re-measure across 2 animation frames + 80ms settle window before popping in
      rafId = window.requestAnimationFrame(() => {
        if (cancelled) return;
        rafId2 = window.requestAnimationFrame(() => {
          if (cancelled) return;
          settleTimer = window.setTimeout(() => {
            if (cancelled) return;
            setIsMobile(isMobileViewport(window.innerWidth));
            setHasResolvedTarget(true);
            setTargetRect(measureTargetRect(found, stepPadding));
            setIsMeasuring(false);
            setIsTransitioning(false);

            // Follow-up frame after tooltip mounts to sync cutout & re-verify after layout/tab shifts
            followUpRaf = window.requestAnimationFrame(scheduleRectUpdate);
            verifyTimer1 = window.setTimeout(reverifyPlacement, 150);
            verifyTimer2 = window.setTimeout(reverifyPlacement, 300);

            if (typeof ResizeObserver !== "undefined") {
              resizeObserver = new ResizeObserver(scheduleRectUpdate);
              resizeObserver.observe(found);
              resizeObserver.observe(document.body);
            }
            window.addEventListener("resize", scheduleRectUpdate, {
              passive: true,
            });
            window.addEventListener("orientationchange", scheduleRectUpdate, {
              passive: true,
            });
            window.addEventListener("scroll", scheduleRectUpdate, {
              passive: true,
              capture: true,
            });
          }, SCROLL_SETTLE_MS);
        });
      });
    };

    const tryLocate = () => {
      if (cancelled) return;
      setIsNavigating(false);

      const now = Date.now();

      // Phase 1: Wait for preClickSelector (e.g. tab button) to mount before clicking
      if (!preClickDone && activeStep.preClickSelector) {
        const trigger = findVisibleTarget(activeStep.preClickSelector);

        if (!trigger) {
          if (now - startedAt < PRE_CLICK_MAX_WAIT_MS) {
            preClickTimer = window.setTimeout(() => {
              rafId = window.requestAnimationFrame(tryLocate);
            }, PRE_CLICK_POLL_INTERVAL_MS);
            return;
          }
          preClickDone = true;
          targetWaitStartedAt = Date.now();
        } else {
          const isAlreadySelected =
            trigger.getAttribute("aria-selected") === "true";
          const isDisabled =
            (trigger instanceof HTMLButtonElement && trigger.disabled) ||
            trigger.getAttribute("aria-disabled") === "true";

          if (isAlreadySelected) {
            preClickDone = true;
            didPreClick = false;
            targetWaitStartedAt = Date.now();
          } else if (isDisabled) {
            if (!disabledSeenAt) disabledSeenAt = now;
            if (
              now - disabledSeenAt < PRE_CLICK_DISABLED_GRACE_MS &&
              now - startedAt < PRE_CLICK_MAX_WAIT_MS
            ) {
              preClickTimer = window.setTimeout(() => {
                rafId = window.requestAnimationFrame(tryLocate);
              }, PRE_CLICK_POLL_INTERVAL_MS);
              return;
            }
            preClickDone = true;
            didPreClick = false;
            targetWaitStartedAt = Date.now();
          } else {
            trigger.click();
            preClickDone = true;
            didPreClick = true;
            targetWaitStartedAt = Date.now();
            preClickTimer = window.setTimeout(() => {
              rafId = window.requestAnimationFrame(tryLocate);
            }, POST_CLICK_POLL_INTERVAL_MS);
            return;
          }
        }
      }

      // Phase 2: Poll until target selector is mounted and visible
      const targetElapsed = Date.now() - targetWaitStartedAt;
      const primary = findVisibleTarget(activeStep.selector);
      if (primary) {
        revealAtElement(primary, activeStep.selector);
        return;
      }

      // Retry pre-click once if a click during hydration didn't switch aria-selected
      if (
        didPreClick &&
        activeStep.preClickSelector &&
        preClickRetryCount === 0 &&
        targetElapsed >= POST_CLICK_RECLICK_DELAY_MS
      ) {
        const retryTrigger = findVisibleTarget(activeStep.preClickSelector);
        if (retryTrigger) {
          const retryDisabled =
            (retryTrigger instanceof HTMLButtonElement &&
              retryTrigger.disabled) ||
            retryTrigger.getAttribute("aria-disabled") === "true";
          const retrySelected =
            retryTrigger.getAttribute("aria-selected") === "true";
          if (!retryDisabled && !retrySelected) {
            retryTrigger.click();
            preClickRetryCount = 1;
          }
        }
      }

      const maxWait = didPreClick ? POST_CLICK_MAX_WAIT_MS : TARGET_MAX_WAIT_MS;
      const pollInterval = didPreClick
        ? POST_CLICK_POLL_INTERVAL_MS
        : TARGET_RETRY_INTERVAL_MS;

      if (
        !didPreClick &&
        activeStep.fallbackSelector &&
        targetElapsed >= FALLBACK_DELAY_MS
      ) {
        const fallback = findVisibleTarget(activeStep.fallbackSelector);
        if (fallback) {
          revealAtElement(fallback, activeStep.fallbackSelector);
          return;
        }
      }

      if (targetElapsed < maxWait) {
        retryTimer = window.setTimeout(() => {
          rafId = window.requestAnimationFrame(tryLocate);
        }, pollInterval);
        return;
      }

      if (activeStep.fallbackSelector) {
        const finalFallback = findVisibleTarget(activeStep.fallbackSelector);
        if (finalFallback) {
          revealAtElement(finalFallback, activeStep.fallbackSelector);
          return;
        }
      }

      // Safe fallback: pop in as a centered modal card
      activeElementRef.current = null;
      setHasResolvedTarget(false);
      setTargetRect(null);
      setIsMeasuring(false);
      setIsTransitioning(false);
    };

    rafId = window.requestAnimationFrame(tryLocate);

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (rafId2) window.cancelAnimationFrame(rafId2);
      if (followUpRaf) window.cancelAnimationFrame(followUpRaf);
      if (settleTimer) window.clearTimeout(settleTimer);
      if (verifyTimer1) window.clearTimeout(verifyTimer1);
      if (verifyTimer2) window.clearTimeout(verifyTimer2);
      if (retryTimer) window.clearTimeout(retryTimer);
      if (preClickTimer) window.clearTimeout(preClickTimer);
      if (navTimeout) window.clearTimeout(navTimeout);
      resizeObserver?.disconnect();
      window.removeEventListener("resize", scheduleRectUpdate);
      window.removeEventListener("orientationchange", scheduleRectUpdate);
      window.removeEventListener("scroll", scheduleRectUpdate, true);
    };
  }, [activeStep, isActive, pathname]);

  // Keyboard navigation while tour is active
  useEffect(() => {
    if (!isActive || isTransitioning) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        skipTour();
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        nextStep();
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        prevStep();
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        if (stepIndex >= stepRangeEnd) {
          finishTour();
        } else {
          nextStep();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [
    finishTour,
    isActive,
    isTransitioning,
    nextStep,
    prevStep,
    skipTour,
    stepIndex,
    stepRangeEnd,
  ]);

  const value = useMemo<TourContextValue>(
    () => ({
      isActive,
      mode,
      role: activeRole,
      availableRole: role,
      stepIndex,
      steps,
      totalSteps: steps.length,
      activeStep,
      targetRect,
      isMobile,
      isMeasuring,
      isNavigating,
      isTransitioning,
      chapters,
      completedChapters,
      activeChapterEndIndex,
      pages,
      currentPageGuide,
      completedPages,
      startTour,
      startPageTour,
      startChapter,
      jumpToStep,
      nextStep,
      prevStep,
      skipTour,
      finishTour,
      replayTour,
      resetTourProgress,
    }),
    [
      activeChapterEndIndex,
      activeRole,
      activeStep,
      chapters,
      completedChapters,
      completedPages,
      currentPageGuide,
      finishTour,
      isActive,
      isMeasuring,
      isMobile,
      isNavigating,
      isTransitioning,
      jumpToStep,
      mode,
      nextStep,
      pages,
      prevStep,
      replayTour,
      resetTourProgress,
      role,
      skipTour,
      startChapter,
      startPageTour,
      startTour,
      stepIndex,
      steps,
      targetRect,
    ],
  );

  return (
    <TourContext.Provider value={value}>
      {children}
      <TourOverlay
        isActive={isActive}
        isTransitioning={isTransitioning}
        stepKey={activeStep?.id}
        targetRect={targetRect}
      />
      <TourTooltip
        hasTarget={hasResolvedTarget}
        isActive={isActive}
        isMobile={isMobile}
        isTransitioning={isTransitioning}
        mode={mode}
        onFinish={finishTour}
        onJumpToStep={jumpToStep}
        onNext={nextStep}
        onPrev={prevStep}
        onSkip={skipTour}
        step={activeStep}
        stepIndex={stepIndex}
        stepRangeEnd={stepRangeEnd}
        stepRangeStart={stepRangeStart}
        targetRect={targetRect}
        totalSteps={steps.length}
      />
      {enableReplayTools && (
        <TourReplayHost currentPathname={pathname} tour={value} />
      )}
    </TourContext.Provider>
  );
}

export function useTour(): TourContextValue {
  const ctx = useContext(TourContext);
  if (!ctx) {
    throw new Error("useTour must be used within a TourProvider");
  }
  return ctx;
}
