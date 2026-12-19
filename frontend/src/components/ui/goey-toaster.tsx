"use client";

import "goey-toast/styles.css";
import {
  GooeyToaster as BaseGooeyToaster,
  type GooeyPromiseData,
  type GooeyToastOptions,
  type GooeyToasterProps,
  gooeyToast as baseGooeyToast,
} from "goey-toast";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useTheme } from "@/providers/themeProvider";

export interface AppGooeyToastOptions extends GooeyToastOptions {
  originPath?: string;
}

export type AppGooeyPromiseData<T> = GooeyPromiseData<T> & {
  originPath?: string;
};

const toastOrigins = new Map<string, string>();
let originSeq = 0;

function currentBrowserPath(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return `${window.location.pathname}${window.location.search}`;
}

function normalizePathname(path: string): string {
  return path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
}

function trackOrigin(
  originPath?: string,
  classNames?: GooeyToastOptions["classNames"],
  onDismiss?: (id: string | number) => void,
  onAutoClose?: (id: string | number) => void,
) {
  const origin = originPath ?? currentBrowserPath();
  if (!origin) {
    return { classNames, onDismiss, onAutoClose };
  }

  const token = `tg-toast-origin-${++originSeq}`;
  toastOrigins.set(token, origin);
  if (toastOrigins.size > 50) {
    const oldest = toastOrigins.keys().next().value;
    if (oldest) toastOrigins.delete(oldest);
  }

  const cleanup = () => {
    toastOrigins.delete(token);
  };

  return {
    classNames: {
      ...classNames,
      wrapper: [classNames?.wrapper, token, "cursor-pointer"]
        .filter(Boolean)
        .join(" "),
    },
    onDismiss: (id: string | number) => {
      cleanup();
      onDismiss?.(id);
    },
    onAutoClose: (id: string | number) => {
      cleanup();
      onAutoClose?.(id);
    },
  };
}

function withOrigin(options?: AppGooeyToastOptions): GooeyToastOptions | undefined {
  const { originPath, classNames, onDismiss, onAutoClose, ...rest } =
    options ?? {};
  const tracked = trackOrigin(originPath, classNames, onDismiss, onAutoClose);
  return {
    ...rest,
    ...tracked,
  };
}

const gooeyToast = Object.assign(
  (title: string, options?: AppGooeyToastOptions) =>
    baseGooeyToast(title, withOrigin(options)),
  {
    success: (title: string, options?: AppGooeyToastOptions) =>
      baseGooeyToast.success(title, withOrigin(options)),
    error: (title: string, options?: AppGooeyToastOptions) =>
      baseGooeyToast.error(title, withOrigin(options)),
    warning: (title: string, options?: AppGooeyToastOptions) =>
      baseGooeyToast.warning(title, withOrigin(options)),
    info: (title: string, options?: AppGooeyToastOptions) =>
      baseGooeyToast.info(title, withOrigin(options)),
    promise: <T,>(promise: Promise<T>, data: AppGooeyPromiseData<T>) => {
      const { originPath, classNames, onDismiss, onAutoClose, ...rest } = data;
      const tracked = trackOrigin(
        originPath,
        classNames,
        onDismiss,
        onAutoClose,
      );
      return baseGooeyToast.promise(promise, { ...rest, ...tracked });
    },
    dismiss: baseGooeyToast.dismiss,
    update: baseGooeyToast.update,
  },
);

export function GooeyToaster({
  theme,
  position = "bottom-right",
  ...props
}: GooeyToasterProps) {
  const { resolvedTheme } = useTheme();
  const router = useRouter();

  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || target.closest("button, a, input, [role='button']")) {
        return;
      }

      const wrapper = target.closest<HTMLElement>('[class*="tg-toast-origin-"]');
      if (!wrapper) return;

      const match = wrapper.className.match(/\btg-toast-origin-\d+\b/);
      if (!match) return;

      const originPath = toastOrigins.get(match[0]);
      if (!originPath) return;

      if (
        normalizePathname(originPath) ===
        normalizePathname(window.location.pathname)
      ) {
        return;
      }

      router.push(originPath);
    };

    document.addEventListener("click", handleDocumentClick);
    return () => document.removeEventListener("click", handleDocumentClick);
  }, [router]);

  return (
    <BaseGooeyToaster
      position={position}
      theme={theme ?? resolvedTheme}
      {...props}
    />
  );
}

export { gooeyToast };
export default GooeyToaster;
