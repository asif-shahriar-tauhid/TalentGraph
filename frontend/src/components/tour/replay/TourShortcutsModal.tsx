"use client";

import { Keyboard, ListFilter, X } from "lucide-react";
import { useEffect, useId, useMemo, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { TOUR_KEYBOARD_SHORTCUTS } from "./replay.data";
import "./replay.css";
import type {
  TourShortcutCategory,
  TourShortcutsModalProps,
} from "./replay.types";
import { useReducedMotion } from "./useReducedMotion";

const emptySubscribe = () => () => {};

const CATEGORY_ORDER: readonly TourShortcutCategory[] = [
  "Tour Navigation",
  "Replay & Guide",
  "Accessibility",
];

export function TourShortcutsModal({
  isOpen,
  onClose,
  onOpenReplayDrawer,
  shortcuts = TOUR_KEYBOARD_SHORTCUTS,
}: TourShortcutsModalProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const reducedMotion = useReducedMotion();
  const titleId = useId();

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const groupedShortcuts = useMemo(() => {
    return CATEGORY_ORDER.map((category) => ({
      category,
      items: shortcuts.filter((item) => item.category === category),
    })).filter((group) => group.items.length > 0);
  }, [shortcuts]);

  if (!isClient || !isOpen) {
    return null;
  }

  return createPortal(
    <div className="tg-modern-portal">
      <div
        aria-hidden="true"
        className="tg-tour-replay-backdrop fixed inset-0 z-[97] bg-black/50 backdrop-blur-[1px]"
        data-reduced-motion={reducedMotion ? "true" : "false"}
        onClick={onClose}
      />
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className="tg-tour-shortcuts-modal fixed left-1/2 top-1/2 z-[98] flex max-h-[85svh] w-[calc(100vw-24px)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-x-clip rounded-2xl border border-slate-200 bg-white text-[#090D16] shadow-2xl dark:border-white/10 dark:bg-[#121417] dark:text-zinc-50"
        data-reduced-motion={reducedMotion ? "true" : "false"}
        data-tour-shortcuts-modal="true"
        role="dialog"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 bg-[#F8FAFC] px-4 py-3.5 sm:px-5 dark:border-white/10 dark:bg-[#0B0C0E]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Keyboard
                aria-hidden="true"
                className="size-4 shrink-0 text-[#E85D04] dark:text-[#F97316]"
              />
              <h2
                className="text-sm font-bold tracking-tight text-[#090D16] dark:text-zinc-50"
                id={titleId}
              >
                Tour Keyboard Shortcuts
              </h2>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                  reducedMotion
                    ? "border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                }`}
              >
                {reducedMotion
                  ? "Reduced motion active"
                  : "Standard motion active"}
              </span>
            </div>
          </div>
          <button
            aria-label="Close keyboard shortcuts"
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-[#090D16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {groupedShortcuts.map((group) => (
            <section key={group.category}>
              <h3 className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                {group.category}
              </h3>
              <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-[#F8FAFC] dark:divide-white/10 dark:border-white/10 dark:bg-[#0B0C0E]">
                {group.items.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:flex-nowrap"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#090D16] dark:text-zinc-100">
                        {item.action}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-zinc-400">
                        {item.description}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {item.keys.map((keyLabel) => (
                        <kbd
                          key={keyLabel}
                          className="inline-flex min-w-[26px] items-center justify-center rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#090D16] shadow-xs dark:border-white/20 dark:bg-[#121417] dark:text-zinc-100"
                        >
                          {keyLabel}
                        </kbd>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-[#F8FAFC] px-4 py-3 sm:px-5 dark:border-white/10 dark:bg-[#0B0C0E]">
          <p className="text-[11px] text-slate-600 dark:text-zinc-400">
            Shortcuts pause automatically while typing in inputs.
          </p>
          {onOpenReplayDrawer && (
            <button
              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#E85D04] px-3 text-xs font-bold text-white transition-colors hover:bg-[#c94e03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] dark:bg-[#F97316] dark:text-[#090D16] dark:hover:bg-[#fb923c]"
              onClick={onOpenReplayDrawer}
              type="button"
            >
              <ListFilter aria-hidden="true" className="size-3.5" />
              Open Replay Library
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
