"use client";

import { useId, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { TourRect } from "./tour.types";

const emptySubscribe = () => () => {};

interface TourOverlayProps {
  isActive: boolean;
  isTransitioning: boolean;
  stepKey?: string;
  targetRect: TourRect | null;
}

export function TourOverlay({
  isActive,
  isTransitioning,
  stepKey,
  targetRect,
}: TourOverlayProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const rawId = useId();
  const maskId = `tg-tour-mask-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  if (!isClient || !isActive) {
    return null;
  }

  const radius = 12;
  const showSpotlight =
    !isTransitioning &&
    targetRect !== null &&
    Number.isFinite(targetRect.top) &&
    Number.isFinite(targetRect.left) &&
    targetRect.width >= 8 &&
    targetRect.height >= 8;

  return createPortal(
    <div
      aria-hidden="true"
      className="tg-modern-portal tg-tour-backdrop fixed inset-0 z-[90] overflow-hidden"
      onClick={(event) => {
        event.stopPropagation();
      }}
    >
      <svg
        className="pointer-events-auto block h-full w-full"
        height="100%"
        width="100%"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <mask id={maskId}>
            <rect fill="white" height="100%" width="100%" x="0" y="0" />
            {showSpotlight && (
              <rect
                key={`cutout-${stepKey ?? "step"}`}
                className="tg-tour-spotlight-pop"
                fill="black"
                height={targetRect.height}
                rx={radius}
                ry={radius}
                width={targetRect.width}
                x={targetRect.left}
                y={targetRect.top}
              />
            )}
          </mask>
        </defs>

        <rect
          fill="rgba(9, 13, 22, 0.66)"
          height="100%"
          mask={`url(#${maskId})`}
          width="100%"
          x="0"
          y="0"
        />

        {showSpotlight && (
          <rect
            key={`ring-${stepKey ?? "step"}`}
            className="tg-tour-focus-ring pointer-events-none"
            fill="none"
            height={targetRect.height}
            rx={radius}
            ry={radius}
            stroke="#d4621a"
            strokeWidth="2.5"
            width={targetRect.width}
            x={targetRect.left}
            y={targetRect.top}
          />
        )}
      </svg>
    </div>,
    document.body,
  );
}
