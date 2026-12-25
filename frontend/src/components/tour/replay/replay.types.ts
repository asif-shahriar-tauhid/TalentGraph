import type { TourChapter, TourContextValue, TourRole } from "../tour.types";

export type TourReplayStatus = "completed" | "current" | "remaining";

export type TourReplayStatusFilter =
  | "all"
  | "current-page"
  | "remaining"
  | "completed";

export interface TourReplayStepItem {
  index: number;
  id: string;
  title: string;
  description: string;
  pageName: string;
  route: string;
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string;
  badge?: string;
  tip?: string;
  hasPreClick: boolean;
  isCurrentPage: boolean;
  status: TourReplayStatus;
  searchText: string;
}

export interface TourReplayFilterState {
  query: string;
  status: TourReplayStatusFilter;
  chapterId: string;
}

export interface TourReplayProgressSummary {
  totalSteps: number;
  completedSteps: number;
  remainingSteps: number;
  percentComplete: number;
  completedPagesCount: number;
  totalPagesCount: number;
  currentPageStepsCount: number;
}

export type TourShortcutCategory =
  | "Tour Navigation"
  | "Replay & Guide"
  | "Accessibility";

export interface TourShortcutItem {
  id: string;
  keys: readonly string[];
  action: string;
  description: string;
  category: TourShortcutCategory;
}

export interface TourReplayDrawerProps {
  isOpen: boolean;
  role: TourRole;
  steps: readonly TourReplayStepItem[];
  chapters: readonly TourChapter[];
  progress: TourReplayProgressSummary;
  onClose: () => void;
  onReplayStep: (step: TourReplayStepItem) => void;
  onStartFullTour: () => void;
  onResetProgress: () => void;
  onOpenShortcuts: () => void;
}

export interface TourShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenReplayDrawer?: () => void;
  shortcuts?: readonly TourShortcutItem[];
}

export interface TourReplayHostProps {
  tour: TourContextValue;
  currentPathname: string;
  enableHotkeys?: boolean;
}
