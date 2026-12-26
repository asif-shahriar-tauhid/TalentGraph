import type { TourMode, TourRole, TourSessionState } from "./tour.types";

const STORAGE_KEYS: Record<TourRole, string> = {
  candidate: "tg_tour_completed_v1_candidate",
  recruiter: "tg_tour_completed_v1_recruiter",
};

const CHAPTER_STORAGE_KEYS: Record<TourRole, string> = {
  candidate: "tg_tour_chapters_v1_candidate",
  recruiter: "tg_tour_chapters_v1_recruiter",
};

const PAGE_STORAGE_KEYS: Record<TourRole, string> = {
  candidate: "tg_tour_pages_v1_candidate",
  recruiter: "tg_tour_pages_v1_recruiter",
};

const ACTIVE_SESSION_KEY = "tg_tour_active_session_v1";

const isBrowser = () => typeof window !== "undefined";

function readStringArray(key: string): string[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

function writeStringArray(key: string, values: string[]): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

export function getTourStorageKey(role: TourRole): string {
  return STORAGE_KEYS[role];
}

export function isTourCompleted(role: TourRole): boolean {
  if (!isBrowser()) return false;
  try {
    return window.localStorage.getItem(STORAGE_KEYS[role]) === "true";
  } catch {
    return false;
  }
}

export function markTourCompleted(role: TourRole): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(STORAGE_KEYS[role], "true");
  } catch {
    // Ignore storage errors
  }
}

export function getCompletedChapters(role: TourRole): string[] {
  return readStringArray(CHAPTER_STORAGE_KEYS[role]);
}

export function markChapterCompleted(
  role: TourRole,
  chapterId: string,
): string[] {
  const existing = getCompletedChapters(role);
  if (existing.includes(chapterId)) return existing;
  const next = [...existing, chapterId];
  writeStringArray(CHAPTER_STORAGE_KEYS[role], next);
  return next;
}

export function markAllChaptersCompleted(
  role: TourRole,
  chapterIds: string[],
): string[] {
  const unique = Array.from(new Set([...getCompletedChapters(role), ...chapterIds]));
  writeStringArray(CHAPTER_STORAGE_KEYS[role], unique);
  return unique;
}

export function clearCompletedChapters(role: TourRole): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(CHAPTER_STORAGE_KEYS[role]);
  } catch {
    // Ignore storage errors
  }
}

export function getCompletedPages(role: TourRole): string[] {
  return readStringArray(PAGE_STORAGE_KEYS[role]);
}

export function markPageCompleted(role: TourRole, route: string): string[] {
  const existing = getCompletedPages(role);
  if (existing.includes(route)) return existing;
  const next = [...existing, route];
  writeStringArray(PAGE_STORAGE_KEYS[role], next);
  return next;
}

export function markAllPagesCompleted(
  role: TourRole,
  routes: string[],
): string[] {
  const unique = Array.from(new Set([...getCompletedPages(role), ...routes]));
  writeStringArray(PAGE_STORAGE_KEYS[role], unique);
  return unique;
}

export function clearCompletedPages(role: TourRole): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(PAGE_STORAGE_KEYS[role]);
  } catch {
    // Ignore storage errors
  }
}

export function resetTour(role: TourRole): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(STORAGE_KEYS[role]);
    window.localStorage.removeItem(CHAPTER_STORAGE_KEYS[role]);
    window.localStorage.removeItem(PAGE_STORAGE_KEYS[role]);
  } catch {
    // Ignore storage errors
  }
}

export function resetAllTours(): void {
  resetTour("candidate");
  resetTour("recruiter");
}

export function readActiveTourSession(): TourSessionState | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("role" in parsed) ||
      !("stepIndex" in parsed)
    ) {
      return null;
    }
    const { role, stepIndex, mode, rangeStart, rangeEnd, chapterEndIndex } =
      parsed as {
        role: unknown;
        stepIndex: unknown;
        mode?: unknown;
        rangeStart?: unknown;
        rangeEnd?: unknown;
        chapterEndIndex?: unknown;
      };
    if (
      (role === "candidate" || role === "recruiter") &&
      typeof stepIndex === "number" &&
      Number.isInteger(stepIndex) &&
      stepIndex >= 0
    ) {
      const resolvedMode: TourMode = mode === "page" ? "page" : "full";
      const resolvedRangeEnd =
        typeof rangeEnd === "number" && Number.isInteger(rangeEnd)
          ? rangeEnd
          : typeof chapterEndIndex === "number" &&
              Number.isInteger(chapterEndIndex)
            ? chapterEndIndex
            : null;
      return {
        role,
        stepIndex,
        mode: resolvedMode,
        rangeStart:
          typeof rangeStart === "number" &&
          Number.isInteger(rangeStart) &&
          rangeStart >= 0
            ? rangeStart
            : 0,
        rangeEnd: resolvedRangeEnd,
        chapterEndIndex: resolvedRangeEnd,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeActiveTourSession(
  role: TourRole,
  stepIndex: number,
  options?: {
    mode?: TourMode;
    rangeStart?: number;
    rangeEnd?: number | null;
  },
): void {
  if (!isBrowser()) return;
  try {
    const payload: TourSessionState = {
      role,
      stepIndex,
      mode: options?.mode ?? "full",
      rangeStart: options?.rangeStart ?? 0,
      rangeEnd: options?.rangeEnd ?? null,
      chapterEndIndex: options?.rangeEnd ?? null,
    };
    window.sessionStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
}

export function clearActiveTourSession(): void {
  if (!isBrowser()) return;
  try {
    window.sessionStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}
