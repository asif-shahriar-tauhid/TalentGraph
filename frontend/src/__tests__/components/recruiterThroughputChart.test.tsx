import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { RecruiterThroughputChart } from "@/components/recruiter/RecruiterThroughputChart";
import { computeNiceYAxis } from "@/lib/recruiterDashboard";
import type { RecruiterThroughputSeries } from "@/types";

function getYAxisTicks(): string[] {
  const axis = screen.getByTestId("throughput-y-axis");
  return Array.from(axis.querySelectorAll("span")).map(
    (node) => node.textContent?.trim() ?? "",
  );
}

describe("computeNiceYAxis", () => {
  it("uses clean whole-number ticks for small values and never falls back to 40", () => {
    expect(computeNiceYAxis(0)).toEqual({
      max: 4,
      step: 1,
      ticks: [4, 3, 2, 1, 0],
    });
    expect(computeNiceYAxis(3)).toEqual({
      max: 4,
      step: 1,
      ticks: [4, 3, 2, 1, 0],
    });
    expect(computeNiceYAxis(4)).toEqual({
      max: 5,
      step: 1,
      ticks: [5, 4, 3, 2, 1, 0],
    });
  });

  it("scales up cleanly with strictly decreasing integer ticks ending at 0", () => {
    const cases: Array<{ raw: number; expectedMax: number }> = [
      { raw: 5, expectedMax: 6 },
      { raw: 6, expectedMax: 8 },
      { raw: 8, expectedMax: 10 },
      { raw: 22, expectedMax: 30 },
      { raw: 80, expectedMax: 100 },
      { raw: 100, expectedMax: 125 },
      { raw: 450, expectedMax: 600 },
    ];

    for (const { raw, expectedMax } of cases) {
      const scale = computeNiceYAxis(raw);
      expect(scale.max).toBe(expectedMax);
      expect(Number.isInteger(scale.step)).toBe(true);
      expect(scale.ticks[0]).toBe(scale.max);
      expect(scale.ticks[scale.ticks.length - 1]).toBe(0);
      for (let i = 0; i < scale.ticks.length - 1; i += 1) {
        expect(Number.isInteger(scale.ticks[i])).toBe(true);
        expect(scale.ticks[i]).toBeGreaterThan(scale.ticks[i + 1]);
      }
      const peakRatio = raw / scale.max;
      expect(peakRatio).toBeGreaterThanOrEqual(0.65);
      expect(peakRatio).toBeLessThanOrEqual(0.9);
    }
  });
});

