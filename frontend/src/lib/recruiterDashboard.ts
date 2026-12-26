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

export type ThroughputTimeframe = "7D" | "30D" | "90D";

export interface ThroughputSeriesInput {
  labels: string[];
  approved: number[];
  flagged: number[];
  approvedTotal: number;
  flaggedTotal: number;
}

export interface ThroughputYAxisScale {
  max: number;
  step: number;
  ticks: number[];
}

export interface NormalizedThroughputBucket {
  index: number;
  label: string;
  detailLabel: string;
  approved: number;
  flagged: number;
  total: number;
  daySpan?: number;
}

export interface BucketDaySpan {
  startDaysAgo: number;
  endDaysAgo: number;
  daySpan: number;
}

export interface NormalizedThroughputSeries {
  buckets: NormalizedThroughputBucket[];
  approvedTotal: number;
  flaggedTotal: number;
  totalEvaluated: number;
  maxValue: number;
  hasData: boolean;
  yAxis: ThroughputYAxisScale;
}

const NICE_STEP_MULTIPLIERS = [1, 2, 2.5, 5] as const;
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** Computes a clean integer Y-axis scale where peaks occupy ~70-85% of chart height. */
export function computeNiceYAxis(rawMax: number): ThroughputYAxisScale {
  const safeMax = Number.isFinite(rawMax) && rawMax > 0 ? Math.ceil(rawMax) : 0;

  if (safeMax <= 3) {
    return { max: 4, step: 1, ticks: [4, 3, 2, 1, 0] };
  }

  const minCeiling = Math.ceil(safeMax / 0.85);
  const baseMag = 10 ** Math.floor(Math.log10(Math.max(1, minCeiling / 4)));
  const candidateSteps = new Set<number>();

  for (const mag of [baseMag / 10, baseMag, baseMag * 10]) {
    for (const multiplier of NICE_STEP_MULTIPLIERS) {
      const candidate = mag * multiplier;
      if (Number.isInteger(candidate) && candidate >= 1) {
        candidateSteps.add(candidate);
      }
    }
  }

  const sortedSteps = Array.from(candidateSteps).sort((a, b) => a - b);

  let chosen: { max: number; step: number; intervals: number } | null = null;

  for (const step of sortedSteps) {
    for (const intervals of [3, 4, 5]) {
      const max = step * intervals;
      if (max < minCeiling) continue;

      if (
        chosen === null ||
        max < chosen.max ||
        (max === chosen.max &&
          ((intervals >= 4 && chosen.intervals < 4) ||
            (intervals >= 4 &&
              chosen.intervals >= 4 &&
              intervals > chosen.intervals)))
      ) {
        chosen = { max, step, intervals };
      }
    }
  }

  if (!chosen) {
    const fallbackStep = Math.ceil(minCeiling / 4);
    chosen = { max: fallbackStep * 4, step: fallbackStep, intervals: 4 };
  }

  const ticks: number[] = [];
  for (let i = chosen.intervals; i >= 0; i -= 1) {
    ticks.push(chosen.step * i);
  }

  return { max: chosen.max, step: chosen.step, ticks };
}

function getLocalDateDaysAgo(nowMs: number, daysAgo: number): Date {
  const base = new Date(nowMs);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() - daysAgo);
}

function formatMonthDay(date: Date): string {
  return `${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}`;
}

function formatCompactDateRange(start: Date, end: Date): string {
  if (
    start.getFullYear() === end.getFullYear() &&
    start.getMonth() === end.getMonth()
  ) {
    return `${SHORT_MONTHS[start.getMonth()]} ${start.getDate()}–${end.getDate()}`;
  }
  return `${formatMonthDay(start)}–${formatMonthDay(end)}`;
}

function formatTooltipDateRange(start: Date, end: Date, daySpan: number): string {
  return `${formatMonthDay(start)} – ${formatMonthDay(end)} (${daySpan}d)`;
}

function isRelativeBucketLabel(label: string): boolean {
  return /^(today|yesterday|\d+d ago)$/i.test(label.trim());
}

/**
 * Inverts the backend bucket assignment `idx(d) = (count - 1) - Math.floor((d * count) / windowDays)`
 * to return the exact inclusive day range `[startDaysAgo, endDaysAgo]` covered by bucket `index`.
 */
export function computeMultiDayBucketSpan(
  index: number,
  count: number,
  windowDays: number,
): BucketDaySpan {
  const safeCount = Math.max(1, Math.floor(count));
  const safeWindow = Math.max(1, Math.floor(windowDays));
  const safeIndex = Math.min(safeCount - 1, Math.max(0, Math.floor(index)));
  const k = safeCount - 1 - safeIndex;
  const endDaysAgo = Math.ceil((k * safeWindow) / safeCount);
  const startDaysAgo = Math.min(
    safeWindow - 1,
    Math.ceil(((k + 1) * safeWindow) / safeCount) - 1,
  );
  const clampedStart = Math.max(endDaysAgo, startDaysAgo);
  return {
    startDaysAgo: clampedStart,
    endDaysAgo,
    daySpan: clampedStart - endDaysAgo + 1,
  };
}

