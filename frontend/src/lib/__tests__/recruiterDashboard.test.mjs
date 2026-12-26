import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { escapeCsvCell } from "../csv.ts";
import {
  computeDaysRemaining,
  computeMultiDayBucketSpan,
  computeNiceYAxis,
  formatRelativeTime,
  normalizeThroughputSeries,
} from "../recruiterDashboard.ts";

describe("computeDaysRemaining", () => {
  const nowMs = Date.parse("2026-12-18T12:00:00.000Z");

  it("returns null for missing or invalid closesAt", () => {
    assert.equal(computeDaysRemaining(null, nowMs), null);
    assert.equal(computeDaysRemaining(undefined, nowMs), null);
    assert.equal(computeDaysRemaining("not-a-date", nowMs), null);
  });

  it("clamps past deadlines to 0 and rounds remaining days up", () => {
    assert.equal(computeDaysRemaining("2026-12-17T12:00:00.000Z", nowMs), 0);
    assert.equal(computeDaysRemaining("2026-12-18T18:00:00.000Z", nowMs), 1);
    assert.equal(computeDaysRemaining("2026-12-23T12:00:00.000Z", nowMs), 5);
  });
});

describe("formatRelativeTime", () => {
  const nowMs = Date.parse("2026-12-18T12:00:00.000Z");

  it("formats seconds, minutes, hours, and handles invalid dates", () => {
    assert.equal(formatRelativeTime("2026-12-18T11:59:30.000Z", nowMs), "Just now");
    assert.equal(formatRelativeTime("2026-12-18T11:45:00.000Z", nowMs), "15m ago");
    assert.equal(formatRelativeTime("2026-12-18T09:00:00.000Z", nowMs), "3h ago");
    assert.equal(formatRelativeTime("bad-iso", nowMs), "");
  });
});

describe("escapeCsvCell", () => {
  it("neutralizes spreadsheet formula prefixes and quotes embedded quotes", () => {
    assert.equal(escapeCsvCell("=SUM(A1)"), `"'=SUM(A1)"`);
    assert.equal(escapeCsvCell("+1+1"), `"'+1+1"`);
    assert.equal(escapeCsvCell("-2"), `"'-2"`);
    assert.equal(escapeCsvCell("@cmd"), `"'@cmd"`);
    assert.equal(escapeCsvCell(" =1"), `"' =1"`);
    assert.equal(escapeCsvCell('"quoted"'), `"""quoted"""`);
    assert.equal(escapeCsvCell("Backend Engineer"), `"Backend Engineer"`);
  });
});

describe("computeNiceYAxis", () => {
  it("computes clean integer scales for small and large values", () => {
    assert.deepEqual(computeNiceYAxis(0), {
      max: 4,
      step: 1,
      ticks: [4, 3, 2, 1, 0],
    });
    assert.deepEqual(computeNiceYAxis(4), {
      max: 5,
      step: 1,
      ticks: [5, 4, 3, 2, 1, 0],
    });
    assert.deepEqual(computeNiceYAxis(6), {
      max: 8,
      step: 2,
      ticks: [8, 6, 4, 2, 0],
    });
    assert.deepEqual(computeNiceYAxis(22), {
      max: 30,
      step: 10,
      ticks: [30, 20, 10, 0],
    });
    assert.deepEqual(computeNiceYAxis(80), {
      max: 100,
      step: 20,
      ticks: [100, 80, 60, 40, 20, 0],
    });
  });
});

describe("computeMultiDayBucketSpan", () => {
  it("computes contiguous non-overlapping day spans for 7-bucket and 6-bucket windows", () => {
    const spans30x7 = Array.from({ length: 7 }, (_, i) =>
      computeMultiDayBucketSpan(i, 7, 30),
    );
    assert.deepEqual(
      spans30x7.map((s) => s.daySpan),
      [4, 4, 4, 5, 4, 4, 5],
    );
    assert.equal(
      spans30x7.reduce((sum, s) => sum + s.daySpan, 0),
      30,
    );
    assert.equal(spans30x7[6].endDaysAgo, 0);
    assert.equal(spans30x7[0].startDaysAgo, 29);

    const spans30x6 = Array.from({ length: 6 }, (_, i) =>
      computeMultiDayBucketSpan(i, 6, 30),
    );
    assert.deepEqual(
      spans30x6.map((s) => s.daySpan),
      [5, 5, 5, 5, 5, 5],
    );

    const spans90x7 = Array.from({ length: 7 }, (_, i) =>
      computeMultiDayBucketSpan(i, 7, 90),
    );
    assert.deepEqual(
      spans90x7.map((s) => s.daySpan),
      [12, 13, 13, 13, 13, 13, 13],
    );
    assert.equal(
      spans90x7.reduce((sum, s) => sum + s.daySpan, 0),
      90,
    );

    const spans90x6 = Array.from({ length: 6 }, (_, i) =>
      computeMultiDayBucketSpan(i, 6, 90),
    );
    assert.deepEqual(
      spans90x6.map((s) => s.daySpan),
      [15, 15, 15, 15, 15, 15],
    );
  });
});

