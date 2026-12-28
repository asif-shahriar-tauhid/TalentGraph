"use client";

import { Activity } from "lucide-react";
import { useId, useMemo, useState, type CSSProperties } from "react";
import {
  normalizeThroughputSeries,
  type ThroughputTimeframe,
} from "@/lib/recruiterDashboard";
import type { RecruiterThroughputSeries } from "@/types";

export interface RecruiterThroughputChartProps {
  series: RecruiterThroughputSeries;
  timeframe: ThroughputTimeframe;
  nowMs?: number;
}

const PAD_PCT = 4;
const SVG_WIDTH = 1000;
const SVG_HEIGHT = 400;

function getXPct(index: number, count: number): number {
  if (count <= 1) return 50;
  return PAD_PCT + (index / (count - 1)) * (100 - 2 * PAD_PCT);
}

function getYPct(value: number, max: number): number {
  if (max <= 0) return 100;
  return (1 - Math.min(value, max) / max) * 100;
}

export function RecruiterThroughputChart({
  series,
  timeframe,
  nowMs,
}: RecruiterThroughputChartProps) {
  const rawId = useId();
  const gradientId = `approved-area-${rawId.replace(/:/g, "")}`;
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [fallbackNowMs] = useState(() => Date.now());
  const effectiveNowMs = nowMs ?? fallbackNowMs;

  const normalized = useMemo(
    () => normalizeThroughputSeries(series, timeframe, effectiveNowMs),
    [series, timeframe, effectiveNowMs],
  );

  if (!normalized.hasData) {
    return (
      <div
        className="flex min-h-48 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-[#F8FAFC] px-4 py-6 text-center dark:border-white/[0.1] dark:bg-[#0B0C0E]/60"
        role="status"
      >
        <span className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-400">
          <Activity aria-hidden="true" className="size-4" />
        </span>
        <p className="mt-3 text-sm font-medium text-[#090D16] dark:text-white">
          No evaluations in the last {timeframe}
        </p>
        <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
          Approved rankings and flagged reviews will appear automatically once
          applications or assessments are evaluated in this window.
        </p>
      </div>
    );
  }

  const { buckets, yAxis } = normalized;
  const count = buckets.length;
  const activeBucket =
    activeIndex !== null && activeIndex >= 0 && activeIndex < count
      ? buckets[activeIndex]
      : null;
  const activeXPct = activeBucket ? getXPct(activeBucket.index, count) : 0;

  const approvedPoints = buckets
    .map((bucket) => {
      const x = getXPct(bucket.index, count) * (SVG_WIDTH / 100);
      const y = getYPct(bucket.approved, yAxis.max) * (SVG_HEIGHT / 100);
      return `${x},${y}`;
    })
    .join(" ");

  const flaggedPoints = buckets
    .map((bucket) => {
      const x = getXPct(bucket.index, count) * (SVG_WIDTH / 100);
      const y = getYPct(bucket.flagged, yAxis.max) * (SVG_HEIGHT / 100);
      return `${x},${y}`;
    })
    .join(" ");

  const firstX = getXPct(0, count) * (SVG_WIDTH / 100);
  const lastX = getXPct(count - 1, count) * (SVG_WIDTH / 100);
  const areaPoints = `${firstX},${SVG_HEIGHT} ${approvedPoints} ${lastX},${SVG_HEIGHT}`;

  const bucketSlotWidthPct =
    count <= 1 ? 100 : Math.min(100 / count, (100 - 2 * PAD_PCT) / (count - 1));
  const hasRangeLabels = buckets.some((bucket) => bucket.label.includes("–"));

  const tooltipStyle: CSSProperties =
    activeXPct < 30
      ? { left: `${Math.max(2, activeXPct)}%` }
      : activeXPct > 70
        ? { right: `${Math.max(2, 100 - activeXPct)}%` }
        : { left: `${activeXPct}%`, transform: "translateX(-50%)" };

  return (
    <div
      className="flex w-full min-w-0 items-stretch pt-2"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setActiveIndex(null);
        }
      }}
      onMouseLeave={() => setActiveIndex(null)}
    >
      <div
        aria-hidden="true"
        className="relative h-44 w-8 shrink-0 select-none sm:h-48 sm:w-10"
        data-testid="throughput-y-axis"
      >
        {yAxis.ticks.map((tick, index) => {
          const topPct =
            yAxis.ticks.length <= 1
              ? 0
              : (index / (yAxis.ticks.length - 1)) * 100;
          return (
            <span
              className="absolute right-0 -translate-y-1/2 pr-2 font-mono text-[11px] leading-none tabular-nums text-slate-600 dark:text-zinc-400"
              key={tick}
              style={{ top: `${topPct}%` }}
            >
              {tick}
            </span>
          );
        })}
      </div>

      <div className="min-w-0 flex-1">
        <div className="relative h-44 w-full min-w-0 sm:h-48">
          <svg
            aria-label={`Candidate evaluation throughput for the last ${timeframe}`}
            className="block size-full overflow-visible"
            preserveAspectRatio="none"
            role="img"
            viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#F97316" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#F97316" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {yAxis.ticks.map((tick, index) => {
              const isBaseline = index === yAxis.ticks.length - 1;
              if (isBaseline) return null;
              const y =
                yAxis.ticks.length <= 1
                  ? 0
                  : (index / (yAxis.ticks.length - 1)) * SVG_HEIGHT;
              return (
                <line
                  className="stroke-slate-200 dark:stroke-white/[0.08]"
                  key={tick}
                  strokeDasharray="4 4"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                  x1="0"
                  x2={SVG_WIDTH}
                  y1={y}
                  y2={y}
                />
              );
            })}

            <line
              className="stroke-slate-300 dark:stroke-white/[0.16]"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
              x1="0"
              x2={SVG_WIDTH}
              y1={SVG_HEIGHT}
              y2={SVG_HEIGHT}
            />

            {count >= 2 && (
              <polygon fill={`url(#${gradientId})`} points={areaPoints} />
            )}

            {count >= 2 && (
              <polyline
                className="stroke-[#E85D04] dark:stroke-[#F97316]"
                fill="none"
                points={approvedPoints}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.5"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {count >= 2 && (
              <polyline
                className="stroke-[#E11D48] dark:stroke-[#FB7185]"
                fill="none"
                points={flaggedPoints}
                strokeDasharray="6 4"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>

          {activeBucket !== null && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-slate-400/70 dark:bg-zinc-500/70"
              style={{ left: `${activeXPct}%` }}
            />
          )}

          {buckets.map((bucket) => {
            const xPct = getXPct(bucket.index, count);
            const approvedYPct = getYPct(bucket.approved, yAxis.max);
            const flaggedYPct = getYPct(bucket.flagged, yAxis.max);
            const isActive = activeIndex === bucket.index;
            const overlaps = bucket.approved === bucket.flagged;

            return (
              <span className="pointer-events-none" key={`markers-${bucket.index}`}>
                <span
                  aria-hidden="true"
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#E11D48] transition-all dark:border-[#FB7185] ${
                    overlaps
                      ? isActive
                        ? "size-4 bg-transparent ring-4 ring-[#FB7185]/25"
                        : "size-3.5 bg-transparent"
                      : isActive
                        ? "size-3.5 bg-white ring-4 ring-[#FB7185]/25 dark:bg-[#121417]"
                        : "size-2.5 bg-white dark:bg-[#121417]"
                  }`}
                  style={{ left: `${xPct}%`, top: `${flaggedYPct}%` }}
                />
                <span
                  aria-hidden="true"
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#E85D04] transition-all dark:border-[#121417] dark:bg-[#F97316] ${
                    isActive ? "size-3.5 ring-4 ring-[#F97316]/25" : "size-2.5"
                  }`}
                  style={{ left: `${xPct}%`, top: `${approvedYPct}%` }}
                />
              </span>
            );
          })}

          {buckets.map((bucket) => {
            const xPct = getXPct(bucket.index, count);
            return (
              <button
                aria-label={`${bucket.detailLabel}: ${bucket.approved} Approved & Ranked, ${bucket.flagged} Flagged for Review, ${bucket.total} total`}
                className="absolute inset-y-0 -translate-x-1/2 cursor-pointer rounded bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4621A]/70 focus-visible:ring-inset"
                data-testid={`throughput-bucket-${bucket.index}`}
                key={`hit-${bucket.index}`}
                onClick={() =>
                  setActiveIndex((prev) =>
                    prev === bucket.index ? null : bucket.index,
                  )
                }
                onFocus={() => setActiveIndex(bucket.index)}
                onMouseEnter={() => setActiveIndex(bucket.index)}
                style={{
                  left: `${xPct}%`,
                  width: `${bucketSlotWidthPct}%`,
                }}
                type="button"
              />
            );
          })}

          {activeBucket !== null && (
            <div
              className="pointer-events-none absolute top-1.5 z-20 min-w-[184px] max-w-[240px] rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-lg dark:border-white/[0.12] dark:bg-[#181B20]/95"
              role="tooltip"
              style={tooltipStyle}
            >
              <p className="font-mono text-[11px] font-semibold text-[#090D16] dark:text-white">
                {activeBucket.detailLabel}
              </p>
              <div className="mt-1.5 space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-zinc-300">
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full bg-[#E85D04] dark:bg-[#F97316]"
                    />
                    Approved &amp; Ranked
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[#090D16] dark:text-white">
                    {activeBucket.approved}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-zinc-300">
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full border-2 border-[#E11D48] bg-white dark:border-[#FB7185] dark:bg-[#181B20]"
                    />
                    Flagged for Review
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[#090D16] dark:text-white">
                    {activeBucket.flagged}
                  </span>
                </div>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-3 border-t border-slate-200 pt-1.5 dark:border-white/[0.08]">
                <span className="font-medium text-slate-600 dark:text-zinc-400">
                  Total
                </span>
                <span className="font-mono font-semibold tabular-nums text-[#090D16] dark:text-white">
                  {activeBucket.total}
                </span>
              </div>
            </div>
          )}
        </div>

        <div
          className="relative mt-2.5 h-5 w-full min-w-0 select-none"
          data-testid="throughput-x-axis"
        >
          {buckets.map((bucket) => {
            const isFirst = bucket.index === 0;
            const isLast = count > 1 && bucket.index === count - 1;
            const xPct = getXPct(bucket.index, count);
            const hideOnNarrow =
              count === 6
                ? bucket.index !== 0 &&
                  bucket.index !== 2 &&
                  bucket.index !== 5
                : count >= 7 &&
                  !isFirst &&
                  !isLast &&
                  bucket.index % 2 === 1;
            const responsiveDisplayClass = hideOnNarrow
              ? hasRangeLabels
                ? "hidden md:block"
                : "hidden sm:block"
              : "block";
            const labelSizeClass = hasRangeLabels
              ? "text-[10px] lg:text-[11px]"
              : "text-[11px]";
            const isActive = activeIndex === bucket.index;

            const style: CSSProperties = isFirst
              ? { left: 0 }
              : isLast
                ? { right: 0 }
                : { left: `${xPct}%`, transform: "translateX(-50%)" };

            return (
              <span
                className={`absolute top-0 whitespace-nowrap font-mono leading-none transition-colors ${labelSizeClass} ${responsiveDisplayClass} ${isFirst ? "text-left" : isLast ? "text-right" : "text-center"} ${
                  isActive
                    ? "font-semibold text-[#090D16] dark:text-white"
                    : "text-slate-600 dark:text-zinc-400"
                }`}
                key={`label-${bucket.index}`}
                style={style}
              >
                {bucket.label}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
