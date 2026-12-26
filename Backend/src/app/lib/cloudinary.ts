import { randomUUID } from "node:crypto";
import { type UploadApiResponse, v2 as cloudinary } from "cloudinary";
import config from "../config";

cloudinary.config({
  cloud_name: config.cloudinary_cloud_name,
  api_key: config.cloudinary_api_key,
  api_secret: config.cloudinary_api_secret,
});

export const buildRawCvPublicId = (
  fileName: string,
  extension: ".pdf" | ".docx" | "pdf" | "docx",
  uniqueSuffix?: string,
): string => {
  const normalizedExt =
    extension === ".docx" || extension === "docx" ? ".docx" : ".pdf";

  const lastSegment = (fileName || "").split(/[/\\]/).pop() ?? "";
  const withoutExt = lastSegment.replace(/\.(pdf|docx|doc)$/i, "");
  const safeBase =
    withoutExt
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^[_-]+|[_-]+$/g, "")
      .slice(0, 60)
      .replace(/[_-]+$/g, "") || "Candidate_CV";

  const cleanSuffix = uniqueSuffix
    ? uniqueSuffix.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8)
    : "";
  const suffix =
    cleanSuffix || randomUUID().replace(/-/g, "").slice(0, 8);

  return `${safeBase}_${suffix}${normalizedExt}`;
};

export const uploadToCloudinary = (
  buffer: Buffer,
  folder = "uploads",
  options: Record<string, unknown> = {},
): Promise<UploadApiResponse> => {
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        { resource_type: "auto", folder, ...options },
        (error, result) => {
          if (error || !result) {
            return reject(error || new Error("Failed to upload file to Cloudinary"));
          }
          resolve(result);
        },
      )
      .end(buffer);
  });
};

export type CloudinaryResourceType = "image" | "raw" | "video";

export interface ParsedCloudinaryAsset {
  cloudName: string;
  resourceType: CloudinaryResourceType;
  deliveryType: string;
  publicId: string;
  format: string;
}

export interface DownloadedFileResult {
  buffer: Buffer;
  contentType: string;
  filename: string;
  extension: string;
  size: number;
  status: number;
}

const VALID_RESOURCE_TYPES = new Set<CloudinaryResourceType>(["image", "raw", "video"]);

const safeDecodeSegment = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

export const parseCloudinaryAssetFromUrl = (url: string): ParsedCloudinaryAsset | null => {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return null;
  }

  if (parsedUrl.hostname.toLowerCase() !== "res.cloudinary.com") {
    return null;
  }

  const segments = parsedUrl.pathname.split("/").filter(Boolean);
  if (segments.length < 4) {
    return null;
  }

  const [cloudName, resourceTypeRaw, deliveryType, ...rest] = segments;
  if (!cloudName || !deliveryType || !VALID_RESOURCE_TYPES.has(resourceTypeRaw as CloudinaryResourceType)) {
    return null;
  }
  const resourceType = resourceTypeRaw as CloudinaryResourceType;

  const vIdx = rest.findIndex((seg) => /^v\d+$/.test(seg));
  let assetSegments: string[];
  if (vIdx !== -1) {
    assetSegments = rest.slice(vIdx + 1);
  } else {
    assetSegments = /^s--.+--$/.test(rest[0] ?? "") ? rest.slice(1) : rest;
  }

  if (assetSegments.length === 0) {
    return null;
  }

  const rawPath = assetSegments.map(safeDecodeSegment).join("/");
  const lastSlashIdx = rawPath.lastIndexOf("/");
  const lastDotIdx = rawPath.lastIndexOf(".");
  let format = "";
  if (lastDotIdx > lastSlashIdx && lastDotIdx < rawPath.length - 1) {
    const candidateExt = rawPath.slice(lastDotIdx + 1);
    if (/^[a-z0-9]{1,10}$/i.test(candidateExt)) {
      format = candidateExt.toLowerCase();
    }
  }

  const publicId =
    resourceType === "raw"
      ? rawPath
      : format
        ? rawPath.slice(0, -(format.length + 1))
        : rawPath;

  if (!publicId) {
    return null;
  }

  return {
    cloudName: safeDecodeSegment(cloudName),
    resourceType,
    deliveryType: safeDecodeSegment(deliveryType),
    publicId,
    format,
  };
};

const EXTENSION_TO_CONTENT_TYPE: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".doc": "application/msword",
};

const CONTENT_TYPE_TO_EXTENSION: Record<string, string> = {
  "application/pdf": ".pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/msword": ".doc",
};

