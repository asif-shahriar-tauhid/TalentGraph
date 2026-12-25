import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildReplaySteps,
  computeReplayProgress,
  filterReplaySteps,
  isEditableEventTarget,
  TourLauncherButton,
  TourProvider,
} from "@/components/tour";
import { markPageCompleted } from "@/components/tour/tour.storage";
import { TOUR_STEPS } from "@/components/tour/tour.steps";
import { mockMatchMedia, mockNavigation } from "../setup";

function mockElementRect(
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
  Object.defineProperty(el, "getBoundingClientRect", {
    configurable: true,
    value: () => domRect,
  });
}

function DashboardReplayHarness() {
  return (
    <div data-portal="candidate">
      <header className="sticky" style={{ height: 56 }}>
        <TourLauncherButton variant="desktop" />
      </header>
      <main>
        <input aria-label="Page search input" type="text" />
        <textarea aria-label="Notes textarea" />
        <button data-tour="candidate-sync-repos" type="button">
          Sync Repositories
        </button>
        <button data-tour="candidate-complete-profile" type="button">
          Complete Profile
        </button>
        <section data-tour="candidate-kpi-grid">KPIs</section>
      </main>
    </div>
  );
}

function applyDesktopMetrics(container: HTMLElement): void {
  const header = container.querySelector<HTMLElement>("header");
  if (header) mockElementRect(header, { top: 0, left: 0, width: 1440, height: 56 });

  const targets = container.querySelectorAll<HTMLElement>("[data-tour]");
  targets.forEach((el, index) => {
    mockElementRect(el, {
      top: 140 + index * 90,
      left: 120,
      width: 240,
      height: 44,
    });
  });
}

describe("replay metadata helpers", () => {
  it("builds typed replay step items with current, completed, and remaining status", () => {
    const items = buildReplaySteps({
      role: "candidate",
      completedPages: ["/candidate/dashboard"],
      completedChapters: [],
      currentPathname: "/candidate/dashboard",
      activeStepId: "candidate-complete-profile",
    });

    expect(items).toHaveLength(TOUR_STEPS.candidate.length);
    expect(items[0].status).toBe("completed");
    expect(items[0].isCurrentPage).toBe(true);
    expect(items[1].status).toBe("current");
    expect(items[2].status).toBe("completed");

    const cvPreClickItem = items.find(
      (item) => item.id === "cv-save-profile-btn",
    );
    expect(cvPreClickItem?.hasPreClick).toBe(true);
    expect(cvPreClickItem?.isCurrentPage).toBe(false);
    expect(cvPreClickItem?.status).toBe("remaining");
  });

  it("filters replay steps by query, status pill, and chapterId", () => {
    const items = buildReplaySteps({
      role: "candidate",
      completedPages: ["/candidate/dashboard"],
      completedChapters: [],
      currentPathname: "/candidate/dashboard",
    });

    expect(
      filterReplaySteps(items, { query: "", status: "current-page", chapterId: "all" }),
    ).toHaveLength(3);
    expect(
      filterReplaySteps(items, { query: "", status: "completed", chapterId: "all" }),
    ).toHaveLength(3);
    expect(
      filterReplaySteps(items, { query: "", status: "remaining", chapterId: "all" }),
    ).toHaveLength(items.length - 3);

    const cvMatches = filterReplaySteps(items, {
      query: "save as my profile cv",
      status: "all",
      chapterId: "all",
    });
    expect(cvMatches.length).toBeGreaterThanOrEqual(1);
    expect(cvMatches[0].id).toBe("cv-save-profile-btn");

    const chapterMatches = filterReplaySteps(items, {
      query: "",
      status: "all",
      chapterId: "ch-workspace",
    });
    expect(chapterMatches.every((step) => step.chapterId === "ch-workspace")).toBe(
      true,
    );

    expect(
      filterReplaySteps(items, {
        query: "no-such-step-xyz-999",
        status: "all",
        chapterId: "all",
      }),
    ).toHaveLength(0);
  });

  it("computes replay progress safely for empty, partial, and complete states", () => {
    expect(computeReplayProgress([], [], 0)).toEqual({
      totalSteps: 0,
      completedSteps: 0,
      remainingSteps: 0,
      percentComplete: 0,
      completedPagesCount: 0,
      totalPagesCount: 0,
      currentPageStepsCount: 0,
    });

    const partial = buildReplaySteps({
      role: "candidate",
      completedPages: ["/candidate/dashboard"],
      completedChapters: [],
      currentPathname: "/candidate/dashboard",
    });
    const summary = computeReplayProgress(partial, ["/candidate/dashboard"], 9);
    expect(summary.completedSteps).toBe(3);
    expect(summary.totalSteps).toBe(partial.length);
    expect(summary.remainingSteps).toBe(partial.length - 3);
    expect(summary.percentComplete).toBe(Math.round((3 / partial.length) * 100));
    expect(summary.completedPagesCount).toBe(1);
    expect(summary.currentPageStepsCount).toBe(3);
  });

  it("detects editable targets so hotkeys do not hijack typing", () => {
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const select = document.createElement("select");
    const div = document.createElement("div");

    expect(isEditableEventTarget(input)).toBe(true);
    expect(isEditableEventTarget(textarea)).toBe(true);
    expect(isEditableEventTarget(select)).toBe(true);
    expect(isEditableEventTarget(div)).toBe(false);
    expect(isEditableEventTarget(null)).toBe(false);
  });
});

