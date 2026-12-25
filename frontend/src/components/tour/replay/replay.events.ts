export const TOUR_REPLAY_DRAWER_EVENT = "tg-tour:open-replay-drawer";
export const TOUR_SHORTCUTS_MODAL_EVENT = "tg-tour:open-shortcuts-modal";

export function openTourReplayDrawer(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(TOUR_REPLAY_DRAWER_EVENT));
}

export function openTourShortcutsModal(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(TOUR_SHORTCUTS_MODAL_EVENT));
}

export function subscribeTourReplayEvents(handlers: {
  onOpenDrawer: () => void;
  onOpenShortcuts: () => void;
}): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handleDrawer = () => handlers.onOpenDrawer();
  const handleShortcuts = () => handlers.onOpenShortcuts();

  window.addEventListener(TOUR_REPLAY_DRAWER_EVENT, handleDrawer);
  window.addEventListener(TOUR_SHORTCUTS_MODAL_EVENT, handleShortcuts);

  return () => {
    window.removeEventListener(TOUR_REPLAY_DRAWER_EVENT, handleDrawer);
    window.removeEventListener(TOUR_SHORTCUTS_MODAL_EVENT, handleShortcuts);
  };
}