const extractUrlPathSegment = (sourceUrl: string): string => {
  try {
    const parsed = new URL(sourceUrl);
    const segments = parsed.pathname.split("/").filter(Boolean);
    const last = segments[segments.length - 1] ?? "";
    return safeDecodeSegment(last);
  } catch {
    const withoutQuery = sourceUrl.split(/[?#]/)[0] ?? "";
    const parts = withoutQuery.split("/").filter(Boolean);
    return safeDecodeSegment(parts[parts.length - 1] ?? "");
  }
};

export const detectDownloadedFileMetadata = (
  buffer: Buffer,
  sourceUrl: string,
  responseContentType?: string | null,
  preferredName?: string,
): { contentType: string; filename: string; extension: string } => {
  let contentType = "";
  let extension = "";

  // 1. Magic bytes
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    contentType = "application/pdf";
    extension = ".pdf";
  } else if (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  ) {
    contentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    extension = ".docx";
  } else {
    // 2. Fallback to URL path extension
    const urlSegment = extractUrlPathSegment(sourceUrl).toLowerCase();
    const matchedExt = [".pdf", ".docx", ".doc"].find((ext) => urlSegment.endsWith(ext));
    if (matchedExt) {
      extension = matchedExt;
      contentType = EXTENSION_TO_CONTENT_TYPE[matchedExt] ?? "application/octet-stream";
    } else if (responseContentType) {
      // 3. Fallback to response content-type
      const normalizedCt = responseContentType.split(";")[0]?.trim().toLowerCase() ?? "";
      if (normalizedCt && normalizedCt !== "application/octet-stream") {
        contentType = normalizedCt;
        extension = CONTENT_TYPE_TO_EXTENSION[normalizedCt] ?? "";
      }
    }
  }

  if (!contentType) {
    contentType = "application/octet-stream";
  }

  const rawNameSource = (preferredName?.trim() || extractUrlPathSegment(sourceUrl)).split(/[?#]/)[0] ?? "";
  let baseName = rawNameSource.replace(/\.(pdf|docx|doc)$/i, "");
  if (extension && baseName.toLowerCase().endsWith(extension.toLowerCase())) {
    baseName = baseName.slice(0, -extension.length);
  }

  const safeBase =
    baseName
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/^[_.-]+|[_.-]+$/g, "")
      .slice(0, 80) || "candidate_cv";

  const filename = `${safeBase}${extension}`;
  return { contentType, filename, extension };
};

export const downloadCloudinaryOrRemoteFile = async (
  url: string,
  options?: { preferredName?: string },
): Promise<DownloadedFileResult> => {
  let parsedInputUrl: URL;
  try {
    parsedInputUrl = new URL(url);
  } catch {
    throw new Error("Invalid file URL.");
  }

  if (parsedInputUrl.protocol !== "http:" && parsedInputUrl.protocol !== "https:") {
    throw new Error(`Unsupported URL protocol: ${parsedInputUrl.protocol}`);
  }

  const candidateUrls: string[] = [];
  const asset = parseCloudinaryAssetFromUrl(url);

  if (
    asset &&
    config.cloudinary_cloud_name &&
    config.cloudinary_api_key &&
    config.cloudinary_api_secret &&
    asset.cloudName === config.cloudinary_cloud_name
  ) {
    const expiresAt = Math.floor(Date.now() / 1000) + 300;
    if (asset.resourceType === "raw") {
      candidateUrls.push(
        cloudinary.utils.private_download_url(asset.publicId, "", {
          resource_type: "raw",
          type: asset.deliveryType,
          expires_at: expiresAt,
        }),
      );
      if (asset.format && asset.publicId.toLowerCase().endsWith(`.${asset.format}`)) {
        candidateUrls.push(
          cloudinary.utils.private_download_url(
            asset.publicId.slice(0, -(asset.format.length + 1)),
            asset.format,
            {
              resource_type: "raw",
              type: asset.deliveryType,
              expires_at: expiresAt,
            },
          ),
        );
      }
      candidateUrls.push(url);
    } else {
      candidateUrls.push(
        cloudinary.utils.private_download_url(asset.publicId, asset.format, {
          resource_type: asset.resourceType,
          type: asset.deliveryType,
          expires_at: expiresAt,
        }),
      );
      if (asset.format) {
        candidateUrls.push(
          cloudinary.utils.private_download_url(`${asset.publicId}.${asset.format}`, "", {
            resource_type: asset.resourceType,
            type: asset.deliveryType,
            expires_at: expiresAt,
          }),
        );
      }
      candidateUrls.push(url);
    }
  } else {
    candidateUrls.push(url);
  }

  const uniqueUrls = Array.from(new Set(candidateUrls.filter(Boolean)));
  let lastError = "No download URLs available";

  for (const candidateUrl of uniqueUrls) {
    try {
      const response = await fetch(candidateUrl, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) {
        const cldError = response.headers.get("x-cld-error");
        lastError = `HTTP ${response.status}${cldError ? ` (${cldError})` : ""}`;
        continue;
      }

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      if (buffer.length === 0) {
        lastError = "Empty file response";
        continue;
      }

      const metadata = detectDownloadedFileMetadata(
        buffer,
        url,
        response.headers.get("content-type"),
        options?.preferredName,
      );

      return {
        buffer,
        contentType: metadata.contentType,
        filename: metadata.filename,
        extension: metadata.extension,
        size: buffer.length,
        status: response.status,
      };
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }

  throw new Error(`Failed to download file: ${lastError}`);
};

/** Best-effort cleanup: never fails the request because an old asset could not be removed. */
export const deleteFromCloudinary = async (
  publicId: string,
  resourceType: CloudinaryResourceType = "image",
) => {
  if (!publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
  } catch (error) {
    console.warn(`[cloudinary] Failed to delete ${resourceType} asset ${publicId}:`, error);
  }
};

export { cloudinary };
