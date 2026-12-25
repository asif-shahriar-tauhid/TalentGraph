import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

interface MockNavigationState {
  pathname: string;
  push: ReturnType<typeof vi.fn>;
  replace: ReturnType<typeof vi.fn>;
  back: ReturnType<typeof vi.fn>;
  forward: ReturnType<typeof vi.fn>;
  refresh: ReturnType<typeof vi.fn>;
  prefetch: ReturnType<typeof vi.fn>;
  setPathname: (nextPath: string) => void;
  reset: () => void;
}

export const mockNavigation: MockNavigationState = {
  pathname: "/candidate/dashboard",
  push: vi.fn((nextPath: string) => {
    mockNavigation.pathname = nextPath;
  }),
  replace: vi.fn((nextPath: string) => {
    mockNavigation.pathname = nextPath;
  }),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
  setPathname(nextPath: string) {
    mockNavigation.pathname = nextPath;
  },
  reset() {
    mockNavigation.pathname = "/candidate/dashboard";
    mockNavigation.push.mockClear();
    mockNavigation.replace.mockClear();
    mockNavigation.back.mockClear();
    mockNavigation.forward.mockClear();
    mockNavigation.refresh.mockClear();
    mockNavigation.prefetch.mockClear();
  },
};

vi.mock("next/navigation", () => ({
  usePathname: () => mockNavigation.pathname,
  useRouter: () => ({
    push: mockNavigation.push,
    replace: mockNavigation.replace,
    back: mockNavigation.back,
    forward: mockNavigation.forward,
    refresh: mockNavigation.refresh,
    prefetch: mockNavigation.prefetch,
  }),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

type MediaListener = (event: MediaQueryListEvent) => void;

const mediaMatches = new Map<string, boolean>();
const mediaListeners = new Map<string, Set<MediaListener>>();

function getOrCreateListeners(query: string): Set<MediaListener> {
  let set = mediaListeners.get(query);
  if (!set) {
    set = new Set<MediaListener>();
    mediaListeners.set(query, set);
  }
  return set;
}

export const mockMatchMedia = {
  setMatches(query: string, matches: boolean) {
    mediaMatches.set(query, matches);
    const event = {
      matches,
      media: query,
    } as MediaQueryListEvent;
    for (const listener of getOrCreateListeners(query)) {
      listener(event);
    }
  },
  reset() {
    mediaMatches.clear();
    mediaListeners.clear();
  },
};

Object.defineProperty(window, "matchMedia", {
  writable: true,
  configurable: true,
  value: (query: string): MediaQueryList => {
    const listeners = getOrCreateListeners(query);
    return {
      get matches() {
        return mediaMatches.get(query) ?? false;
      },
      media: query,
      onchange: null,
      addListener: (listener: MediaListener) => {
        listeners.add(listener);
      },
      removeListener: (listener: MediaListener) => {
        listeners.delete(listener);
      },
      addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
        if (typeof listener === "function") {
          listeners.add(listener as MediaListener);
        }
      },
      removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
        if (typeof listener === "function") {
          listeners.delete(listener as MediaListener);
        }
      },
      dispatchEvent: () => false,
    };
  },
});

class MockResizeObserver implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

globalThis.ResizeObserver = MockResizeObserver;

interface IntersectionRecord {
  callback: IntersectionObserverCallback;
  observer: MockIntersectionObserver;
  targets: Set<Element>;
}

const intersectionRegistry = new Set<IntersectionRecord>();

class MockIntersectionObserver implements IntersectionObserver {
  readonly root: Element | Document | null = null;
  readonly rootMargin: string = "0px";
  readonly thresholds: ReadonlyArray<number> = [0];
  private readonly record: IntersectionRecord;

  constructor(callback: IntersectionObserverCallback) {
    this.record = {
      callback,
      observer: this,
      targets: new Set<Element>(),
    };
    intersectionRegistry.add(this.record);
  }

  observe(target: Element): void {
    this.record.targets.add(target);
  }

  unobserve(target: Element): void {
    this.record.targets.delete(target);
  }

  disconnect(): void {
    this.record.targets.clear();
    intersectionRegistry.delete(this.record);
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

globalThis.IntersectionObserver = MockIntersectionObserver;

export function triggerIntersection(isIntersecting: boolean): void {
  for (const record of Array.from(intersectionRegistry)) {
    const entries = Array.from(record.targets).map(
      (target) =>
        ({
          isIntersecting,
          intersectionRatio: isIntersecting ? 1 : 0,
          target,
          boundingClientRect: target.getBoundingClientRect(),
          intersectionRect: target.getBoundingClientRect(),
          rootBounds: null,
          time: Date.now(),
        }) as IntersectionObserverEntry,
    );
    if (entries.length > 0) {
      record.callback(entries, record.observer);
    }
  }
}

Element.prototype.scrollIntoView = vi.fn();
Element.prototype.scrollTo = vi.fn();
window.scrollTo = vi.fn();
window.scrollBy = vi.fn();

afterEach(() => {
  cleanup();
  intersectionRegistry.clear();
  mockMatchMedia.reset();
  mockNavigation.reset();
  window.localStorage.clear();
  window.sessionStorage.clear();
});