describe("TourReplayDrawer & TourShortcutsModal integration", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    mockNavigation.reset();
    mockNavigation.setPathname("/candidate/dashboard");
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 1440,
    });
    Object.defineProperty(window, "innerHeight", {
      writable: true,
      configurable: true,
      value: 900,
    });
    window.localStorage.setItem("tg_tour_completed_v1_candidate", "true");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens Replay Drawer from TourHubMenu, searches/filters, clears filters, and resets progress", async () => {
    const user = userEvent.setup();
    markPageCompleted("candidate", "/candidate/dashboard");

    const { container } = render(
      <TourProvider role="candidate">
        <DashboardReplayHarness />
      </TourProvider>,
    );
    applyDesktopMetrics(container);

    await user.click(screen.getByRole("button", { name: /interactive tour guide/i }));
    await user.click(
      await screen.findByRole("button", { name: /browse & search steps/i }),
    );

    const drawer = await screen.findByRole("dialog", {
      name: /tour replay library/i,
    });
    expect(drawer).toBeInTheDocument();
    expect(
      within(drawer).getByText(/3 \/ \d+ steps/i),
    ).toBeInTheDocument();

    const searchInput = within(drawer).getByLabelText(/search tour steps/i);
    await user.type(searchInput, "Save as My Profile CV");
    expect(
      within(drawer).getByText("Save as My Profile CV"),
    ).toBeInTheDocument();
    expect(within(drawer).getByText(/auto-switches tab/i)).toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, "zzz-no-match-step");
    expect(within(drawer).getByText(/no matching tour steps/i)).toBeInTheDocument();
    await user.click(within(drawer).getByRole("button", { name: /clear filters/i }));

    await user.click(within(drawer).getByRole("button", { name: /^This Page$/i }));
    expect(within(drawer).getByText("3 shown")).toBeInTheDocument();

    await user.click(within(drawer).getByRole("button", { name: /^Completed$/i }));
    expect(within(drawer).getByText("3 shown")).toBeInTheDocument();

    await user.selectOptions(
      within(drawer).getByLabelText(/filter by chapter/i),
      "ch-workspace",
    );
    await user.click(within(drawer).getByRole("button", { name: /^All$/i }));
    expect(
      within(drawer).getByText(/Sync Your GitHub Repositories/i),
    ).toBeInTheDocument();

    await user.click(within(drawer).getByRole("button", { name: /reset progress/i }));
    expect(within(drawer).getByText(/0 \/ \d+ steps · 0%/i)).toBeInTheDocument();
    expect(within(drawer).getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
  });

  it("replays a same-page step immediately and navigates for a cross-route step", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <TourProvider role="candidate">
        <DashboardReplayHarness />
      </TourProvider>,
    );
    applyDesktopMetrics(container);

    fireEvent.keyDown(document, { key: "T", altKey: true, shiftKey: true });
    const drawer = await screen.findByRole("dialog", {
      name: /tour replay library/i,
    });

    await user.click(
      within(drawer).getByRole("button", {
        name: /replay step: complete your evidence profile/i,
      }),
    );

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Complete Your Evidence Profile" }),
      ).toBeInTheDocument();
    });

    // Cross-route replay
    fireEvent.keyDown(document, { key: "T", altKey: true, shiftKey: true });
    const drawer2 = await screen.findByRole("dialog", {
      name: /tour replay library/i,
    });
    const searchInput = within(drawer2).getByLabelText(/search tour steps/i);
    await user.type(searchInput, "Save as My Profile CV");
    await user.click(
      within(drawer2).getByRole("button", {
        name: /replay step: save as my profile cv/i,
      }),
    );

    expect(mockNavigation.push).toHaveBeenCalledWith("/candidate/cv-builder");
  });

  it("opens Shortcuts modal with ?, ignores typing in inputs, and closes with Escape", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <TourProvider role="candidate">
        <DashboardReplayHarness />
      </TourProvider>,
    );
    applyDesktopMetrics(container);

    const input = screen.getByLabelText(/page search input/i);
    const textarea = screen.getByLabelText(/notes textarea/i);

    fireEvent.keyDown(input, { key: "?" });
    expect(
      screen.queryByRole("dialog", { name: /tour keyboard shortcuts/i }),
    ).not.toBeInTheDocument();

    fireEvent.keyDown(textarea, { key: "?" });
    expect(
      screen.queryByRole("dialog", { name: /tour keyboard shortcuts/i }),
    ).not.toBeInTheDocument();

    fireEvent.keyDown(document, { key: "?" });
    const modal = await screen.findByRole("dialog", {
      name: /tour keyboard shortcuts/i,
    });
    expect(modal).toBeInTheDocument();
    expect(within(modal).getByText("Standard motion active")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: /tour keyboard shortcuts/i }),
      ).not.toBeInTheDocument();
    });

    // Open via TourHubMenu button
    await user.click(screen.getByRole("button", { name: /interactive tour guide/i }));
    await user.click(await screen.findByRole("button", { name: /^shortcuts$/i }));
    expect(
      await screen.findByRole("dialog", { name: /tour keyboard shortcuts/i }),
    ).toBeInTheDocument();
  });

  it("reflects prefers-reduced-motion on both drawer and shortcuts modal", async () => {
    mockMatchMedia.setMatches("(prefers-reduced-motion: reduce)", true);
    const { container } = render(
      <TourProvider role="candidate">
        <DashboardReplayHarness />
      </TourProvider>,
    );
    applyDesktopMetrics(container);

    fireEvent.keyDown(document, { key: "T", altKey: true, shiftKey: true });
    const drawer = await screen.findByRole("dialog", {
      name: /tour replay library/i,
    });
    expect(drawer).toHaveAttribute("data-reduced-motion", "true");

    fireEvent.keyDown(document, { key: "?" });
    const modal = await screen.findByRole("dialog", {
      name: /tour keyboard shortcuts/i,
    });
    expect(modal).toHaveAttribute("data-reduced-motion", "true");
    expect(within(modal).getByText("Reduced motion active")).toBeInTheDocument();
  });

  it("stays disabled when enableReplayTools={false}", () => {
    render(
      <TourProvider enableReplayTools={false} role="candidate">
        <DashboardReplayHarness />
      </TourProvider>,
    );

    fireEvent.keyDown(document, { key: "?" });
    fireEvent.keyDown(document, { key: "T", altKey: true, shiftKey: true });

    expect(
      screen.queryByRole("dialog", { name: /tour keyboard shortcuts/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: /tour replay library/i }),
    ).not.toBeInTheDocument();
  });
});