/** Enhances relative single-day bucket labels with local calendar dates when `nowMs` is available. */
export function formatThroughputBucketDetailLabel(
  label: string,
  _timeframe: ThroughputTimeframe,
  nowMs?: number,
): string {
  if (typeof nowMs !== "number" || !Number.isFinite(nowMs)) {
    return label;
  }

  const trimmed = label.trim();
  if (/^today$/i.test(trimmed)) {
    return `${trimmed} · ${formatMonthDay(getLocalDateDaysAgo(nowMs, 0))}`;
  }
  if (/^yesterday$/i.test(trimmed)) {
    return `${trimmed} · ${formatMonthDay(getLocalDateDaysAgo(nowMs, 1))}`;
  }
  const daysAgoMatch = /^(\d+)d ago$/i.exec(trimmed);
  if (daysAgoMatch) {
    const days = Number(daysAgoMatch[1]);
    if (Number.isFinite(days)) {
      return `${trimmed} · ${formatMonthDay(getLocalDateDaysAgo(nowMs, days))}`;
    }
  }

  return label;
}

function toSafeCount(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : 0;
}

/** Normalizes a backend throughput series into aligned buckets, totals, and Y-axis scale. */
export function normalizeThroughputSeries(
  series: ThroughputSeriesInput,
  timeframe: ThroughputTimeframe,
  nowMs?: number,
): NormalizedThroughputSeries {
  const count = Math.max(
    series.labels.length,
    series.approved.length,
    series.flagged.length,
  );
  const hasFiniteNow = typeof nowMs === "number" && Number.isFinite(nowMs);
  const isMultiDay = timeframe === "30D" || timeframe === "90D";
  const windowDays = timeframe === "30D" ? 30 : 90;
  const usesRelativeLabels =
    count > 0 &&
    series.labels.length > 0 &&
    series.labels.every(isRelativeBucketLabel);

  const buckets: NormalizedThroughputBucket[] = [];
  let approvedSum = 0;
  let flaggedSum = 0;
  let maxValue = 0;

  for (let index = 0; index < count; index += 1) {
    const rawLabel = series.labels[index] ?? `Bucket ${index + 1}`;
    let label = rawLabel;
    let detailLabel = rawLabel;
    let daySpan: number | undefined;

    if (isMultiDay && usesRelativeLabels) {
      const span = computeMultiDayBucketSpan(index, count, windowDays);
      daySpan = span.daySpan;

      if (hasFiniteNow) {
        const startDate = getLocalDateDaysAgo(nowMs, span.startDaysAgo);
        const endDate = getLocalDateDaysAgo(nowMs, span.endDaysAgo);
        label = formatCompactDateRange(startDate, endDate);
        detailLabel = formatTooltipDateRange(startDate, endDate, span.daySpan);
      } else {
        label =
          span.endDaysAgo === 0
            ? `Last ${span.daySpan}d`
            : `${span.startDaysAgo}–${span.endDaysAgo}d ago`;
        detailLabel = `${label} (${span.daySpan}d)`;
      }
    } else if (!isMultiDay) {
      detailLabel = formatThroughputBucketDetailLabel(
        rawLabel,
        timeframe,
        nowMs,
      );
      daySpan = 1;
    }

    const approved = toSafeCount(series.approved[index]);
    const flagged = toSafeCount(series.flagged[index]);
    const total = approved + flagged;

    approvedSum += approved;
    flaggedSum += flagged;
    if (approved > maxValue) maxValue = approved;
    if (flagged > maxValue) maxValue = flagged;

    buckets.push({
      index,
      label,
      detailLabel,
      approved,
      flagged,
      total,
      ...(daySpan !== undefined ? { daySpan } : {}),
    });
  }

  const approvedTotal =
    approvedSum > 0 || buckets.length > 0
      ? approvedSum
      : toSafeCount(series.approvedTotal);
  const flaggedTotal =
    flaggedSum > 0 || buckets.length > 0
      ? flaggedSum
      : toSafeCount(series.flaggedTotal);
  const totalEvaluated = approvedTotal + flaggedTotal;

  return {
    buckets,
    approvedTotal,
    flaggedTotal,
    totalEvaluated,
    maxValue,
    hasData: totalEvaluated > 0,
    yAxis: computeNiceYAxis(maxValue),
  };
}
