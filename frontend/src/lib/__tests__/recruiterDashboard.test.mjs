import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { escapeCsvCell } from "../csv.ts";
import { computeDaysRemaining, formatRelativeTime } from "../recruiterDashboard.ts";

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
