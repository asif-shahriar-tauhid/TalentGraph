import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearActiveTourSession,
  clearCompletedChapters,
  clearCompletedPages,
  getCompletedChapters,
  getCompletedPages,
  getTourStorageKey,
  isTourCompleted,
  markAllChaptersCompleted,
  markAllPagesCompleted,
  markChapterCompleted,
  markPageCompleted,
  markTourCompleted,
  readActiveTourSession,
  resetAllTours,
  resetTour,
  writeActiveTourSession,
} from "@/components/tour/tour.storage";

describe("tour.storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  describe("tour completion keys and role separation", () => {
    it("uses distinct versioned storage keys per role", () => {
      expect(getTourStorageKey("candidate")).toBe("tg_tour_completed_v1_candidate");
      expect(getTourStorageKey("recruiter")).toBe("tg_tour_completed_v1_recruiter");
      expect(getTourStorageKey("candidate")).not.toBe(getTourStorageKey("recruiter"));
    });

    it("tracks completion independently for candidate and recruiter", () => {
      expect(isTourCompleted("candidate")).toBe(false);
      expect(isTourCompleted("recruiter")).toBe(false);

      markTourCompleted("candidate");
      expect(isTourCompleted("candidate")).toBe(true);
      expect(isTourCompleted("recruiter")).toBe(false);

      markTourCompleted("recruiter");
      expect(isTourCompleted("recruiter")).toBe(true);

      resetTour("candidate");
      expect(isTourCompleted("candidate")).toBe(false);
      expect(isTourCompleted("recruiter")).toBe(true);
    });

    it("resetAllTours clears completion, chapters, and pages for both roles", () => {
      markTourCompleted("candidate");
      markTourCompleted("recruiter");
      markChapterCompleted("candidate", "ch-workspace");
      markChapterCompleted("recruiter", "ch-desk");
      markPageCompleted("candidate", "/candidate/dashboard");
      markPageCompleted("recruiter", "/recruiter/dashboard");

      resetAllTours();

      expect(isTourCompleted("candidate")).toBe(false);
      expect(isTourCompleted("recruiter")).toBe(false);
      expect(getCompletedChapters("candidate")).toEqual([]);
      expect(getCompletedChapters("recruiter")).toEqual([]);
      expect(getCompletedPages("candidate")).toEqual([]);
      expect(getCompletedPages("recruiter")).toEqual([]);
    });

    it("only returns true when stored completion value is strictly 'true'", () => {
      window.localStorage.setItem(getTourStorageKey("candidate"), "yes");
      expect(isTourCompleted("candidate")).toBe(false);
      window.localStorage.setItem(getTourStorageKey("candidate"), "false");
      expect(isTourCompleted("candidate")).toBe(false);
    });
  });

  describe("chapter completion tracking", () => {
    it("marks and deduplicates completed chapters per role", () => {
      expect(getCompletedChapters("candidate")).toEqual([]);

      const first = markChapterCompleted("candidate", "ch-workspace");
      expect(first).toEqual(["ch-workspace"]);

      const duplicate = markChapterCompleted("candidate", "ch-workspace");
      expect(duplicate).toEqual(["ch-workspace"]);

      const second = markChapterCompleted("candidate", "ch-skillgraph");
      expect(second).toEqual(["ch-workspace", "ch-skillgraph"]);
      expect(getCompletedChapters("recruiter")).toEqual([]);
    });

    it("markAllChaptersCompleted merges unique IDs and clearCompletedChapters empties them", () => {
      markChapterCompleted("recruiter", "ch-desk");
      const merged = markAllChaptersCompleted("recruiter", [
        "ch-desk",
        "ch-company",
        "ch-applicants",
      ]);
      expect(merged).toEqual(["ch-desk", "ch-company", "ch-applicants"]);
      expect(getCompletedChapters("recruiter")).toEqual(merged);

      clearCompletedChapters("recruiter");
      expect(getCompletedChapters("recruiter")).toEqual([]);
    });

    it("filters out corrupted JSON or non-string array entries safely", () => {
      window.localStorage.setItem("tg_tour_chapters_v1_candidate", "{broken-json");
      expect(getCompletedChapters("candidate")).toEqual([]);

      window.localStorage.setItem(
        "tg_tour_chapters_v1_candidate",
        JSON.stringify({ not: "an array" }),
      );
      expect(getCompletedChapters("candidate")).toEqual([]);

      window.localStorage.setItem(
        "tg_tour_chapters_v1_candidate",
        JSON.stringify(["ch-workspace", 42, null, "ch-jobs"]),
      );
      expect(getCompletedChapters("candidate")).toEqual(["ch-workspace", "ch-jobs"]);
    });
  });

  describe("page completion tracking", () => {
    it("marks, deduplicates, merges, and clears completed pages", () => {
      expect(markPageCompleted("candidate", "/candidate/dashboard")).toEqual([
        "/candidate/dashboard",
      ]);
      expect(markPageCompleted("candidate", "/candidate/dashboard")).toEqual([
        "/candidate/dashboard",
      ]);
      expect(
        markAllPagesCompleted("candidate", [
          "/candidate/dashboard",
          "/candidate/profile",
          "/candidate/cv-builder",
        ]),
      ).toEqual([
        "/candidate/dashboard",
        "/candidate/profile",
        "/candidate/cv-builder",
      ]);

      expect(getCompletedPages("recruiter")).toEqual([]);
      clearCompletedPages("candidate");
      expect(getCompletedPages("candidate")).toEqual([]);
    });
  });

  describe("active session persistence", () => {
    it("round-trips full and page tour sessions via sessionStorage", () => {
      expect(readActiveTourSession()).toBeNull();

      writeActiveTourSession("candidate", 4, {
        mode: "full",
        rangeStart: 0,
        rangeEnd: null,
      });
      expect(readActiveTourSession()).toEqual({
        role: "candidate",
        stepIndex: 4,
        mode: "full",
        rangeStart: 0,
        rangeEnd: null,
        chapterEndIndex: null,
      });

      writeActiveTourSession("recruiter", 7, {
        mode: "page",
        rangeStart: 5,
        rangeEnd: 9,
      });
      expect(readActiveTourSession()).toEqual({
        role: "recruiter",
        stepIndex: 7,
        mode: "page",
        rangeStart: 5,
        rangeEnd: 9,
        chapterEndIndex: 9,
      });

      clearActiveTourSession();
      expect(readActiveTourSession()).toBeNull();
    });

    it("falls back safely for corrupted or invalid session payloads", () => {
      window.sessionStorage.setItem("tg_tour_active_session_v1", "not-json");
      expect(readActiveTourSession()).toBeNull();

      window.sessionStorage.setItem(
        "tg_tour_active_session_v1",
        JSON.stringify({ role: "admin", stepIndex: 0 }),
      );
      expect(readActiveTourSession()).toBeNull();

      window.sessionStorage.setItem(
        "tg_tour_active_session_v1",
        JSON.stringify({ role: "candidate", stepIndex: -1 }),
      );
      expect(readActiveTourSession()).toBeNull();

      window.sessionStorage.setItem(
        "tg_tour_active_session_v1",
        JSON.stringify({ role: "candidate", stepIndex: 1.5 }),
      );
      expect(readActiveTourSession()).toBeNull();

      window.sessionStorage.setItem(
        "tg_tour_active_session_v1",
        JSON.stringify({ role: "candidate" }),
      );
      expect(readActiveTourSession()).toBeNull();
    });

    it("preserves legacy chapterEndIndex field when rangeEnd is omitted", () => {
      window.sessionStorage.setItem(
        "tg_tour_active_session_v1",
        JSON.stringify({
          role: "recruiter",
          stepIndex: 3,
          chapterEndIndex: 6,
          rangeStart: -5,
        }),
      );
      expect(readActiveTourSession()).toEqual({
        role: "recruiter",
        stepIndex: 3,
        mode: "full",
        rangeStart: 0,
        rangeEnd: 6,
        chapterEndIndex: 6,
      });
    });
  });

  describe("storage error resilience", () => {
    it("does not throw when localStorage or sessionStorage methods throw", () => {
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("Quota/security error");
      });
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("Quota/security error");
      });
      vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
        throw new Error("Quota/security error");
      });

      expect(isTourCompleted("candidate")).toBe(false);
      expect(() => markTourCompleted("candidate")).not.toThrow();
      expect(getCompletedChapters("candidate")).toEqual([]);
      expect(() => markChapterCompleted("candidate", "ch-1")).not.toThrow();
      expect(getCompletedPages("candidate")).toEqual([]);
      expect(() => markPageCompleted("candidate", "/candidate/dashboard")).not.toThrow();
      expect(() => resetTour("candidate")).not.toThrow();
      expect(readActiveTourSession()).toBeNull();
      expect(() => writeActiveTourSession("candidate", 0)).not.toThrow();
      expect(() => clearActiveTourSession()).not.toThrow();
    });
  });
});
