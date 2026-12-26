export const MOBILE_APP_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_MOBILE_APP_DOWNLOAD_URL?.trim() ||
  "https://github.com/asif-shahriar-tauhid/TalentGraph/releases/download/V1.5/app-release.apk";

export function normalizeHttpUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  // Prepend https:// only when no URI scheme is present so non-http schemes stay rejected.
  return /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
}
