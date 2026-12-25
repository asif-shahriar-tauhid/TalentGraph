"use client";

import { HelpCircle } from "lucide-react";
import { useRef, useState } from "react";
import { TourHubMenu } from "./TourHubMenu";
import { useTour } from "./TourProvider";

interface TourLauncherButtonProps {
  variant?: "mobile" | "desktop";
}

export function TourLauncherButton({
  variant = "desktop",
}: TourLauncherButtonProps) {
  const { availableRole } = useTour();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);

  if (!availableRole) {
    return null;
  }

  const className =
    variant === "mobile"
      ? "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4621a] dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:bg-white/[0.08]"
      : "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-slate-800 transition-colors hover:bg-slate-200 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4621a] dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-white";

  const handleToggle = () => {
    if (!isOpen && buttonRef.current) {
      setAnchorRect(buttonRef.current.getBoundingClientRect());
    }
    setIsOpen((prev) => !prev);
  };

  return (
    <>
      <button
        ref={buttonRef}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label="Interactive tour guide"
        className={className}
        data-tour="dashboard-replay-tour"
        onClick={handleToggle}
        title="Interactive tour guide"
        type="button"
      >
        <HelpCircle aria-hidden="true" className="size-4" />
      </button>
      <TourHubMenu
        anchorRect={anchorRect}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
      />
    </>
  );
}
