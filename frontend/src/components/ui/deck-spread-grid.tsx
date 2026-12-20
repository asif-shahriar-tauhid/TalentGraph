"use client";

import {
  Children,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import { gsap } from "gsap";
import { cn } from "@/lib/utils";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

const DECK_ROTATIONS = [-4, -1.5, 1.5, 4];
const DECK_Y_OFFSETS = [-4, -1, 1, 4];
const DECK_Z_INDICES = [1, 3, 4, 2];

export interface DeckSpreadGridProps {
  children: ReactNode;
  className?: string;
  threshold?: number;
}

export function DeckSpreadGrid({
  children,
  className,
  threshold = 0.35,
}: DeckSpreadGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const items = Children.toArray(children);

  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const cards = Array.from(
      container.querySelectorAll<HTMLElement>(":scope > [data-deck-card]"),
    );
    if (!cards.length) return undefined;

    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (motionQuery?.matches) {
      gsap.set(cards, { clearProps: "transform,opacity,zIndex" });
      return undefined;
    }

    const mobileQuery = window.matchMedia("(max-width: 639px)");
    let hasPlayed = false;
    let tween: gsap.core.Tween | null = null;

    const stackToCenter = () => {
      if (hasPlayed) return;
      if (mobileQuery.matches) {
        gsap.set(cards, {
          x: 0,
          y: 22,
          rotation: 0,
          scale: 1,
          opacity: 0,
          clearProps: "zIndex",
        });
        return;
      }

      const centerX = container.clientWidth / 2;
      const centerY = container.clientHeight / 2;

      cards.forEach((card, index) => {
        const cardCenterX = card.offsetLeft + card.offsetWidth / 2;
        const cardCenterY = card.offsetTop + card.offsetHeight / 2;
        const dx = centerX - cardCenterX;
        const dy = centerY - cardCenterY;
        const rotation =
          DECK_ROTATIONS[index] ??
          (index - (cards.length - 1) / 2) * 2.2;
        const yOffset = DECK_Y_OFFSETS[index] ?? 0;
        const zIndex = DECK_Z_INDICES[index] ?? index + 1;

        gsap.set(card, {
          x: dx,
          y: dy + yOffset,
          rotation,
          scale: 0.96,
          opacity: 1,
          zIndex,
        });
      });
    };

    const spread = () => {
      if (hasPlayed) return;
      hasPlayed = true;
      tween?.kill();

      if (mobileQuery.matches) {
        tween = gsap.to(cards, {
          x: 0,
          y: 0,
          rotation: 0,
          scale: 1,
          opacity: 1,
          duration: 0.55,
          ease: "power3.out",
          stagger: 0.08,
          clearProps: "transform,opacity,zIndex",
        });
        return;
      }

      tween = gsap.to(cards, {
        x: 0,
        y: 0,
        rotation: 0,
        scale: 1,
        opacity: 1,
        duration: 0.9,
        ease: "back.out(1.15)",
        stagger: {
          each: 0.06,
          from: "center",
        },
        clearProps: "transform,opacity,zIndex",
      });
    };

    stackToCenter();

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          spread();
          observer.disconnect();
        }
      },
      { threshold: mobileQuery.matches ? 0.15 : threshold },
    );
    observer.observe(container);

    const resizeObserver = new ResizeObserver(() => {
      if (!hasPlayed) stackToCenter();
    });
    resizeObserver.observe(container);

    const onMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        hasPlayed = true;
        tween?.kill();
        observer.disconnect();
        gsap.set(cards, { clearProps: "transform,opacity,zIndex" });
      }
    };
    motionQuery?.addEventListener("change", onMotionChange);

    return () => {
      observer.disconnect();
      resizeObserver.disconnect();
      motionQuery?.removeEventListener("change", onMotionChange);
      tween?.kill();
    };
  }, [items.length, threshold]);

  return (
    <div ref={containerRef} className={cn("relative isolate", className)}>
      {items.map((child, index) => (
        <div
          className="h-full min-w-0 will-change-transform"
          data-deck-card=""
          key={isValidElement(child) ? (child.key ?? index) : index}
        >
          {child}
        </div>
      ))}
    </div>
  );
}

export default DeckSpreadGrid;
