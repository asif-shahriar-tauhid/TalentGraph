import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeTooltipPosition,
  doesRenderedTooltipOverlapRect,
  ensureTargetVisible,
  findVisibleTarget,
  getTopNavbarBottom,
  isMobileViewport,
  isPinnedInTopBar,
  isTargetOutsideSafeViewport,
  measureTargetRect,
} from "@/components/tour/tour.geometry";
import type { TourRect } from "@/components/tour/tour.types";

function setViewport(width: number, height: number): void {
  Object.defineProperty(window, "innerWidth", {
    writable: true,
    configurable: true,
    value: width,
  });
  Object.defineProperty(window, "innerHeight", {
    writable: true,
    configurable: true,
    value: height,
  });
}

function mockRect(
  el: HTMLElement,
  rect: { top: number; left: number; width: number; height: number },
): void {
  const domRect: DOMRect = {
    x: rect.left,
    y: rect.top,
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    toJSON: () => ({}),
  };
  vi.spyOn(el, "getBoundingClientRect").mockReturnValue(domRect);
}

function makeTourRect(
  left: number,
  top: number,
  width: number,
  height: number,
): TourRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  };
}

describe("tour.geometry", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    setViewport(1440, 900);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  describe("isMobileViewport", () => {
    it("classifies mobile vs desktop around the 768px breakpoint", () => {
      expect(isMobileViewport(360)).toBe(true);
      expect(isMobileViewport(767)).toBe(true);
      expect(isMobileViewport(768)).toBe(false);
      expect(isMobileViewport(1440)).toBe(false);
    });
  });

  describe("getTopNavbarBottom", () => {
    it("falls back to 64 when no sticky/fixed header exists", () => {
      expect(getTopNavbarBottom()).toBe(64);
    });

    it("measures rendered sticky header height accurately", () => {
      const header = document.createElement("header");
      header.className = "sticky";
      document.body.appendChild(header);
      mockRect(header, { top: 0, left: 0, width: 1440, height: 56 });

      expect(getTopNavbarBottom()).toBe(56);
    });
  });

  describe("isPinnedInTopBar", () => {
    it("returns true for a sticky top-bar element outside <main>", () => {
      const topBar = document.createElement("div");
      topBar.style.position = "sticky";
      const btn = document.createElement("button");
      topBar.appendChild(btn);
      document.body.appendChild(topBar);

      mockRect(topBar, { top: 0, left: 0, width: 1440, height: 56 });
      mockRect(btn, { top: 10, left: 1300, width: 36, height: 36 });

      expect(isPinnedInTopBar(btn)).toBe(true);
    });

    it("returns false for a sticky toolbar button inside <main>", () => {
      const main = document.createElement("main");
      const stickyBar = document.createElement("div");
      stickyBar.style.position = "sticky";
      const btn = document.createElement("button");
      stickyBar.appendChild(btn);
      main.appendChild(stickyBar);
      document.body.appendChild(main);

      mockRect(stickyBar, { top: 8, left: 20, width: 1000, height: 60 });
      mockRect(btn, { top: 16, left: 800, width: 140, height: 36 });

      expect(isPinnedInTopBar(btn)).toBe(false);
    });
  });

  describe("measureTargetRect", () => {
    it("clamps wide elements cleanly inside [8, vw - 8] on 360px mobile", () => {
      setViewport(360, 740);
      const header = document.createElement("header");
      header.className = "sticky";
      document.body.appendChild(header);
      mockRect(header, { top: 0, left: 0, width: 360, height: 56 });

      const main = document.createElement("main");
      const wideCard = document.createElement("div");
      main.appendChild(wideCard);
      document.body.appendChild(main);
      mockRect(wideCard, { top: 180, left: -10, width: 420, height: 120 });

      const measured = measureTargetRect(wideCard, 6);
      expect(measured).not.toBeNull();
      expect(measured?.left).toBe(8);
      expect(measured?.right).toBe(352);
      expect(measured?.width).toBe(344);
    });

    it("clips top edge below sticky navbar bottom + 8", () => {
      const header = document.createElement("header");
      header.className = "sticky";
      document.body.appendChild(header);
      mockRect(header, { top: 0, left: 0, width: 1440, height: 60 });

      const main = document.createElement("main");
      const card = document.createElement("div");
      main.appendChild(card);
      document.body.appendChild(main);
      mockRect(card, { top: 40, left: 100, width: 240, height: 120 });

      const measured = measureTargetRect(card, 6);
      expect(measured).not.toBeNull();
      expect(measured?.top).toBe(68);
      expect(measured?.bottom).toBe(166);
    });

    it("returns null when target is hidden behind top navbar or off-screen", () => {
      const header = document.createElement("header");
      header.className = "sticky";
      document.body.appendChild(header);
      mockRect(header, { top: 0, left: 0, width: 1440, height: 64 });

      const main = document.createElement("main");
      const buried = document.createElement("div");
      main.appendChild(buried);
      document.body.appendChild(main);
      mockRect(buried, { top: 10, left: 100, width: 200, height: 48 });

      expect(measureTargetRect(buried, 6)).toBeNull();

      mockRect(buried, { top: 960, left: 100, width: 200, height: 48 });
      expect(measureTargetRect(buried, 6)).toBeNull();
    });

    it("preserves rects for elements genuinely pinned in the top navbar", () => {
      const topBar = document.createElement("header");
      topBar.style.position = "sticky";
      const iconBtn = document.createElement("button");
      topBar.appendChild(iconBtn);
      document.body.appendChild(topBar);
      mockRect(topBar, { top: 0, left: 0, width: 1440, height: 56 });
      mockRect(iconBtn, { top: 12, left: 1320, width: 36, height: 36 });

      const measured = measureTargetRect(iconBtn, 6);
      expect(measured).not.toBeNull();
      expect(measured?.top).toBe(8);
      expect(measured?.bottom).toBe(54);
    });
  });

  describe("computeTooltipPosition", () => {
    it("places mobile sheet at bottom when target is near the top", () => {
      const pos = computeTooltipPosition({
        targetRect: makeTourRect(20, 100, 320, 60),
        tooltipWidth: 360,
        tooltipHeight: 240,
        viewportWidth: 360,
        viewportHeight: 740,
        headerBottom: 56,
      });

      expect(pos.placement).toBe("bottom-sheet");
    });

    it("auto-flips mobile sheet to top just below header when bottom sheet would overlap", () => {
      const pos = computeTooltipPosition({
        targetRect: makeTourRect(20, 620, 320, 60),
        tooltipWidth: 390,
        tooltipHeight: 240,
        viewportWidth: 390,
        viewportHeight: 844,
        headerBottom: 56,
      });

      expect(pos.placement).toBe("top-sheet");
      expect(pos.top).toBe(64);
    });

    it("avoids collision with targetRect across desktop placements", () => {
      const targetRect = makeTourRect(540, 420, 260, 80);
      const tooltipWidth = 360;
      const tooltipHeight = 220;
      const pos = computeTooltipPosition({
        targetRect,
        tooltipWidth,
        tooltipHeight,
        preferredPlacement: "bottom",
        viewportWidth: 1440,
        viewportHeight: 900,
        headerBottom: 56,
      });

      expect(["bottom", "top", "left", "right"]).toContain(pos.placement);
      expect(pos.left).toBeGreaterThanOrEqual(12);
      expect(pos.left + tooltipWidth).toBeLessThanOrEqual(1428);
      expect(pos.top).toBeGreaterThanOrEqual(64);
      expect(pos.top + tooltipHeight).toBeLessThanOrEqual(888);

      const overlaps =
        pos.left < targetRect.right &&
        pos.left + tooltipWidth > targetRect.left &&
        pos.top < targetRect.bottom &&
        pos.top + tooltipHeight > targetRect.top;
      expect(overlaps).toBe(false);
    });

    it("never overlaps targetRect when preferred bottom space is blocked on desktop", () => {
      const targetRect = makeTourRect(500, 790, 280, 60);
      const tooltipWidth = 360;
      const tooltipHeight = 240;
      const pos = computeTooltipPosition({
        targetRect,
        tooltipWidth,
        tooltipHeight,
        preferredPlacement: "bottom",
        viewportWidth: 1440,
        viewportHeight: 900,
        headerBottom: 56,
      });

      const overlaps =
        pos.left < targetRect.right &&
        pos.left + tooltipWidth > targetRect.left &&
        pos.top < targetRect.bottom &&
        pos.top + tooltipHeight > targetRect.top;
      expect(overlaps).toBe(false);
      expect(pos.left).toBeGreaterThanOrEqual(12);
      expect(pos.left + tooltipWidth).toBeLessThanOrEqual(1428);
      expect(pos.top).toBeGreaterThanOrEqual(64);
      expect(pos.top + tooltipHeight).toBeLessThanOrEqual(888);
    });
  });

  describe("findVisibleTarget", () => {
    it("skips display:none, visibility:hidden, opacity:0, and zero-size nodes", () => {
      const hiddenDisplay = document.createElement("button");
      hiddenDisplay.dataset.tour = "sample";
      hiddenDisplay.style.display = "none";
      mockRect(hiddenDisplay, { top: 100, left: 100, width: 120, height: 40 });

      const hiddenVis = document.createElement("button");
      hiddenVis.dataset.tour = "sample";
      hiddenVis.style.visibility = "hidden";
      mockRect(hiddenVis, { top: 100, left: 100, width: 120, height: 40 });

      const hiddenOpacity = document.createElement("button");
      hiddenOpacity.dataset.tour = "sample";
      hiddenOpacity.style.opacity = "0";
      mockRect(hiddenOpacity, { top: 100, left: 100, width: 120, height: 40 });

      const zeroSize = document.createElement("button");
      zeroSize.dataset.tour = "sample";
      mockRect(zeroSize, { top: 100, left: 100, width: 0, height: 40 });

      const visible = document.createElement("button");
      visible.dataset.tour = "sample";
      mockRect(visible, { top: 100, left: 100, width: 120, height: 40 });

      document.body.append(
        hiddenDisplay,
        hiddenVis,
        hiddenOpacity,
        zeroSize,
        visible,
      );

      expect(findVisibleTarget('[data-tour="sample"]')).toBe(visible);
      expect(findVisibleTarget('[data-tour="missing"]')).toBeNull();
      expect(findVisibleTarget("[[invalid-selector")).toBeNull();
    });
  });

  describe("ensureTargetVisible and overlap helpers", () => {
    it("calls scrollIntoView when target is outside the safe band", () => {
      const scrollSpy = vi.spyOn(Element.prototype, "scrollIntoView");
      scrollSpy.mockClear();

      const main = document.createElement("main");
      const target = document.createElement("button");
      main.appendChild(target);
      document.body.appendChild(main);
      mockRect(target, { top: 1400, left: 100, width: 160, height: 44 });

      ensureTargetVisible(target, 6);
      expect(scrollSpy).toHaveBeenCalledWith({
        behavior: "auto",
        block: "center",
        inline: "center",
      });
    });

    it("skips scrolling for elements pinned in the top navbar", () => {
      const scrollSpy = vi.spyOn(Element.prototype, "scrollIntoView");
      scrollSpy.mockClear();

      const header = document.createElement("header");
      header.style.position = "sticky";
      const btn = document.createElement("button");
      header.appendChild(btn);
      document.body.appendChild(header);
      mockRect(header, { top: 0, left: 0, width: 1440, height: 56 });
      mockRect(btn, { top: 10, left: 1300, width: 36, height: 36 });

      ensureTargetVisible(btn, 6);
      expect(scrollSpy).not.toHaveBeenCalled();
    });

    it("reports viewport safety and tooltip overlap accurately", () => {
      const main = document.createElement("main");
      const target = document.createElement("button");
      main.appendChild(target);
      document.body.appendChild(main);

      mockRect(target, { top: 20, left: 100, width: 160, height: 40 });
      expect(isTargetOutsideSafeViewport(target, 6)).toBe(true);

      mockRect(target, { top: 240, left: 100, width: 160, height: 40 });
      expect(isTargetOutsideSafeViewport(target, 6)).toBe(false);

      const tooltip = document.createElement("div");
      tooltip.setAttribute("data-tour-tooltip", "popover");
      document.body.appendChild(tooltip);
      mockRect(tooltip, { top: 230, left: 120, width: 300, height: 200 });

      expect(doesRenderedTooltipOverlapRect(makeTourRect(100, 240, 160, 40))).toBe(
        true,
      );
      expect(doesRenderedTooltipOverlapRect(makeTourRect(600, 240, 160, 40))).toBe(
        false,
      );
    });

    it("scrolls clipped targets inside a scrollable sidebar <nav> container", () => {
      const scrollSpy = vi.spyOn(Element.prototype, "scrollIntoView");
      scrollSpy.mockClear();

      const nav = document.createElement("nav");
      nav.style.overflowY = "auto";
      Object.defineProperty(nav, "scrollHeight", {
        configurable: true,
        value: 900,
      });
      Object.defineProperty(nav, "clientHeight", {
        configurable: true,
        value: 400,
      });
      Object.defineProperty(nav, "scrollTop", {
        configurable: true,
        writable: true,
        value: 0,
      });
      const navScrollTo = vi.fn();
      nav.scrollTo = navScrollTo;

      const archiveLink = document.createElement("a");
      nav.appendChild(archiveLink);
      document.body.appendChild(nav);

      mockRect(nav, { top: 120, left: 0, width: 256, height: 400 });
      mockRect(archiveLink, { top: 680, left: 16, width: 224, height: 44 });

      expect(isTargetOutsideSafeViewport(archiveLink, 6)).toBe(true);
      ensureTargetVisible(archiveLink, 6);
      expect(navScrollTo).toHaveBeenCalled();
      expect(scrollSpy).toHaveBeenCalledWith({
        behavior: "auto",
        block: "center",
        inline: "center",
      });
    });
  });

  describe("sidebar bottom item tooltip positioning", () => {
    it.each([
      { state: "expanded", width: 256 },
      { state: "collapsed", width: 40 },
    ])(
      "places tooltip cleanly to the right without overlapping bottom sidebar item ($state)",
      ({ width }) => {
        const targetRect = makeTourRect(12, 740, width, 44);
        const tooltipWidth = 360;
        const tooltipHeight = 240;
        const pos = computeTooltipPosition({
          targetRect,
          tooltipWidth,
          tooltipHeight,
          preferredPlacement: "right",
          viewportWidth: 1440,
          viewportHeight: 900,
          headerBottom: 48,
        });

        expect(pos.placement).toBe("right");
        expect(pos.left).toBeGreaterThanOrEqual(targetRect.right + 14);
        expect(pos.top).toBeGreaterThanOrEqual(56);
        expect(pos.top + tooltipHeight).toBeLessThanOrEqual(888);

        const overlaps =
          pos.left < targetRect.right &&
          pos.left + tooltipWidth > targetRect.left &&
          pos.top < targetRect.bottom &&
          pos.top + tooltipHeight > targetRect.top;
        expect(overlaps).toBe(false);
      },
    );
  });
});
