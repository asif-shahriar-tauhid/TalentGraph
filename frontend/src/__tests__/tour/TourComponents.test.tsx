import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TourLauncherButton, TourProvider } from "@/components/tour";
import { isTourCompleted, markPageCompleted } from "@/components/tour/tour.storage";
import { mockNavigation } from "../setup";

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

function DashboardHarness() {
  return (
    <div data-portal="candidate">
      <header className="sticky" style={{ height: 56 }}>
        <TourLauncherButton variant="desktop" />
      </header>
      <main>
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

function CvBuilderHarness() {
  const [tab, setTab] = useState<"setup" | "generated">("setup");
  const attachRect = (top: number) => (el: HTMLElement | null) => {
    if (el) mockElementRect(el, { top, left: 120, width: 220, height: 42 });
  };

  return (
    <div data-portal="candidate">
      <header className="sticky" style={{ height: 56 }}>
        <TourLauncherButton variant="desktop" />
      </header>
      <main>
        <div
          ref={attachRect(120)}
          data-tour="candidate-cv-builder-tabs"
          role="tablist"
        >
          <button
            ref={attachRect(120)}
            aria-selected={tab === "setup"}
            data-tour="cv-tab-setup"
            onClick={() => setTab("setup")}
            role="tab"
            type="button"
          >
            1. Setup &amp; Inputs
          </button>
          <button
            ref={attachRect(120)}
            aria-selected={tab === "generated"}
            data-tour="cv-tab-generate"
            onClick={() => setTab("generated")}
            role="tab"
            type="button"
          >
            2. Generated CV
          </button>
        </div>

        {tab === "setup" ? (
          <div ref={attachRect(220)} data-tour="cv-builder-sections">
            <button
              ref={attachRect(260)}
              data-tour="cv-generate-save-btn"
              type="button"
            >
              Generate ATS CV
            </button>
          </div>
        ) : (
          <div>
            <button
              ref={attachRect(240)}
              data-tour="cv-save-profile-btn"
              type="button"
            >
              Save as My Profile CV
            </button>
            <button
              ref={attachRect(300)}
              data-tour="cv-download-pdf-btn"
              type="button"
            >
              Download PDF
            </button>
          </div>
        )}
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

describe("Interactive Product Tour components", () => {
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
    // Prevent auto-start timer from interfering with explicit launcher tests
    window.localStorage.setItem("tg_tour_completed_v1_candidate", "true");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders null for TourLauncherButton when role is null", () => {
    render(
      <TourProvider role={null}>
        <TourLauncherButton variant="desktop" />
      </TourProvider>,
    );
    expect(
      screen.queryByRole("button", { name: /interactive tour guide/i }),
    ).not.toBeInTheDocument();
  });

  it("opens TourHubMenu, displays current page guide, resets progress, and closes on Escape", async () => {
    const user = userEvent.setup();
    markPageCompleted("candidate", "/candidate/dashboard");

    const { container } = render(
      <TourProvider role="candidate">
        <DashboardHarness />
      </TourProvider>,
    );
    applyDesktopMetrics(container);

    const launcher = screen.getByRole("button", { name: /interactive tour guide/i });
    await user.click(launcher);

    const menu = await screen.findByRole("dialog", { name: /interactive guide/i });
    expect(menu).toBeInTheDocument();
    expect(screen.getByText(/Tour This Page \(Dashboard\)/i)).toBeInTheDocument();
    expect(screen.getByText(/1 \/ 9 pages reviewed/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /reset tour progress/i }));
    expect(isTourCompleted("candidate")).toBe(false);
    expect(screen.getByText(/0 \/ 9 pages reviewed/i)).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: /interactive guide/i }),
      ).not.toBeInTheDocument();
    });
  });

  it("launches another page guide via navigation when clicked in TourHubMenu", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <TourProvider role="candidate">
        <DashboardHarness />
      </TourProvider>,
    );
    applyDesktopMetrics(container);

    await user.click(screen.getByRole("button", { name: /interactive tour guide/i }));
    const profileGuideBtn = await screen.findByRole("button", { name: /my profile/i });
    await user.click(profileGuideBtn);

    expect(mockNavigation.push).toHaveBeenCalledWith("/candidate/profile");
  });

  it("starts a page tour, applies main bottom padding, supports Next/Back/Skip/Done, and restores padding", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <TourProvider role="candidate">
        <DashboardHarness />
      </TourProvider>,
    );
    applyDesktopMetrics(container);
    const main = container.querySelector("main")!;
    main.style.paddingBottom = "16px";

    await user.click(screen.getByRole("button", { name: /interactive tour guide/i }));
    await user.click(
      await screen.findByRole("button", { name: /tour this page \(dashboard\)/i }),
    );

    await waitFor(() => {
      expect(screen.getByText(/Page Guide • 1 of 3/i)).toBeInTheDocument();
      expect(screen.getByText("Sync Your GitHub Repositories")).toBeInTheDocument();
    });
    expect(main.style.paddingBottom).toBe("240px");

    await user.click(screen.getByRole("button", { name: /^next$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Page Guide • 2 of 3/i)).toBeInTheDocument();
      expect(screen.getByText("Complete Your Evidence Profile")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /^back$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Page Guide • 1 of 3/i)).toBeInTheDocument();
    });

    // Jump directly to final step using progress dot
    await user.click(screen.getByRole("button", { name: /go to step 3 of 3/i }));
    await waitFor(() => {
      expect(screen.getByText(/Page Guide • 3 of 3/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^done$/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /^done$/i }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(main.style.paddingBottom).toBe("16px");
  });

  it("supports keyboard navigation (ArrowRight, ArrowLeft, Escape)", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <TourProvider role="candidate">
        <DashboardHarness />
      </TourProvider>,
    );
    applyDesktopMetrics(container);

    await user.click(screen.getByRole("button", { name: /interactive tour guide/i }));
    await user.click(
      await screen.findByRole("button", { name: /tour this page \(dashboard\)/i }),
    );

    await waitFor(() => {
      expect(screen.getByText(/Page Guide • 1 of 3/i)).toBeInTheDocument();
    });

    fireEvent.keyDown(document, { key: "ArrowRight" });
    await waitFor(() => {
      expect(screen.getByText(/Page Guide • 2 of 3/i)).toBeInTheDocument();
    });

    fireEvent.keyDown(document, { key: "ArrowLeft" });
    await waitFor(() => {
      expect(screen.getByText(/Page Guide • 1 of 3/i)).toBeInTheDocument();
    });

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("auto-clicks preClickSelector to switch into Generated CV tab on /candidate/cv-builder", async () => {
    const user = userEvent.setup();
    mockNavigation.setPathname("/candidate/cv-builder");

    const { container } = render(
      <TourProvider role="candidate">
        <CvBuilderHarness />
      </TourProvider>,
    );
    applyDesktopMetrics(container);

    await user.click(screen.getByRole("button", { name: /interactive tour guide/i }));
    await user.click(
      await screen.findByRole("button", { name: /tour this page \(cv builder\)/i }),
    );

    await waitFor(() => {
      expect(screen.getByText(/Page Guide • 1 of 5/i)).toBeInTheDocument();
    });

    // Jump to step 4 ("Save as My Profile CV"), which requires clicking cv-tab-generate
    await user.click(screen.getByRole("button", { name: /go to step 4 of 5/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Save as My Profile CV" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { name: "Save as My Profile CV" }),
      ).toBeInTheDocument();
    });

    const generateTab = screen.getByRole("tab", { name: /2\. generated cv/i });
    expect(generateTab).toHaveAttribute("aria-selected", "true");
  });
});
