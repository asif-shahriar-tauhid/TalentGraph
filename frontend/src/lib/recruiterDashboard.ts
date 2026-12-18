/** Returns days remaining until `closesAt`, 0 if passed, or null when open-ended. */
export function computeDaysRemaining(
  closesAt: string | null | undefined,
  nowMs: number,
): number | null {
  const closesMs = closesAt ? Date.parse(closesAt) : NaN;
  return Number.isFinite(closesMs)
    ? Math.max(0, Math.ceil((closesMs - nowMs) / 86_400_000))
    : null;
}

/** Formats an ISO timestamp as a short relative label against `nowMs`. */
export function formatRelativeTime(iso: string, nowMs: number): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
