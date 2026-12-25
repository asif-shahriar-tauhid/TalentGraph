import { normalizeTourPath, TOUR_STEPS } from "../tour.steps";
import type { TourRole } from "../tour.types";
import type {
  TourReplayFilterState,
  TourReplayProgressSummary,
  TourReplayStatus,
  TourReplayStepItem,
  TourShortcutItem,
} from "./replay.types";

export interface BuildReplayStepsParams {
  role: TourRole;
  completedPages: readonly string[];
  completedChapters: readonly string[];
  currentPathname: string;
  activeStepId?: string | null;
}

export function buildReplaySteps({
  role,
  completedPages,
  completedChapters,
  currentPathname,
  activeStepId = null,
}: BuildReplayStepsParams): TourReplayStepItem[] {
  const normalizedCurrent = normalizeTourPath(currentPathname);
  const completedPageSet = new Set(completedPages.map(normalizeTourPath));
  const completedChapterSet = new Set(completedChapters);

  return TOUR_STEPS[role].map((step, index) => {
    const normalizedRoute = normalizeTourPath(step.route);
    const isCompleted =
      completedPageSet.has(normalizedRoute) ||
      completedChapterSet.has(step.chapterId);
    const status: TourReplayStatus =
      activeStepId && step.id === activeStepId
        ? "current"
        : isCompleted
          ? "completed"
          : "remaining";

    const searchText = [
      step.title,
      step.description,
      step.pageName,
      step.chapterTitle,
      step.route,
      step.badge ?? "",
      step.tip ?? "",
    ]
      .join(" ")
      .toLowerCase();

    return {
      index,
      id: step.id,
      title: step.title,
      description: step.description,
      pageName: step.pageName,
      route: step.route,
      chapterId: step.chapterId,
      chapterNumber: step.chapterNumber,
      chapterTitle: step.chapterTitle,
      badge: step.badge,
      tip: step.tip,
      hasPreClick: Boolean(step.preClickSelector),
      isCurrentPage: normalizedRoute === normalizedCurrent,
      status,
      searchText,
    };
  });
}

export function filterReplaySteps(
  items: readonly TourReplayStepItem[],
  filter: TourReplayFilterState,
): TourReplayStepItem[] {
  const normalizedQuery = filter.query.trim().toLowerCase();

  return items.filter((item) => {
    if (filter.chapterId !== "all" && item.chapterId !== filter.chapterId) {
      return false;
    }

    if (filter.status === "current-page" && !item.isCurrentPage) {
      return false;
    }
    if (filter.status === "remaining" && item.status !== "remaining") {
      return false;
    }
    if (filter.status === "completed" && item.status !== "completed") {
      return false;
    }

    if (normalizedQuery && !item.searchText.includes(normalizedQuery)) {
      return false;
    }

    return true;
  });
}

export function computeReplayProgress(
  items: readonly TourReplayStepItem[],
  completedPages: readonly string[],
  totalPagesCount: number,
): TourReplayProgressSummary {
  const totalSteps = items.length;
  const completedSteps = items.filter((item) => item.status === "completed").length;
  const remainingSteps = Math.max(0, totalSteps - completedSteps);
  const percentComplete =
    totalSteps === 0 ? 0 : Math.round((completedSteps / totalSteps) * 100);
  const currentPageStepsCount = items.filter((item) => item.isCurrentPage).length;

  return {
    totalSteps,
    completedSteps,
    remainingSteps,
    percentComplete,
    completedPagesCount: Math.min(completedPages.length, totalPagesCount),
    totalPagesCount,
    currentPageStepsCount,
  };
}

export const TOUR_KEYBOARD_SHORTCUTS: readonly TourShortcutItem[] = [
  {
    id: "next-step",
    keys: ["→"],
    action: "Next tour step",
    description: "Advance to the next step while a tour is active (Enter also advances).",
    category: "Tour Navigation",
  },
  {
    id: "enter-step",
    keys: ["Enter"],
    action: "Continue / finish",
    description: "Proceed to the next step or finish on the final step.",
    category: "Tour Navigation",
  },
  {
    id: "prev-step",
    keys: ["←"],
    action: "Previous tour step",
    description: "Return to the previous step in the active walkthrough.",
    category: "Tour Navigation",
  },
  {
    id: "escape-close",
    keys: ["Esc"],
    action: "Dismiss overlay",
    description: "Close the active tour, Replay Drawer, or Keyboard Shortcuts modal.",
    category: "Tour Navigation",
  },
  {
    id: "open-replay",
    keys: ["Alt", "Shift", "T"],
    action: "Open Tour Replay Library",
    description: "Search, filter, and replay any step across your portal.",
    category: "Replay & Guide",
  },
  {
    id: "open-shortcuts",
    keys: ["?"],
    action: "Open Keyboard Shortcuts",
    description: "Display this reference dialog. Paused while typing in inputs.",
    category: "Replay & Guide",
  },
  {
    id: "reduced-motion",
    keys: ["System"],
    action: "Reduced motion support",
    description:
      "Honors prefers-reduced-motion to disable drawer and modal slide/pop animations.",
    category: "Accessibility",
  },
];

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === "undefined") {
    return false;
  }
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tagName = target.tagName.toUpperCase();
  if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT") {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  return Boolean(target.closest('[contenteditable="true"]'));
}
