import type {
  TourPlacement,
  TourRect,
  TourTooltipPosition,
} from "./tour.types";

export const MOBILE_BREAKPOINT = 768;
export const VIEWPORT_MARGIN = 12;
export const SPOTLIGHT_EDGE_MARGIN = 8;
export const TOOLTIP_GAP = 14;
export const DESKTOP_TOOLTIP_WIDTH = 360;
const ARROW_SAFE_OFFSET = 22;

export function isMobileViewport(width: number): boolean {
  return width < MOBILE_BREAKPOINT;
}

export function isPinnedInTopBar(element: HTMLElement): boolean {
  if (typeof window === "undefined") return false;
  // Elements inside <main> (including sticky action toolbars) are NEVER pinned in the top bar
  if (element.closest("main")) return false;
  let current: HTMLElement | null = element;
  while (current && current !== document.body) {
    const style = window.getComputedStyle(current);
    if (style.position === "fixed" || style.position === "sticky") {
      const rect = current.getBoundingClientRect();
      if (
        rect.top <= 16 &&
        rect.height <= 96 &&
        element.getBoundingClientRect().top < 96
      ) {
        return true;
      }
    }
    current = current.parentElement;
  }
  return false;
}

function findStickyAncestorInMain(element: HTMLElement): HTMLElement | null {
  if (typeof window === "undefined") return null;
  let current: HTMLElement | null = element;
  while (current && current !== document.body) {
    const tag = current.tagName;
    if (tag === "MAIN") return null;
    if (window.getComputedStyle(current).position === "sticky") {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

export function getStrictSafeBand(isMobile: boolean): {
  headerBottom: number;
  safeTop: number;
  safeBottom: number;
  tooltipHeight: number;
} {
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const headerBottom = getTopNavbarBottom();
  const tipEl =
    typeof document !== "undefined"
      ? document.querySelector<HTMLElement>("[data-tour-tooltip]")
      : null;
  const tipRect = tipEl?.getBoundingClientRect();
  const tipKind = tipEl?.getAttribute("data-tour-tooltip");

  if (isMobile && tipKind === "top-sheet" && tipRect && tipRect.height > 0) {
    return {
      headerBottom,
      safeTop: Math.max(headerBottom + 16, Math.round(tipRect.bottom) + 12),
      safeBottom: vh - 16,
      tooltipHeight: Math.round(tipRect.height),
    };
  }

  if (isMobile) {
    const tooltipHeight =
      tipRect && tipRect.height > 0
        ? Math.round(tipRect.height)
        : Math.min(Math.round(vh * 0.42), 300);
    const safeTop = headerBottom + 16;
    const safeBottom = Math.max(safeTop + 80, vh - tooltipHeight - 16);
    return { headerBottom, safeTop, safeBottom, tooltipHeight };
  }

  const tooltipHeight =
    tipRect && tipRect.height > 0 ? Math.round(tipRect.height) : 0;
  const safeTop = headerBottom + 16;
  const safeBottom = Math.max(safeTop + 80, vh - 24);
  return { headerBottom, safeTop, safeBottom, tooltipHeight };
}

export function getTopNavbarBottom(): number {
  if (typeof document === "undefined") return 64;
  const candidates = document.querySelectorAll<HTMLElement>(
    "[data-portal] > div > div.sticky, header.sticky, header.fixed, header",
  );
  for (const el of candidates) {
    const rect = el.getBoundingClientRect();
    if (
      rect.width > 0 &&
      rect.height >= 36 &&
      rect.height <= 96 &&
      rect.top <= 16
    ) {
      return Math.round(rect.bottom);
    }
  }
  return 64;
}

export function getRenderedTooltipTop(): number | null {
  if (typeof document === "undefined") return null;
  const el = document.querySelector<HTMLElement>('[data-tour-tooltip="sheet"]');
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.height <= 0 || rect.top <= 0) return null;
  return Math.round(rect.top);
}

export function getSafeViewportBounds(): {
  headerBottom: number;
  topBound: number;
  bottomBound: number;
  safeHeight: number;
} {
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const headerBottom = getTopNavbarBottom();
  const topBound = headerBottom + 8;
  const bottomBound = vh - SPOTLIGHT_EDGE_MARGIN;
  const safeHeight = Math.max(80, bottomBound - topBound);

  return { headerBottom, topBound, bottomBound, safeHeight };
}

export function getAllScrollableParents(
  element: HTMLElement,
): HTMLElement[] {
  if (typeof window === "undefined") return [];
  const parents: HTMLElement[] = [];
  let current = element.parentElement;
  while (
    current &&
    current !== document.body &&
    current !== document.documentElement
  ) {
    const style = window.getComputedStyle(current);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      current.scrollHeight > current.clientHeight + 2
    ) {
      parents.push(current);
    }
    current = current.parentElement;
  }
  return parents;
}

export function getScrollableParent(
  element: HTMLElement,
): HTMLElement | null {
  return getAllScrollableParents(element)[0] ?? null;
}

export const findScrollableAncestor = getScrollableParent;

function scrollWindowBy(deltaY: number): void {
  const maxScroll = Math.max(
    0,
    document.documentElement.scrollHeight - window.innerHeight,
  );
  const nextScrollY = Math.max(0, Math.min(maxScroll, window.scrollY + deltaY));
  window.scrollTo({ top: nextScrollY, behavior: "instant" });
}

function applyVerticalScrollDelta(element: HTMLElement, deltaY: number): void {
  let remainingDelta = deltaY;
  if (Math.abs(remainingDelta) < 2) return;

  const scrollParents = getAllScrollableParents(element);
  for (const parent of scrollParents) {
    if (Math.abs(remainingDelta) < 2) break;
    const prevTop = parent.scrollTop;
    const maxScroll = Math.max(0, parent.scrollHeight - parent.clientHeight);
    const nextTop = Math.max(0, Math.min(maxScroll, prevTop + remainingDelta));
    parent.scrollTo({ top: nextTop, behavior: "instant" });
    remainingDelta -= parent.scrollTop - prevTop;
  }

  if (Math.abs(remainingDelta) >= 2) {
    scrollWindowBy(remainingDelta);
  }
}

export function ensureTargetVisible(
  element: HTMLElement,
  padding = 6,
): void {
  if (typeof window === "undefined") return;
  if (isPinnedInTopBar(element)) return;

  const mobile = isMobileViewport(window.innerWidth);
  const { safeTop, safeBottom } = getStrictSafeBand(mobile);

  // 1. Unstick in-<main> sticky toolbars so they settle cleanly below the top navbar
  const stickyAncestor = findStickyAncestorInMain(element);
  if (stickyAncestor && element.getBoundingClientRect().top < safeTop) {
    const naturalTop = stickyAncestor.previousElementSibling
      ? stickyAncestor.previousElementSibling.getBoundingClientRect().bottom + 8
      : stickyAncestor.parentElement?.getBoundingClientRect().top ??
        element.getBoundingClientRect().top;
    if (naturalTop < safeTop) {
      applyVerticalScrollDelta(element, naturalTop - safeTop);
    }
  }

  // 2. Always scroll whenever target sits outside the strict safe visible band
  //    or is clipped vertically inside a scrollable ancestor (e.g. sidebar <nav>)
  const rect = element.getBoundingClientRect();
  const scrollParents = getAllScrollableParents(element);
  const clippedParent = scrollParents.find((parent) => {
    const parentRect = parent.getBoundingClientRect();
    return (
      rect.top - padding < parentRect.top ||
      rect.bottom + padding > parentRect.bottom
    );
  });
  const isOutsideVertical =
    rect.top - padding < safeTop ||
    rect.bottom + padding > safeBottom ||
    Boolean(clippedParent);
  const isOutsideHorizontal =
    rect.left < 8 || rect.right > window.innerWidth - 8;

  if (isOutsideVertical || isOutsideHorizontal) {
    if (clippedParent) {
      const parentRect = clippedParent.getBoundingClientRect();
      const targetCenter = rect.top + rect.height / 2;
      const parentCenter = parentRect.top + parentRect.height / 2;
      const maxScroll = Math.max(
        0,
        clippedParent.scrollHeight - clippedParent.clientHeight,
      );
      const nextTop = Math.max(
        0,
        Math.min(maxScroll, clippedParent.scrollTop + (targetCenter - parentCenter)),
      );
      clippedParent.scrollTo({ top: nextTop, behavior: "instant" });
    }

    element.scrollIntoView({
      behavior: "auto",
      block: "center",
      inline: "center",
    });

    // Fine-tune vertical position so target sits cleanly inside [safeTop, safeBottom]
    const afterRect = element.getBoundingClientRect();
    const bandHeight = Math.max(80, safeBottom - safeTop);
    const paddedTop = afterRect.top - padding;
    const paddedBottom = afterRect.bottom + padding;
    const paddedHeight = afterRect.height + padding * 2;

    if (paddedTop < safeTop || paddedBottom > safeBottom) {
      const desiredTop =
        paddedHeight >= bandHeight
          ? safeTop
          : safeTop + (bandHeight - paddedHeight) / 2;
      applyVerticalScrollDelta(element, paddedTop - desiredTop);
    }
  }

  // 3. Ensure horizontal centering inside any horizontally scrollable ancestor
  let hParent = element.parentElement;
  while (
    hParent &&
    hParent !== document.body &&
    hParent !== document.documentElement
  ) {
    const style = window.getComputedStyle(hParent);
    const overflowX = style.overflowX;
    if (
      (overflowX === "auto" || overflowX === "scroll") &&
      hParent.scrollWidth > hParent.clientWidth + 2
    ) {
      const elRect = element.getBoundingClientRect();
      const parentRect = hParent.getBoundingClientRect();
      if (
        elRect.left < parentRect.left + 8 ||
        elRect.right > parentRect.right - 8
      ) {
        const deltaX =
          elRect.left +
          elRect.width / 2 -
          (parentRect.left + parentRect.width / 2);
        const maxLeft = Math.max(0, hParent.scrollWidth - hParent.clientWidth);
        const nextLeft = Math.max(
          0,
          Math.min(maxLeft, hParent.scrollLeft + deltaX),
        );
        hParent.scrollTo({ left: nextLeft, behavior: "instant" });
      }
    }
    hParent = hParent.parentElement;
  }

  const afterHRect = element.getBoundingClientRect();
  if (afterHRect.left < 12 || afterHRect.right > window.innerWidth - 12) {
    element.scrollIntoView({
      behavior: "auto",
      inline: "center",
      block: "nearest",
    });
  }
}

export const scrollTargetIntoSafeZone = ensureTargetVisible;

export function isTargetOutsideSafeViewport(
  element: HTMLElement,
  padding = 6,
): boolean {
  if (typeof window === "undefined") return false;
  if (isPinnedInTopBar(element)) return false;

  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return true;

  const vw = window.innerWidth;
  const { safeTop, safeBottom } = getStrictSafeBand(isMobileViewport(vw));

  const clippedByScrollParent = getAllScrollableParents(element).some(
    (parent) => {
      const parentRect = parent.getBoundingClientRect();
      return (
        rect.top - padding < parentRect.top ||
        rect.bottom + padding > parentRect.bottom
      );
    },
  );
  if (clippedByScrollParent) return true;

  if (rect.left < 8 || rect.right > vw - 8) return true;
  if (rect.top - padding < safeTop) return true;
  if (
    rect.height + padding * 2 <= safeBottom - safeTop &&
    rect.bottom + padding > safeBottom
  ) {
    return true;
  }

  return false;
}

export function doesRenderedTooltipOverlapRect(rect: TourRect | null): boolean {
  if (!rect || typeof document === "undefined") return false;
  const el = document.querySelector<HTMLElement>("[data-tour-tooltip]");
  if (!el) return false;
  const tip = el.getBoundingClientRect();
  if (tip.width <= 0 || tip.height <= 0) return false;

  const overlapW = Math.min(rect.right, tip.right) - Math.max(rect.left, tip.left);
  const overlapH =
    Math.min(rect.bottom, tip.bottom) - Math.max(rect.top, tip.top);
  return overlapW > 2 && overlapH > 2;
}

export function findVisibleTarget(selector: string): HTMLElement | null {
  if (typeof document === "undefined") return null;

  let nodes: NodeListOf<HTMLElement>;
  try {
    nodes = document.querySelectorAll<HTMLElement>(selector);
  } catch {
    return null;
  }

  for (const element of nodes) {
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;

    const style = window.getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") continue;
    if (style.opacity === "0") continue;

    return element;
  }

  return null;
}

export function measureTargetRect(
  element: HTMLElement,
  padding = 6,
): TourRect | null {
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const edge = SPOTLIGHT_EDGE_MARGIN;

  const rawTop = rect.top - padding;
  const rawLeft = rect.left - padding;
  const rawRight = rect.right + padding;
  const rawBottom = rect.bottom + padding;

  const topBound = isPinnedInTopBar(element) ? edge : getTopNavbarBottom() + 8;
  const bottomBound = vh - edge;
  const visTop = Math.max(rawTop, topBound);
  const visBottom = Math.min(rawBottom, bottomBound);
  const visLeft = Math.max(rawLeft, edge);
  const visRight = Math.min(rawRight, vw - edge);

  if (visBottom - visTop < 8 || visRight - visLeft < 8) {
    return null;
  }

  return {
    top: visTop,
    left: visLeft,
    right: visRight,
    bottom: visBottom,
    width: visRight - visLeft,
    height: visBottom - visTop,
  };
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(max, value));
}

