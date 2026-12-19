"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const subscribeReducedMotion = (onStoreChange: () => void) => {
  if (typeof window === "undefined") return () => {};
  const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  mediaQuery.addEventListener("change", onStoreChange);
  return () => mediaQuery.removeEventListener("change", onStoreChange);
};

const getReducedMotionSnapshot = () =>
  typeof window !== "undefined" &&
  window.matchMedia(REDUCED_MOTION_QUERY).matches;

const getReducedMotionServerSnapshot = () => false;

const CODE_LINES = [
  "// Evidence stays inspectable",
  "match.explain()",
  "\u2192 criteria + weights + source evidence",
  "\u2192 recruiter review required",
] as const;

const FULL_COUNTS: readonly [number, number, number, number] = [
  CODE_LINES[0].length,
  CODE_LINES[1].length,
  CODE_LINES[2].length,
  CODE_LINES[3].length,
];

const EMPTY_COUNTS: readonly [number, number, number, number] = [0, 0, 0, 0];
const LINE_STAGGER_MS = [0, 60, 120, 180] as const;
const CHAR_DELAY_MS = 34;
const MATCH_PREFIX = "match";

export interface CodeTypewriterBoxProps {
  threshold?: number;
}

export function CodeTypewriterBox({
  threshold = 0.35,
}: CodeTypewriterBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );
  const [counts, setCounts] =
    useState<readonly [number, number, number, number]>(EMPTY_COUNTS);
  const [hasStarted, setHasStarted] = useState(false);

  const visibleCounts = prefersReducedMotion ? FULL_COUNTS : counts;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || prefersReducedMotion) return undefined;

    let started = false;
    let raf = 0;

    const startTyping = () => {
      if (started) return;
      started = true;
      setHasStarted(true);
      const startTime = performance.now();
      let prev: [number, number, number, number] = [0, 0, 0, 0];

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const next: [number, number, number, number] = [
          Math.min(
            FULL_COUNTS[0],
            Math.max(0, Math.floor((elapsed - LINE_STAGGER_MS[0]) / CHAR_DELAY_MS)),
          ),
          Math.min(
            FULL_COUNTS[1],
            Math.max(0, Math.floor((elapsed - LINE_STAGGER_MS[1]) / CHAR_DELAY_MS)),
          ),
          Math.min(
            FULL_COUNTS[2],
            Math.max(0, Math.floor((elapsed - LINE_STAGGER_MS[2]) / CHAR_DELAY_MS)),
          ),
          Math.min(
            FULL_COUNTS[3],
            Math.max(0, Math.floor((elapsed - LINE_STAGGER_MS[3]) / CHAR_DELAY_MS)),
          ),
        ];

        if (
          next[0] !== prev[0] ||
          next[1] !== prev[1] ||
          next[2] !== prev[2] ||
          next[3] !== prev[3]
        ) {
          prev = next;
          setCounts(next);
        }

        const done =
          next[0] >= FULL_COUNTS[0] &&
          next[1] >= FULL_COUNTS[1] &&
          next[2] >= FULL_COUNTS[2] &&
          next[3] >= FULL_COUNTS[3];

        if (!done) {
          raf = requestAnimationFrame(tick);
        }
      };

      raf = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          startTyping();
          observer.disconnect();
        }
      },
      { threshold },
    );
    observer.observe(container);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [prefersReducedMotion, threshold]);

  const line1 = CODE_LINES[0].slice(0, visibleCounts[0]);
  const line2 = CODE_LINES[1].slice(0, visibleCounts[1]);
  const line3 = CODE_LINES[2].slice(0, visibleCounts[2]);
  const line4 = CODE_LINES[3].slice(0, visibleCounts[3]);

  const renderCursor = (lineIndex: 0 | 1 | 2 | 3) => {
    if (prefersReducedMotion || !hasStarted) return null;
    const isTypingLine =
      visibleCounts[lineIndex] > 0 &&
      visibleCounts[lineIndex] < FULL_COUNTS[lineIndex];
    return (
      <span
        aria-hidden="true"
        className={`ml-0.5 inline-block h-[1.05em] w-[0.45ch] align-[-0.15em] rounded-[1px] bg-orange-600/75 transition-opacity duration-300 dark:bg-orange-400/75 ${
          isTypingLine ? "animate-pulse opacity-100" : "opacity-0"
        }`}
      />
    );
  };

  const line2MatchPart = line2.slice(0, MATCH_PREFIX.length);
  const line2RestPart = line2.slice(MATCH_PREFIX.length);

  return (
    <div
      ref={containerRef}
      className="mt-5 rounded-xl border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-relaxed dark:border-zinc-800 dark:bg-[#09090B] sm:text-xs"
    >
      <div className="sr-only">
        <p>{CODE_LINES[0]}</p>
        <p>{CODE_LINES[1]}</p>
        <p>{CODE_LINES[2]}</p>
        <p>{CODE_LINES[3]}</p>
      </div>

      <div className="relative" aria-hidden="true">
        {/* Static invisible sizer guarantees zero height shift while typing */}
        <div className="pointer-events-none invisible select-none">
          <p>{CODE_LINES[0]}</p>
          <p className="mt-2">{CODE_LINES[1]}</p>
          <p className="mt-1">{CODE_LINES[2]}</p>
          <p className="mt-1">{CODE_LINES[3]}</p>
        </div>

        <div className="absolute inset-0">
          <p className="text-zinc-600 dark:text-zinc-500">
            {line1 || "\u200B"}
            {renderCursor(0)}
          </p>
          <p className="mt-2 text-zinc-700 dark:text-zinc-300">
            {line2 ? (
              <>
                <span className="text-violet-700 dark:text-violet-400">
                  {line2MatchPart}
                </span>
                {line2RestPart}
              </>
            ) : (
              "\u200B"
            )}
            {renderCursor(1)}
          </p>
          <p className="mt-1 text-emerald-700 dark:text-emerald-400">
            {line3 || "\u200B"}
            {renderCursor(2)}
          </p>
          <p className="mt-1 text-zinc-600 dark:text-zinc-500">
            {line4 || "\u200B"}
            {renderCursor(3)}
          </p>
        </div>
      </div>
    </div>
  );
}

export default CodeTypewriterBox;
