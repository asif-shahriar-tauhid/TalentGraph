import type { CvProfileMissingField } from "@/types/cvBuilder.types";

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;
const CONTROL_CHARS_GLOBAL_RE = /[\u0000-\u001F\u007F]/g;
const WHITESPACE_RE = /\s/;
const DOMAIN_LIKE_RE =
  /^(?:localhost(?::\d{1,5})?|(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}(?::\d{1,5})?)(?:[/?#].*)?$/;
const UNSAFE_FILENAME_CHARS_RE = /[<>:"|?*]/g;

const MISSING_FIELD_LABELS: Record<CvProfileMissingField, string> = {
  name: "Full name",
  email: "Account email",
  headline: "Professional headline",
  education: "Academic background (at least one entry)",
};

export function isValidHttpUrl(value?: string | null): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

export function normalizeOptionalHttpUrl(
  value?: string | null,
): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (
    !trimmed ||
    CONTROL_CHARS_RE.test(trimmed) ||
    WHITESPACE_RE.test(trimmed)
  ) {
    return undefined;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return isValidHttpUrl(trimmed) ? trimmed : undefined;
  }

  if (!DOMAIN_LIKE_RE.test(trimmed)) {
    return undefined;
  }

  const candidate = `https://${trimmed}`;
  return isValidHttpUrl(candidate) ? candidate : undefined;
}

function sanitizeFilename(raw: string): string {
  const withoutControls = raw.replace(CONTROL_CHARS_GLOBAL_RE, "");
  const segments = withoutControls.split(/[/\\]/).filter(Boolean);
  const lastSegment = segments[segments.length - 1] ?? "";
  if (!lastSegment) return "";

  const cleaned = lastSegment
    .replace(UNSAFE_FILENAME_CHARS_RE, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^[.\s]+|[.\s]+$/g, "");

  if (!cleaned || cleaned === "." || cleaned === "..") {
    return "";
  }

  return cleaned;
}

export function extractFilenameFromDisposition(
  header: string | null | undefined,
  fallback: string,
): string {
  if (typeof header !== "string" || !header.trim()) {
    return fallback;
  }

  const extMatch = header.match(
    /(?:^|;\s*)filename\*\s*=\s*(?:"([^"]*)"|([^;]+))/i,
  );
  if (extMatch) {
    const rawValue = (extMatch[1] ?? extMatch[2] ?? "").trim();
    const parts = rawValue.split("'");
    const encodedName = parts.length >= 3 ? parts.slice(2).join("'") : rawValue;
    let decoded = encodedName;
    try {
      decoded = decodeURIComponent(encodedName);
    } catch {
      // Preserve raw value if percent-encoding is malformed.
    }
    const sanitized = sanitizeFilename(decoded);
    if (sanitized) return sanitized;
  }

  const quotedMatch = header.match(
    /(?:^|;\s*)filename\s*=\s*"((?:\\.|[^"\\])*)"/i,
  );
  if (quotedMatch?.[1] !== undefined) {
    const unescaped = quotedMatch[1].replace(/\\(.)/g, "$1");
    const sanitized = sanitizeFilename(unescaped);
    if (sanitized) return sanitized;
  } else {
    const unquotedMatch = header.match(
      /(?:^|;\s*)filename\s*=\s*([^;\s]+)/i,
    );
    if (unquotedMatch?.[1]) {
      const sanitized = sanitizeFilename(unquotedMatch[1]);
      if (sanitized) return sanitized;
    }
  }

  return fallback;
}

export function formatCvMissingFields(
  missingFields: CvProfileMissingField[],
): string[] {
  if (!Array.isArray(missingFields)) return [];

  const seen = new Set<CvProfileMissingField>();
  const labels: string[] = [];

  for (const field of missingFields) {
    if (seen.has(field)) continue;
    const label = MISSING_FIELD_LABELS[field];
    if (!label) continue;
    seen.add(field);
    labels.push(label);
  }

  return labels;
}

export function formatQuotaResetDate(isoDate?: string | null): string {
  if (typeof isoDate !== "string") return "";
  const trimmed = isoDate.trim();
  if (!trimmed) return "";

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "";

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function triggerBrowserFileDownload(blob: Blob, filename: string): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  if (typeof URL.createObjectURL !== "function") return;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";

  try {
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    if (anchor.parentNode) {
      anchor.parentNode.removeChild(anchor);
    }
    setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1000);
  }
}
