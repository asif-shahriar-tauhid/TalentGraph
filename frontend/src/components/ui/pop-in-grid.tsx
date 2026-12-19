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

export interface PopInGridProps {
  children: ReactNode;
  className?: string;
  threshold?: number;
  stagger?: number;
}

export function PopInGrid({
  children,
  className,
  threshold = 0.3,
  stagger = 0.1,
}: PopInGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const items = Children.toArray(children);

  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const cards = Array.from(
      container.querySelectorAll<HTMLElement>(":scope > [data-pop-card]"),
    );
    if (!cards.length) return undefined;

    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (motionQuery?.matches) {
      gsap.set(cards, { clearProps: "transform,opacity" });
      return undefined;
    }

    let hasPlayed = false;
    let tween: gsap.core.Tween | null = null;

    gsap.set(cards, {
      scale: 0.05,
      opacity: 0,
      transformOrigin: "center center",
    });

    const play = () => {
      if (hasPlayed) return;
      hasPlayed = true;
      tween?.kill();
      tween = gsap.to(cards, {
        scale: 1,
        opacity: 1,
        duration: 0.72,
        ease: "back.out(1.45)",
        stagger,
        clearProps: "transform,opacity",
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
        gsap.set(cards, { clearProps: "transform,opacity" });
      }
    };
    motionQuery?.addEventListener("change", onMotionChange);

    return () => {
      observer.disconnect();
      motionQuery?.removeEventListener("change", onMotionChange);
      tween?.kill();
    };
  }, [items.length, stagger, threshold]);

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      {items.map((child, index) => (
        <div
          className="h-full min-w-0 origin-center will-change-transform"
          data-pop-card=""
          key={isValidElement(child) ? (child.key ?? index) : index}
        >
          {child}
        </div>
      ))}
    </div>
  );
}

export default PopInGrid;
