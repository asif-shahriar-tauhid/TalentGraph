import { type UploadApiResponse, v2 as cloudinary } from "cloudinary";
import config from "../config";

cloudinary.config({
  cloud_name: config.cloudinary_cloud_name,
  api_key: config.cloudinary_api_key,
  api_secret: config.cloudinary_api_secret,
});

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
