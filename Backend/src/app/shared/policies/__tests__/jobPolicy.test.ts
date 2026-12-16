import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JobStatus } from "../../../../generated/prisma/enums";
import { FakeClock } from "../../../../test/fakes/fakeClock";
import { isJobOpen } from "../jobPolicy";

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
