"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildReplaySteps,
  computeReplayProgress,
  isEditableEventTarget,
} from "./replay.data";
import { subscribeTourReplayEvents } from "./replay.events";
import type { TourReplayHostProps, TourReplayStepItem } from "./replay.types";
import { TourReplayDrawer } from "./TourReplayDrawer";
import { TourShortcutsModal } from "./TourShortcutsModal";

export function TourReplayHost({
  tour,
  currentPathname,
  enableHotkeys = true,
}: TourReplayHostProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const openDrawer = useCallback(() => {
    setShortcutsOpen(false);
    setDrawerOpen(true);
  }, []);

  const openShortcuts = useCallback(() => {
    setDrawerOpen(false);
    setShortcutsOpen(true);
  }, []);

  const closeAll = useCallback(() => {
    setDrawerOpen(false);
    setShortcutsOpen(false);
  }, []);

  useEffect(() => {
    if (!tour.availableRole) return undefined;
    return subscribeTourReplayEvents({
      onOpenDrawer: openDrawer,
      onOpenShortcuts: openShortcuts,
    });
  }, [openDrawer, openShortcuts, tour.availableRole]);

  useEffect(() => {
    if (!enableHotkeys || !tour.availableRole) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey) return;
      if (isEditableEventTarget(event.target)) return;

      if (event.key === "?") {
        event.preventDefault();
        setDrawerOpen(false);
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (event.altKey && event.shiftKey && event.key.toLowerCase() === "t") {
        event.preventDefault();
        setShortcutsOpen(false);
        setDrawerOpen((prev) => !prev);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [enableHotkeys, tour.availableRole]);

  const replaySteps = useMemo(() => {
    if (!tour.availableRole) return [];
    return buildReplaySteps({
      role: tour.availableRole,
      completedPages: tour.completedPages,
      completedChapters: tour.completedChapters,
      currentPathname,
      activeStepId: tour.isActive ? tour.activeStep?.id ?? null : null,
    });
  }, [
    currentPathname,
    tour.activeStep?.id,
    tour.availableRole,
    tour.completedChapters,
    tour.completedPages,
    tour.isActive,
  ]);

  const progress = useMemo(
    () =>
      computeReplayProgress(
        replaySteps,
        tour.completedPages,
        tour.pages.length,
      ),
    [replaySteps, tour.completedPages, tour.pages.length],
  );

  const handleReplayStep = useCallback(
    (step: TourReplayStepItem) => {
      closeAll();
      tour.jumpToStep(step.index);
    },
    [closeAll, tour],
  );

  const handleStartFullTour = useCallback(() => {
    closeAll();
    tour.replayTour();
  }, [closeAll, tour]);

  if (!tour.availableRole) {
    return null;
  }

  return (
    <>
      <TourReplayDrawer
        chapters={tour.chapters}
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onOpenShortcuts={openShortcuts}
        onReplayStep={handleReplayStep}
        onResetProgress={tour.resetTourProgress}
        onStartFullTour={handleStartFullTour}
        progress={progress}
        role={tour.availableRole}
        steps={replaySteps}
      />
      <TourShortcutsModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        onOpenReplayDrawer={openDrawer}
      />
    </>
  );
}
