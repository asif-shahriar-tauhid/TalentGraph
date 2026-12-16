import multer from "multer";
import httpStatus from "http-status";
import { AppError } from "../utils/AppError";

const storage = multer.memoryStorage();

export const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const CV_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;
export const VERIFICATION_DOC_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

const mimeFilter =
  (allowed: readonly string[], message: string): multer.Options["fileFilter"] =>
  (_req, file, cb) => {
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
      return;
    }
    cb(new AppError(httpStatus.BAD_REQUEST, message));
  };

/** Avatars: 5MB, jpeg/png/webp only. */
export const uploadImage = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: mimeFilter(IMAGE_MIME_TYPES, "Only JPEG, PNG or WebP images are allowed."),
});

/** CVs: 10MB, PDF/DOCX only. */
export const uploadCV = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: mimeFilter(
    CV_MIME_TYPES,
    "Invalid file format. Only PDF (.pdf) and DOCX (.docx) documents are allowed.",
  ),
});

/** Company verification documents: up to 5 files, 10MB each, PDF/JPEG/PNG only. */
export const uploadVerificationDocs = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
  fileFilter: mimeFilter(
    VERIFICATION_DOC_MIME_TYPES,
    "Invalid document format. Only PDF (.pdf), JPEG, and PNG files are allowed.",
  ),
});


export const AUDIO_MIME_TYPES = [
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/aac",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/ogg",
  "audio/3gpp",
  "audio/3gpp2",
] as const;

/** Proctoring 30s audio clips: 10MB max, common mobile/web audio formats. */
export const uploadAudio = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: mimeFilter(
    AUDIO_MIME_TYPES,
    "Invalid audio format. Supported formats: M4A, MP4, AAC, MP3, WAV, WebM, OGG, 3GP.",
  ),
});