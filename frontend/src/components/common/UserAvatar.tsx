"use client";

import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";

const ALLOWED_IMAGE_HOSTS = new Set([
  "res.cloudinary.com",
  "avatars.githubusercontent.com",
  "lh3.googleusercontent.com",
]);

const SIZE_CLASSES = {
  sm: "size-7 shrink-0 text-xs",
  md: "size-8.5 shrink-0 text-xs",
  lg: "size-11 shrink-0 text-sm",
  xl: "size-16 shrink-0 text-lg",
  fill: "h-full w-full min-h-0 min-w-0 text-2xl",
} as const;

const DEFAULT_SIZES = {
  sm: "32px",
  md: "40px",
  lg: "48px",
  xl: "72px",
  fill: "168px",
} as const;

const SHAPE_CLASSES = {
  circle: "rounded-full",
  rounded: "rounded-xl",
} as const;

export interface UserAvatarProps {
  name?: string;
  imageUrl?: string | null;
  size?: keyof typeof SIZE_CLASSES;
  shape?: keyof typeof SHAPE_CLASSES;
  sizes?: string;
  className?: string;
}

function getInitials(name?: string): string {
  if (!name?.trim()) return "TG";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

function shouldUnoptimizeImage(url: string): boolean {
  if (url.startsWith("data:") || url.startsWith("blob:")) return true;
  try {
    const parsed = new URL(url);
    return !ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function UserAvatar({
  name,
  imageUrl,
  size = "md",
  shape = "circle",
  sizes,
  className,
}: UserAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const normalizedUrl = imageUrl?.trim() || "";
  const canRenderImage = Boolean(normalizedUrl) && failedUrl !== normalizedUrl;

  if (canRenderImage) {
    return (
      <div
        className={cn(
          "relative overflow-hidden border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-[#1B1E22]",
          SIZE_CLASSES[size],
          SHAPE_CLASSES[shape],
          className,
        )}
      >
        <Image
          src={normalizedUrl}
          alt={name || "User Avatar"}
          fill
          sizes={sizes ?? DEFAULT_SIZES[size]}
          unoptimized={shouldUnoptimizeImage(normalizedUrl)}
          onError={() => setFailedUrl(normalizedUrl)}
          className="h-full w-full object-cover object-center"
        />
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={name ? `${name} avatar` : "User Avatar"}
      className={cn(
        "flex items-center justify-center border border-orange-200 bg-orange-50 font-bold uppercase tracking-wider text-[#B94F0B] dark:border-orange-500/20 dark:bg-orange-500/10 dark:text-orange-400",
        SIZE_CLASSES[size],
        SHAPE_CLASSES[shape],
        className,
      )}
    >
      {getInitials(name)}
    </div>
  );
}
