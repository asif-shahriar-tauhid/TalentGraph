export type TourRole = "candidate" | "recruiter";

export type TourMode = "full" | "page";

export type TourPlacement = "top" | "bottom" | "left" | "right" | "auto";

export type ResolvedPlacement =
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "bottom-sheet"
  | "top-sheet"
  | "center";

export interface TourStep {
  id: string;
  selector: string;
  preClickSelector?: string;
  fallbackSelector?: string;
  route: string;
  pageName: string;
  sidebarTarget?: boolean;
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string;
  title: string;
  description: string;
  tip?: string;
  placement?: TourPlacement;
  badge?: string;
  shortcutHint?: string;
  padding?: number;
}

export interface TourChapter {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  startIndex: number;
  endIndex: number;
  stepCount: number;
  route: string;
}

export interface TourPageGuide {
  route: string;
  pageName: string;
  stepCount: number;
  startIndex: number;
  endIndex: number;
  chapterTitle: string;
}

export interface TourSessionState {
  role: TourRole;
  stepIndex: number;
  mode?: TourMode;
  rangeStart?: number;
  rangeEnd?: number | null;
  chapterEndIndex?: number | null;
}

export interface TourRect {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

export interface TourTooltipPosition {
  placement: ResolvedPlacement;
  top: number;
  left: number;
  width: number;
  arrowOffset: number;
}

export interface TourState {
  isActive: boolean;
  mode: TourMode;
  role: TourRole | null;
  stepIndex: number;
  steps: TourStep[];
  activeStep: TourStep | null;
  targetRect: TourRect | null;
  isMobile: boolean;
  isMeasuring: boolean;
  isNavigating: boolean;
  isTransitioning: boolean;
  chapters: TourChapter[];
  completedChapters: string[];
  activeChapterEndIndex: number | null;
  pages: TourPageGuide[];
  currentPageGuide: TourPageGuide | null;
  completedPages: string[];
}

export interface TourContextValue extends TourState {
  availableRole: TourRole | null;
  totalSteps: number;
  startTour: (role?: TourRole) => void;
  startPageTour: (targetPath?: string) => void;
  startChapter: (chapterId: string) => void;
  jumpToStep: (index: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  skipTour: () => void;
  finishTour: () => void;
  replayTour: () => void;
  resetTourProgress: () => void;
}