describe("normalizeThroughputSeries", () => {
  it("keeps single-day labels for 7D and formats multi-day date ranges for 30D and 90D", () => {
    const nowMs = new Date(2026, 11, 27, 12, 0, 0).getTime();

    const result7d = normalizeThroughputSeries(
      {
        labels: ["2d ago", "Yesterday", "Today"],
        approved: [1, 4, 2],
        flagged: [0, 1, 0],
        approvedTotal: 7,
        flaggedTotal: 1,
      },
      "7D",
      nowMs,
    );

    assert.equal(result7d.hasData, true);
    assert.equal(result7d.approvedTotal, 7);
    assert.equal(result7d.flaggedTotal, 1);
    assert.equal(result7d.totalEvaluated, 8);
    assert.equal(result7d.maxValue, 4);
    assert.deepEqual(result7d.yAxis.ticks, [5, 4, 3, 2, 1, 0]);
    assert.equal(result7d.buckets[0].detailLabel, "2d ago · Dec 25");
    assert.equal(result7d.buckets[1].detailLabel, "Yesterday · Dec 26");
    assert.equal(result7d.buckets[2].label, "Today");
    assert.equal(result7d.buckets[2].detailLabel, "Today · Dec 27");

    // Current backend 30D (7 buckets)
    const result30d7 = normalizeThroughputSeries(
      {
        labels: ["30d ago", "25d ago", "20d ago", "15d ago", "10d ago", "5d ago", "Today"],
        approved: [1, 2, 1, 3, 2, 4, 5],
        flagged: [0, 1, 0, 0, 1, 0, 1],
        approvedTotal: 18,
        flaggedTotal: 3,
      },
      "30D",
      nowMs,
    );
    assert.deepEqual(
      result30d7.buckets.map((b) => b.label),
      ["Nov 28–Dec 1", "Dec 2–5", "Dec 6–9", "Dec 10–14", "Dec 15–18", "Dec 19–22", "Dec 23–27"],
    );
    assert.equal(result30d7.buckets[6].detailLabel, "Dec 23 – Dec 27 (5d)");
    assert.equal(result30d7.buckets.some((b) => b.label === "Today"), false);
    assert.equal(result30d7.approvedTotal, 18);
    assert.equal(result30d7.flaggedTotal, 3);

    // Future equal 6-bucket 30D
    const result30d6 = normalizeThroughputSeries(
      {
        labels: ["30d ago", "25d ago", "20d ago", "15d ago", "10d ago", "Today"],
        approved: [1, 2, 3, 2, 4, 5],
        flagged: [0, 0, 1, 0, 0, 1],
        approvedTotal: 17,
        flaggedTotal: 2,
      },
      "30D",
      nowMs,
    );
    assert.deepEqual(
      result30d6.buckets.map((b) => b.label),
      ["Nov 28–Dec 2", "Dec 3–7", "Dec 8–12", "Dec 13–17", "Dec 18–22", "Dec 23–27"],
    );
    assert.equal(
      result30d6.buckets.every((b) => b.detailLabel.endsWith("(5d)")),
      true,
    );

    // Current backend 90D (7 buckets)
    const result90d7 = normalizeThroughputSeries(
      {
        labels: ["90d ago", "75d ago", "60d ago", "45d ago", "30d ago", "15d ago", "Today"],
        approved: [2, 4, 3, 5, 6, 8, 26],
        flagged: [0, 1, 0, 1, 0, 2, 1],
        approvedTotal: 54,
        flaggedTotal: 5,
      },
      "90D",
      nowMs,
    );
    assert.equal(result90d7.buckets[6].label, "Dec 15–27");
    assert.equal(result90d7.buckets[6].detailLabel, "Dec 15 – Dec 27 (13d)");
    assert.equal(result90d7.buckets.some((b) => b.label === "Today"), false);
    assert.equal(result90d7.approvedTotal, 54);
    assert.equal(result90d7.flaggedTotal, 5);

    // Future equal 6-bucket 90D
    const result90d6 = normalizeThroughputSeries(
      {
        labels: ["90d ago", "75d ago", "60d ago", "45d ago", "30d ago", "Today"],
        approved: [2, 4, 6, 8, 10, 12],
        flagged: [0, 0, 1, 0, 1, 0],
        approvedTotal: 42,
        flaggedTotal: 2,
      },
      "90D",
      nowMs,
    );
    assert.equal(result90d6.buckets[4].label, "Nov 28–Dec 12");
    assert.equal(result90d6.buckets[5].label, "Dec 13–27");
    assert.equal(result90d6.buckets[5].detailLabel, "Dec 13 – Dec 27 (15d)");

    const empty = normalizeThroughputSeries(
      {
        labels: ["6d ago", "Today"],
        approved: [0, 0],
        flagged: [0, 0],
        approvedTotal: 0,
        flaggedTotal: 0,
      },
      "7D",
      nowMs,
    );
    assert.equal(empty.hasData, false);
    assert.equal(empty.totalEvaluated, 0);
  });
});
