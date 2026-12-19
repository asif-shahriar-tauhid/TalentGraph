import type { Clock } from "../../app/shared/clock";

const toEpochMs = (value: Date | number | string): number => {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(`Invalid FakeClock timestamp number: ${value}`);
    }
    return value;
  }
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid FakeClock timestamp: ${String(value)}`);
  }
  return ms;
};

/** Deterministic controllable clock for unit and boundary tests. */
export class FakeClock implements Clock {
  private readonly initialMs: number;
  private currentMs: number;

  constructor(initial: Date | number | string = "2026-01-01T00:00:00.000Z") {
    this.initialMs = toEpochMs(initial);
    this.currentMs = this.initialMs;
  }

  now(): Date {
    return new Date(this.currentMs);
  }

  nowMs(): number {
    return this.currentMs;
  }

  set(value: Date | number | string): void {
    this.currentMs = toEpochMs(value);
  }

  advance(ms: number): void {
    if (!Number.isFinite(ms)) {
      throw new Error(`Invalid advance duration: ${ms}`);
    }
    this.currentMs += ms;
  }

  advanceSeconds(secs: number): void {
    this.advance(secs * 1000);
  }

  reset(): void {
    this.currentMs = this.initialMs;
  }
}