function placementOrder(
  preferred: TourPlacement = "auto",
): Array<"top" | "bottom" | "left" | "right"> {
  switch (preferred) {
    case "top":
      return ["top", "bottom", "right", "left"];
    case "bottom":
      return ["bottom", "top", "right", "left"];
    case "left":
      return ["left", "right", "bottom", "top"];
    case "right":
      return ["right", "left", "bottom", "top"];
    default:
      return ["bottom", "top", "right", "left"];
  }
}

function overlapArea(
  boxLeft: number,
  boxTop: number,
  boxRight: number,
  boxBottom: number,
  target: TourRect,
  margin = 6,
): number {
  const overlapW = Math.max(
    0,
    Math.min(boxRight, target.right + margin) -
      Math.max(boxLeft, target.left - margin),
  );
  const overlapH = Math.max(
    0,
    Math.min(boxBottom, target.bottom + margin) -
      Math.max(boxTop, target.top - margin),
  );
  return overlapW * overlapH;
}

export interface ComputeTooltipPositionArgs {
  targetRect: TourRect | null;
  tooltipWidth: number;
  tooltipHeight: number;
  preferredPlacement?: TourPlacement;
  viewportWidth: number;
  viewportHeight: number;
  headerBottom?: number;
}

export function computeTooltipPosition({
  targetRect,
  tooltipWidth,
  tooltipHeight,
  preferredPlacement = "auto",
  viewportWidth,
  viewportHeight,
  headerBottom,
}: ComputeTooltipPositionArgs): TourTooltipPosition {
  const resolvedHeaderBottom = headerBottom ?? getTopNavbarBottom();

  if (isMobileViewport(viewportWidth)) {
    if (!targetRect) {
      return {
        placement: "bottom-sheet",
        top: 0,
        left: 0,
        width: viewportWidth,
        arrowOffset: 0,
      };
    }

    const effectiveHeight = Math.min(
      tooltipHeight || 240,
      Math.round(viewportHeight * 0.42),
    );
    const bottomSheetTop = viewportHeight - effectiveHeight - 12;
    const topSheetTop = resolvedHeaderBottom + 8;
    const topSheetBottom = topSheetTop + effectiveHeight + 12;

    const bottomOverlap = Math.max(0, targetRect.bottom - bottomSheetTop);
    const topOverlap = Math.max(0, topSheetBottom - targetRect.top);

    if (bottomOverlap > 0 && topOverlap <= bottomOverlap) {
      return {
        placement: "top-sheet",
        top: topSheetTop,
        left: 0,
        width: viewportWidth,
        arrowOffset: 0,
      };
    }

    return {
      placement: "bottom-sheet",
      top: 0,
      left: 0,
      width: viewportWidth,
      arrowOffset: 0,
    };
  }

  const width = Math.min(
    tooltipWidth || DESKTOP_TOOLTIP_WIDTH,
    Math.max(260, viewportWidth - VIEWPORT_MARGIN * 2),
  );
  const height = Math.max(120, tooltipHeight);
  const topSafe = Math.max(VIEWPORT_MARGIN, resolvedHeaderBottom + 8);
  const minLeft = VIEWPORT_MARGIN;
  const maxLeft = Math.max(minLeft, viewportWidth - width - VIEWPORT_MARGIN);
  const minTop = topSafe;
  const maxTop = Math.max(minTop, viewportHeight - height - VIEWPORT_MARGIN);

  if (!targetRect) {
    return {
      placement: "center",
      top: clamp((viewportHeight - height) / 2, minTop, maxTop),
      left: clamp((viewportWidth - width) / 2, minLeft, maxLeft),
      width,
      arrowOffset: 0,
    };
  }

  const targetCenterX = targetRect.left + targetRect.width / 2;
  const targetCenterY = targetRect.top + targetRect.height / 2;
  const order = placementOrder(preferredPlacement);

  type Candidate = {
    placement: "top" | "bottom" | "left" | "right";
    top: number;
    left: number;
    area: number;
  };

  let winner: Candidate | null = null;
  let bestFallback: Candidate | null = null;

  for (const side of order) {
    const candidates: Array<{ top: number; left: number }> = [];

    if (side === "bottom") {
      const top = clamp(targetRect.bottom + TOOLTIP_GAP, minTop, maxTop);
      const centeredLeft = clamp(targetCenterX - width / 2, minLeft, maxLeft);
      candidates.push(
        { top, left: centeredLeft },
        { top, left: minLeft },
        { top, left: maxLeft },
      );
    } else if (side === "top") {
      const top = clamp(targetRect.top - TOOLTIP_GAP - height, minTop, maxTop);
      const centeredLeft = clamp(targetCenterX - width / 2, minLeft, maxLeft);
      candidates.push(
        { top, left: centeredLeft },
        { top, left: minLeft },
        { top, left: maxLeft },
      );
    } else if (side === "right") {
      const left = clamp(targetRect.right + TOOLTIP_GAP, minLeft, maxLeft);
      const centeredTop = clamp(targetCenterY - height / 2, minTop, maxTop);
      candidates.push(
        { top: centeredTop, left },
        { top: minTop, left },
        { top: maxTop, left },
      );
    } else {
      const left = clamp(targetRect.left - TOOLTIP_GAP - width, minLeft, maxLeft);
      const centeredTop = clamp(targetCenterY - height / 2, minTop, maxTop);
      candidates.push(
        { top: centeredTop, left },
        { top: minTop, left },
        { top: maxTop, left },
      );
    }

    for (const pos of candidates) {
      const area = overlapArea(
        pos.left,
        pos.top,
        pos.left + width,
        pos.top + height,
        targetRect,
        6,
      );
      const candidate: Candidate = { placement: side, ...pos, area };
      if (area === 0) {
        winner = candidate;
        break;
      }
      if (!bestFallback || area < bestFallback.area) {
        bestFallback = candidate;
      }
    }

    if (winner) break;
  }

  const chosen = winner ?? bestFallback!;
  const arrowOffset =
    chosen.placement === "bottom" || chosen.placement === "top"
      ? clamp(
          targetCenterX - chosen.left,
          ARROW_SAFE_OFFSET,
          width - ARROW_SAFE_OFFSET,
        )
      : clamp(
          targetCenterY - chosen.top,
          ARROW_SAFE_OFFSET,
          height - ARROW_SAFE_OFFSET,
        );

  return {
    placement: chosen.placement,
    top: chosen.top,
    left: chosen.left,
    width,
    arrowOffset,
  };
}
