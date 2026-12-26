import type { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";
import multer from "multer";
import { ZodError } from "zod";
import { Prisma } from "../../generated/prisma/client";
import config from "../config";
import { AppError } from "../utils/AppError";

const MULTER_MESSAGES: Record<string, { status: number; message: string }> = {
  LIMIT_FILE_SIZE: { status: httpStatus.REQUEST_ENTITY_TOO_LARGE, message: "Uploaded file is too large." },
  LIMIT_FILE_COUNT: { status: httpStatus.BAD_REQUEST, message: "Too many files uploaded." },
  LIMIT_UNEXPECTED_FILE: { status: httpStatus.BAD_REQUEST, message: "Unexpected file field in upload." },
};

export const formatUniqueTarget = (target: unknown): string => {
  if (Array.isArray(target)) return target.join(", ");
  if (typeof target === "string") return target;
  return "unique field";
};

const PG_SQLSTATE_REGEX = /^(08|22|23|28|3D|42|53|57|XX)[0-9A-Z]{3}$/;
const SOCKET_ERROR_CODES = new Set(["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EPIPE"]);

const isPrismaErrorName = (err: any, name: string): boolean => err?.name === name;

const isRawDatabaseError = (err: any): boolean => {
  if (err?.name === "DatabaseError") return true;
  if (typeof err?.code !== "string") return false;
  return (
    typeof err?.severity === "string" ||
    typeof err?.routine === "string" ||
    PG_SQLSTATE_REGEX.test(err.code)
  );
};

export const globalErrorHandler = (
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction,
) => {
  let statusCode: number = httpStatus.INTERNAL_SERVER_ERROR;
  let message = "Internal Server Error";
  let errorSources: Array<{ path: string | number; message: string }> = [];

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
  } else if (err instanceof ZodError) {
    statusCode = httpStatus.BAD_REQUEST;
    message = "Validation Error";
    errorSources = err.issues.map((issue) => ({
      path: String(issue.path[issue.path.length - 1] ?? ""),
      message: issue.message,
    }));
  } else if (err instanceof multer.MulterError) {
    const mapped = MULTER_MESSAGES[err.code];
    statusCode = mapped?.status ?? httpStatus.BAD_REQUEST;
    message = mapped?.message ?? "File upload error.";
  } else if (err?.type === "entity.parse.failed") {
    statusCode = httpStatus.BAD_REQUEST;
    message = "Malformed JSON in request body.";
  } else if (err?.type === "entity.too.large") {
    statusCode = httpStatus.REQUEST_ENTITY_TOO_LARGE;
    message = "Request body is too large.";
  } else if (
    err instanceof Prisma.PrismaClientValidationError ||
    isPrismaErrorName(err, "PrismaClientValidationError")
  ) {
    statusCode = httpStatus.BAD_REQUEST;
    message = "Incorrect field types or missing required fields in database query.";
  } else if (
    err instanceof Prisma.PrismaClientKnownRequestError ||
    isPrismaErrorName(err, "PrismaClientKnownRequestError")
  ) {
    if (err.code === "P2002") {
      statusCode = httpStatus.CONFLICT;
      message = `Duplicate key error: Field (${formatUniqueTarget(err.meta?.target)}) already exists.`;
    } else if (err.code === "P2003") {
      statusCode = httpStatus.BAD_REQUEST;
      message = "Foreign key constraint failed.";
    } else if (err.code === "P2025") {
      statusCode = httpStatus.NOT_FOUND;
      message = "Record not found.";
    } else {
      statusCode = httpStatus.INTERNAL_SERVER_ERROR;
      message = "A database error occurred. Please try again shortly.";
    }
  } else if (
    err instanceof Prisma.PrismaClientInitializationError ||
    isPrismaErrorName(err, "PrismaClientInitializationError")
  ) {
    if (err.errorCode === "P1000") {
      statusCode = httpStatus.SERVICE_UNAVAILABLE;
      message = "Service temporarily unavailable. Please try again shortly.";
    } else if (err.errorCode === "P1001") {
      statusCode = httpStatus.SERVICE_UNAVAILABLE;
      message = "Cannot reach database server. Please check connectivity.";
    } else {
      statusCode = httpStatus.SERVICE_UNAVAILABLE;
      message = "Database service temporarily unavailable. Please try again shortly.";
    }
  } else if (typeof err?.name === "string" && err.name.startsWith("PrismaClient")) {
    statusCode = httpStatus.INTERNAL_SERVER_ERROR;
    message = "A database error occurred. Please try again shortly.";
  } else if (isRawDatabaseError(err)) {
    const code = typeof err?.code === "string" ? err.code : "";
    const isUnavailable =
      code.startsWith("08") ||
      code.startsWith("28") ||
      code.startsWith("53") ||
      code.startsWith("57");
    statusCode = isUnavailable
      ? httpStatus.SERVICE_UNAVAILABLE
      : httpStatus.INTERNAL_SERVER_ERROR;
    message = isUnavailable
      ? "Database service temporarily unavailable. Please try again shortly."
      : "A database error occurred. Please try again shortly.";
  } else if (typeof err?.code === "string" && SOCKET_ERROR_CODES.has(err.code)) {
    statusCode = httpStatus.SERVICE_UNAVAILABLE;
    message = "Service temporarily unavailable. Please try again shortly.";
  } else if (err?.name === "JsonWebTokenError") {
    statusCode = httpStatus.UNAUTHORIZED;
    message = "Invalid token. Please authenticate.";
  } else if (err?.name === "TokenExpiredError") {
    statusCode = httpStatus.UNAUTHORIZED;
    message = "Token has expired. Please log in again.";
  }

  // Always log full error + stack server-side; never expose raw internals, DB errors, paths, or stacks in HTTP responses.
  if (statusCode >= 500) {
    console.error("[500 Error]", req.method, req.originalUrl, err?.message, err?.stack);
  } else if (config.node_env !== "production") {
    console.error("[GlobalError]", err);
  }

  res.status(statusCode).json({
    success: false,
    statusCode,
    message,
    errorSources: errorSources.length > 0 ? errorSources : undefined,
  });
};