describe("RecruiterThroughputChart", () => {
  it("renders dynamic integer Y-axis ticks for max 4 and does not render 40", () => {
    const series: RecruiterThroughputSeries = {
      labels: ["6d ago", "5d ago", "4d ago", "3d ago", "2d ago", "Yesterday", "Today"],
      approved: [0, 1, 2, 4, 1, 0, 2],
      flagged: [0, 0, 1, 0, 0, 1, 0],
      approvedTotal: 10,
      flaggedTotal: 2,
    };

    render(<RecruiterThroughputChart series={series} timeframe="7D" />);

    expect(getYAxisTicks()).toEqual(["5", "4", "3", "2", "1", "0"]);
    expect(getYAxisTicks()).not.toContain("40");
  });

  it("scales Y-axis ticks up cleanly for larger values", () => {
    const series: RecruiterThroughputSeries = {
      labels: ["90d ago", "45d ago", "Today"],
      approved: [20, 80, 45],
      flagged: [2, 12, 5],
      approvedTotal: 145,
      flaggedTotal: 19,
    };

    render(<RecruiterThroughputChart series={series} timeframe="90D" />);

    expect(getYAxisTicks()).toEqual(["100", "80", "60", "40", "20", "0"]);
  });

  it("shows tooltip with exact bucket counts on hover and hides on unhover", async () => {
    const user = userEvent.setup();
    const fixedNow = Date.parse("2026-12-27T12:00:00.000Z");
    const series: RecruiterThroughputSeries = {
      labels: ["6d ago", "5d ago", "Yesterday", "Today"],
      approved: [1, 4, 2, 3],
      flagged: [0, 1, 0, 2],
      approvedTotal: 10,
      flaggedTotal: 3,
    };

    render(
      <RecruiterThroughputChart
        nowMs={fixedNow}
        series={series}
        timeframe="7D"
      />,
    );

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    const bucket = screen.getByTestId("throughput-bucket-1");
    await user.hover(bucket);

    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent("5d ago");
    expect(within(tooltip).getByText("Approved & Ranked")).toBeInTheDocument();
    expect(within(tooltip).getByText("4")).toBeInTheDocument();
    expect(within(tooltip).getByText("Flagged for Review")).toBeInTheDocument();
    expect(within(tooltip).getByText("1")).toBeInTheDocument();
    expect(within(tooltip).getByText("Total")).toBeInTheDocument();
    expect(within(tooltip).getByText("5")).toBeInTheDocument();

    await user.unhover(bucket);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("shows tooltip when a bucket receives keyboard focus and clears on Escape", async () => {
    const user = userEvent.setup();
    const series: RecruiterThroughputSeries = {
      labels: ["W1", "W2", "W3"],
      approved: [2, 6, 3],
      flagged: [1, 0, 2],
      approvedTotal: 11,
      flaggedTotal: 3,
    };

    render(<RecruiterThroughputChart series={series} timeframe="30D" />);

    const bucket = screen.getByTestId("throughput-bucket-2");
    act(() => {
      bucket.focus();
    });

    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent("W3");
    expect(within(tooltip).getByText("3")).toBeInTheDocument();
    expect(within(tooltip).getByText("2")).toBeInTheDocument();
    expect(within(tooltip).getByText("5")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("renders single-day Today label and tooltip for 7D", async () => {
    const user = userEvent.setup();
    const fixedNow = new Date(2026, 11, 27, 12, 0, 0).getTime();
    const series: RecruiterThroughputSeries = {
      labels: ["6d ago", "5d ago", "4d ago", "3d ago", "2d ago", "Yesterday", "Today"],
      approved: [0, 1, 2, 1, 0, 2, 4],
      flagged: [0, 0, 0, 1, 0, 0, 1],
      approvedTotal: 10,
      flaggedTotal: 2,
    };

    render(
      <RecruiterThroughputChart
        nowMs={fixedNow}
        series={series}
        timeframe="7D"
      />,
    );

    const xAxis = screen.getByTestId("throughput-x-axis");
    expect(within(xAxis).getByText("Today")).toBeInTheDocument();

    await user.hover(screen.getByTestId("throughput-bucket-6"));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Today · Dec 27");
  });

  it("renders date-range labels instead of Today for 30D (7-bucket and 6-bucket shapes)", async () => {
    const user = userEvent.setup();
    const fixedNow = new Date(2026, 11, 27, 12, 0, 0).getTime();
    const series7: RecruiterThroughputSeries = {
      labels: ["30d ago", "25d ago", "20d ago", "15d ago", "10d ago", "5d ago", "Today"],
      approved: [1, 2, 1, 3, 2, 4, 5],
      flagged: [0, 1, 0, 0, 1, 0, 1],
      approvedTotal: 18,
      flaggedTotal: 3,
    };

    const { rerender } = render(
      <RecruiterThroughputChart
        nowMs={fixedNow}
        series={series7}
        timeframe="30D"
      />,
    );

    const xAxis = screen.getByTestId("throughput-x-axis");
    expect(within(xAxis).queryByText("Today")).not.toBeInTheDocument();
    expect(within(xAxis).getByText("Dec 23–27")).toBeInTheDocument();

    await user.hover(screen.getByTestId("throughput-bucket-6"));
    const tooltip7 = screen.getByRole("tooltip");
    expect(tooltip7).toHaveTextContent("Dec 23 – Dec 27 (5d)");
    expect(tooltip7).not.toHaveTextContent("Today ·");
    expect(within(tooltip7).getByText("5")).toBeInTheDocument();
    expect(within(tooltip7).getByText("1")).toBeInTheDocument();
    expect(within(tooltip7).getByText("6")).toBeInTheDocument();

    const series6: RecruiterThroughputSeries = {
      labels: ["30d ago", "25d ago", "20d ago", "15d ago", "10d ago", "Today"],
      approved: [1, 2, 3, 2, 4, 5],
      flagged: [0, 0, 1, 0, 0, 1],
      approvedTotal: 17,
      flaggedTotal: 2,
    };

    rerender(
      <RecruiterThroughputChart
        nowMs={fixedNow}
        series={series6}
        timeframe="30D"
      />,
    );

    const xAxisLabels6 = Array.from(
      screen.getByTestId("throughput-x-axis").querySelectorAll("span"),
    ).map((node) => node.textContent?.trim());
    expect(xAxisLabels6).toEqual([
      "Nov 28–Dec 2",
      "Dec 3–7",
      "Dec 8–12",
      "Dec 13–17",
      "Dec 18–22",
      "Dec 23–27",
    ]);

    await user.hover(screen.getByTestId("throughput-bucket-5"));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Dec 23 – Dec 27 (5d)");
  });

  it("renders date-range labels instead of Today for 90D (7-bucket and 6-bucket shapes)", async () => {
    const user = userEvent.setup();
    const fixedNow = new Date(2026, 11, 27, 12, 0, 0).getTime();
    const series7: RecruiterThroughputSeries = {
      labels: ["90d ago", "75d ago", "60d ago", "45d ago", "30d ago", "15d ago", "Today"],
      approved: [2, 4, 3, 5, 6, 8, 26],
      flagged: [0, 1, 0, 1, 0, 2, 1],
      approvedTotal: 54,
      flaggedTotal: 5,
    };

    const { rerender } = render(
      <RecruiterThroughputChart
        nowMs={fixedNow}
        series={series7}
        timeframe="90D"
      />,
    );

    const xAxis = screen.getByTestId("throughput-x-axis");
    expect(within(xAxis).queryByText("Today")).not.toBeInTheDocument();
    expect(within(xAxis).getByText("Dec 15–27")).toBeInTheDocument();

    await user.hover(screen.getByTestId("throughput-bucket-6"));
    const tooltip7 = screen.getByRole("tooltip");
    expect(tooltip7).toHaveTextContent("Dec 15 – Dec 27 (13d)");
    expect(tooltip7).not.toHaveTextContent("Today ·");

    const series6: RecruiterThroughputSeries = {
      labels: ["90d ago", "75d ago", "60d ago", "45d ago", "30d ago", "Today"],
      approved: [2, 4, 6, 8, 10, 12],
      flagged: [0, 0, 1, 0, 1, 0],
      approvedTotal: 42,
      flaggedTotal: 2,
    };

    rerender(
      <RecruiterThroughputChart
        nowMs={fixedNow}
        series={series6}
        timeframe="90D"
      />,
    );

    expect(within(screen.getByTestId("throughput-x-axis")).getByText("Nov 28–Dec 12")).toBeInTheDocument();
    expect(within(screen.getByTestId("throughput-x-axis")).getByText("Dec 13–27")).toBeInTheDocument();

    await user.hover(screen.getByTestId("throughput-bucket-5"));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Dec 13 – Dec 27 (15d)");
  });

  it("renders a clean empty state without chart SVG when all counts are zero", () => {
    const series: RecruiterThroughputSeries = {
      labels: ["6d ago", "5d ago", "4d ago", "3d ago", "2d ago", "Yesterday", "Today"],
      approved: [0, 0, 0, 0, 0, 0, 0],
      flagged: [0, 0, 0, 0, 0, 0, 0],
      approvedTotal: 0,
      flaggedTotal: 0,
    };

    render(<RecruiterThroughputChart series={series} timeframe="7D" />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "No evaluations in the last 7D",
    );
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByTestId("throughput-y-axis")).not.toBeInTheDocument();
    expect(screen.queryByText("40")).not.toBeInTheDocument();
  });
});
