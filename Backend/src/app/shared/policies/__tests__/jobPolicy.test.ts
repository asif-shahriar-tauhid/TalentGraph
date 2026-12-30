import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JobStatus } from "../../../../generated/prisma/enums";
import { AppError } from "../../../utils/AppError";
import { FakeClock } from "../../../../test/fakes/fakeClock";
import {
  assertClosesAtOpenForPublish,
  assertValidClosesAtOrNull,
  isJobOpen,
  parseClosesAtInput,
} from "../jobPolicy";

describe("isJobOpen policy", () => {
  const closesAt = new Date("2026-06-15T12:00:00.000Z");

  it("is open at closesAt - 1ms and closed at closesAt and closesAt + 1ms for ACTIVE jobs", () => {
    const clock = new FakeClock(closesAt.getTime() - 1);
    const job = { status: JobStatus.ACTIVE, closesAt };

    assert.equal(isJobOpen(job, clock.now()), true);

    clock.advance(1);
    assert.equal(clock.nowMs(), closesAt.getTime());
    assert.equal(isJobOpen(job, clock.now()), false);

    clock.advance(1);
    assert.equal(clock.nowMs(), closesAt.getTime() + 1);
    assert.equal(isJobOpen(job, clock.now()), false);
  });

  it("is open when ACTIVE and closesAt is null or undefined", () => {
    const clock = new FakeClock(closesAt);
    assert.equal(isJobOpen({ status: JobStatus.ACTIVE, closesAt: null }, clock.now()), true);
    assert.equal(
      isJobOpen({ status: JobStatus.ACTIVE, closesAt: undefined }, clock.now()),
      true,
    );
  });

  it("is closed for every non-ACTIVE job status across null and all deadline boundaries", () => {
    const nonActiveStatuses: JobStatus[] = [
      JobStatus.DRAFT,
      JobStatus.PENDING_VERIFICATION,
      JobStatus.CLOSED,
      JobStatus.ARCHIVED,
    ];
    const probeTimes = [
      new Date(closesAt.getTime() - 1),
      closesAt,
      new Date(closesAt.getTime() + 1),
    ];

    for (const status of nonActiveStatuses) {
      assert.equal(
        isJobOpen({ status, closesAt: null }, probeTimes[0]),
        false,
        `expected ${status} with null closesAt to be closed`,
      );
      for (const now of probeTimes) {
        assert.equal(
          isJobOpen({ status, closesAt }, now),
          false,
          `expected ${status} at ${now.toISOString()} to be closed`,
        );
      }
    }
  });

  it("accepts ISO string closesAt and rejects invalid Date inputs safely", () => {
    const iso = "2026-06-15T12:00:00.000Z";
    assert.equal(
      isJobOpen({ status: JobStatus.ACTIVE, closesAt: iso }, new Date(closesAt.getTime() - 1)),
      true,
    );
    assert.equal(
      isJobOpen({ status: JobStatus.ACTIVE, closesAt: iso }, closesAt),
      false,
    );
    assert.equal(
      isJobOpen({ status: JobStatus.ACTIVE, closesAt: "not-a-date" }, closesAt),
      false,
    );
    assert.equal(
      isJobOpen({ status: JobStatus.ACTIVE, closesAt }, new Date("invalid")),
      false,
    );
  });
});

