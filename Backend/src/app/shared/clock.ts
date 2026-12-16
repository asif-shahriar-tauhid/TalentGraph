/** Injectable clock interface so business rules never read Date.now() directly. */
export interface Clock {
  now(): Date;
  nowMs(): number;
}

/** Default production clock backed by the system wall clock. */
export const systemClock: Clock = {
  now: () => new Date(),
  nowMs: () => Date.now(),
};
