import type { NextFunction, Request, Response } from "express";
import config from "../config";

/** Minimal, dependency-free equivalent of the helmet defaults that matter for a JSON API. */
export const securityHeaders = (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  // Auth tokens and personal data must never be cached by browsers/proxies.
  res.setHeader("Cache-Control", "no-store");
  if (config.node_env === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  }
  next();
};