describe("parseClosesAtInput & assertClosesAtOpenForPublish", () => {
  it("normalizes date-only strings to end-of-day UTC and preserves Date/ISO/null inputs", () => {
    const normalized = parseClosesAtInput("2026-12-29");
    assert.ok(normalized instanceof Date);
    assert.equal(normalized.toISOString(), "2026-12-29T23:59:59.999Z");

    const trimmed = parseClosesAtInput("  2026-12-29  ");
    assert.equal(trimmed?.toISOString(), "2026-12-29T23:59:59.999Z");

    const iso = parseClosesAtInput("2026-12-29T10:15:30.000Z");
    assert.equal(iso?.toISOString(), "2026-12-29T10:15:30.000Z");

    const dateObj = new Date("2026-12-30T00:00:00.000Z");
    assert.equal(parseClosesAtInput(dateObj), dateObj);

    assert.equal(parseClosesAtInput(null), null);
    assert.equal(parseClosesAtInput(undefined), null);
    assert.equal(parseClosesAtInput(""), null);
    assert.equal(parseClosesAtInput("   "), null);

    const leapDay = parseClosesAtInput("2028-02-29");
    assert.ok(leapDay instanceof Date);
    assert.equal(leapDay.toISOString(), "2028-02-29T23:59:59.999Z");

    const tzOffset = parseClosesAtInput("2026-02-28T23:00:00-05:00");
    assert.ok(tzOffset instanceof Date);
    assert.equal(tzOffset.toISOString(), "2026-03-01T04:00:00.000Z");
  });

  it("rejects invalid calendar dates instead of silently rolling over", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    for (const invalidInput of [
      "2026-02-31",
      "2026-02-29",
      "2026-04-31",
      "2026-13-01",
      "2026-02-31T23:59:59.999Z",
    ]) {
      const parsed = parseClosesAtInput(invalidInput);
      assert.ok(parsed instanceof Date, `expected Date for ${invalidInput}`);
      assert.equal(
        Number.isNaN(parsed.getTime()),
        true,
        `expected Invalid Date for ${invalidInput}, got ${String(parsed)}`,
      );
      assert.throws(
        () => assertClosesAtOpenForPublish(parsed, now),
        (err: unknown) =>
          err instanceof AppError &&
          err.statusCode === 400 &&
          err.message === "Closing date must be in the future to publish an active job.",
      );
    }
  });

  it("enforces strict closesAt > now boundaries for publishing", () => {
    const now = new Date("2026-12-29T09:00:00.000Z");

    assert.doesNotThrow(() => assertClosesAtOpenForPublish(null, now));
    assert.doesNotThrow(() => assertClosesAtOpenForPublish(undefined, now));
    assert.doesNotThrow(() =>
      assertClosesAtOpenForPublish(new Date(now.getTime() + 1), now),
    );

    for (const bad of [
      new Date(now.getTime() - 1),
      now,
      new Date("invalid"),
    ]) {
      assert.throws(
        () => assertClosesAtOpenForPublish(bad, now),
        (err: unknown) =>
          err instanceof AppError &&
          err.statusCode === 400 &&
          err.message === "Closing date must be in the future to publish an active job.",
      );
    }

    assert.throws(
      () => assertClosesAtOpenForPublish(new Date(now.getTime() + 1), new Date("invalid")),
      (err: unknown) => err instanceof AppError && err.statusCode === 400,
    );

    const endOfDay = parseClosesAtInput("2026-12-29");
    assert.doesNotThrow(() =>
      assertClosesAtOpenForPublish(endOfDay, new Date("2026-12-29T23:59:59.998Z")),
    );
    assert.throws(
      () => assertClosesAtOpenForPublish(endOfDay, new Date("2026-12-29T23:59:59.999Z")),
      (err: unknown) => err instanceof AppError && err.statusCode === 400,
    );
  });

  it("WS-01 BVA: assertValidClosesAtOrNull and calendar/format boundaries", () => {
    assert.doesNotThrow(() => assertValidClosesAtOrNull(null));
    assert.doesNotThrow(() => assertValidClosesAtOrNull(undefined));
    assert.doesNotThrow(() => assertValidClosesAtOrNull(new Date(0)));
    assert.doesNotThrow(() => assertValidClosesAtOrNull(new Date("9999-12-31T23:59:59.999Z")));
    assert.throws(
      () => assertValidClosesAtOrNull(new Date(Number.NaN)),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 400 &&
        err.message === "closesAt must be a valid date.",
    );

    const validCases: Array<[string | Date | null | undefined, string | null]> = [
      ["2026-02-28", "2026-02-28T23:59:59.999Z"],
      ["2028-02-29", "2028-02-29T23:59:59.999Z"],
      ["9999-12-31", "9999-12-31T23:59:59.999Z"],
      ["1970-01-01T00:00:00.000Z", "1970-01-01T00:00:00.000Z"],
      [new Date(0), "1970-01-01T00:00:00.000Z"],
      ["2026-12-29T23:59:59.999+06:00", "2026-12-29T17:59:59.999Z"],
      ["2026-12-29T23:59:59.999-08:00", "2026-12-30T07:59:59.999Z"],
      ["", null],
      ["   ", null],
      [null, null],
      [undefined, null],
    ];
    for (const [input, expectedIso] of validCases) {
      const parsed = parseClosesAtInput(input);
      assertValidClosesAtOrNull(parsed);
      assert.equal(parsed ? parsed.toISOString() : null, expectedIso, `input=${String(input)}`);
    }

    const invalidCases = [
      "2026-02-29",
      "2026-02-31",
      "2028-02-30",
      "2026-13-01",
      "2026-00-10",
      "2026-04-31",
      "not-a-date",
      "2026-12-29T25:00:00Z",
      "NaN",
    ];
    for (const input of invalidCases) {
      const parsed = parseClosesAtInput(input);
      assert.ok(parsed instanceof Date, `expected Date for ${input}`);
      assert.equal(Number.isNaN(parsed.getTime()), true, `expected Invalid Date for ${input}`);
      assert.throws(
        () => assertValidClosesAtOrNull(parsed),
        (err: unknown) =>
          err instanceof AppError &&
          err.statusCode === 400 &&
          err.message === "closesAt must be a valid date.",
      );
    }
  });

  it("WS-01 Stress: 1,200 parallel mixed parseClosesAtInput calls stay fast and drift-free", async () => {
    const samples = [
      "2026-02-28",
      "2026-02-29",
      "2026-02-31",
      "2028-02-29",
      "2028-02-30",
      "2026-13-01",
      "2026-00-10",
      "2026-04-31",
      "2026-12-29T23:59:59.999+06:00",
      "2026-12-29T23:59:59.999-08:00",
      "not-a-date",
      "2026-12-29",
    ];
    const start = performance.now();
    const results = await Promise.all(
      Array.from({ length: 1200 }, (_, i) => Promise.resolve(parseClosesAtInput(samples[i % samples.length]))),
    );
    const elapsedMs = performance.now() - start;

    assert.equal(results.length, 1200);
    assert.ok(elapsedMs < 200, `Expected <200ms, got ${elapsedMs.toFixed(1)}ms`);
    for (let i = 0; i < 1200; i += samples.length) {
      assert.equal(results[i]?.toISOString(), "2026-02-28T23:59:59.999Z");
      assert.equal(Number.isNaN(results[i + 2]?.getTime()), true);
      assert.equal(results[i + 3]?.toISOString(), "2028-02-29T23:59:59.999Z");
      assert.equal(results[i + 8]?.toISOString(), "2026-12-29T17:59:59.999Z");
      assert.equal(results[i + 9]?.toISOString(), "2026-12-30T07:59:59.999Z");
      assert.equal(results[i + 11]?.toISOString(), "2026-12-29T23:59:59.999Z");
    }
  });
});
