"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { gsap } from "gsap";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export interface WeightBarItem {
  label: string;
  value: string;
  percent: number;
  color: string;
}

export interface AnimatedWeightBarsProps {
  items: readonly WeightBarItem[];
  threshold?: number;
  layout?: "full" | "indented";
}

export function AnimatedWeightBars({
  items,
  threshold = 0.35,
  layout = "indented",
}: AnimatedWeightBarsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const barRefs = useRef<(HTMLDivElement | null)[]>([]);

  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const bars = items
      .map((_, index) => barRefs.current[index])
      .filter((bar): bar is HTMLDivElement => Boolean(bar));
    if (!bars.length) return undefined;

    const targets = items.map((item) => `${item.percent}%`);
    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");

    const settle = () => {
      bars.forEach((bar, index) => {
        gsap.set(bar, { width: targets[index] });
      });
    };

    if (motionQuery?.matches) {
      settle();
      return undefined;
    }

    let hasPlayed = false;
    let tween: gsap.core.Tween | null = null;

    gsap.set(bars, { width: "0%" });

    const play = () => {
      if (hasPlayed) return;
      hasPlayed = true;
      tween?.kill();
      tween = gsap.to(bars, {
        width: (index: number) => targets[index],
        duration: 0.85,
        ease: "power3.out",
        stagger: 0.11,
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          play();
          observer.disconnect();
        }
      },
      { threshold },
    );
    observer.observe(container);

    const onMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        hasPlayed = true;
        tween?.kill();
        observer.disconnect();
        settle();
      }
    };
    motionQuery?.addEventListener("change", onMotionChange);

    return () => {
      observer.disconnect();
      motionQuery?.removeEventListener("change", onMotionChange);
      tween?.kill();
    };
  }, [items, threshold]);

  return (
    <div ref={containerRef} className="space-y-3">
      {items.map(({ label, value, percent, color }, index) => {
        const barContent = (
          <div>
            <div className="mb-1.5 flex justify-between text-xs text-zinc-600 dark:text-zinc-400">
              <span>{label}</span>
              <span>{value}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                ref={(el) => {
                  barRefs.current[index] = el;
                }}
                className={`h-full rounded-full ${color}`}
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        );

        if (layout === "full") {
          return <div key={label}>{barContent}</div>;
        }

        return (
          <div
            className="grid grid-cols-[minmax(0,1fr)_2rem] items-center gap-3"
            key={label}
          >
            {barContent}
          </div>
        );
      })}
    </div>
  );
}

export default AnimatedWeightBars;
