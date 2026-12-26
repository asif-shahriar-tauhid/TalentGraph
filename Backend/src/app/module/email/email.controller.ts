import type { Request, Response } from "express";
import httpStatus from "http-status";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import type { IRequestUser } from "../auth/auth.interface";
import { escapeHtml } from "./email.templates";
import { verifyJobDigestUnsubscribeToken } from "./email.unsubscribe";

const setHtmlSecurityHeaders = (res: Response) => {
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
  );
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
};

const renderUnsubscribeHtml = (opts: {
  title: string;
  bodyHtml: string;
}): string => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(opts.title)} | TalentGraph</title>
</head>
<body style="margin:0; padding:48px 16px; background:#F8FAFC; color:#090D16; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;">
  <main style="max-width:460px; margin:0 auto; background:#FFFFFF; border:1px solid #E2E8F0; border-radius:12px; padding:32px; box-sizing:border-box;">
    <div style="font-size:20px; font-weight:800; letter-spacing:-0.02em; margin-bottom:20px;">
      <span>Talent</span><span style="color:#D4621A;">Graph</span>
    </div>
    <h1 style="margin:0 0 12px; font-size:20px; font-weight:700; color:#090D16;">${escapeHtml(opts.title)}</h1>
    ${opts.bodyHtml}
  </main>
</body>
</html>`;

const extractToken = (req: Request): string => {
  const fromQuery = typeof req.query?.token === "string" ? req.query.token.trim() : "";
  if (fromQuery) return fromQuery;
  const fromBody =
    req.body && typeof req.body === "object" && typeof req.body.token === "string"
      ? req.body.token.trim()
      : "";
  return fromBody;
};

const getPreferences = catchAsync(async (req: Request, res: Response) => {
  const user = req.user as unknown as IRequestUser;
  const record = await prisma.user.findUnique({
    where: { id: user.userId },
    select: {
      jobRecommendationEmailsEnabled: true,
      lastJobDigestSentAt: true,
    },
  });

  if (!record) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found.");
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Email preferences fetched successfully.",
    data: record,
  });
});

const updatePreferences = catchAsync(async (req: Request, res: Response) => {
  const user = req.user as unknown as IRequestUser;
  const { jobRecommendationEmailsEnabled } = req.body as {
    jobRecommendationEmailsEnabled: boolean;
  };

  const updated = await prisma.user.update({
    where: { id: user.userId },
    data: { jobRecommendationEmailsEnabled },
    select: {
      jobRecommendationEmailsEnabled: true,
      lastJobDigestSentAt: true,
    },
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: jobRecommendationEmailsEnabled
      ? "Subscribed to job recommendation emails."
      : "Unsubscribed from job recommendation emails.",
    data: updated,
  });
});

const getUnsubscribePage = catchAsync(async (req: Request, res: Response) => {
  const token = extractToken(req);
  const verified = verifyJobDigestUnsubscribeToken(token);
  setHtmlSecurityHeaders(res);

  if (!verified.valid) {
    res.status(httpStatus.BAD_REQUEST).send(
      renderUnsubscribeHtml({
        title: "Invalid or expired unsubscribe link",
        bodyHtml: `<p style="margin:0 0 16px; font-size:14px; line-height:1.6; color:#475569;">This unsubscribe link could not be verified. You can update your email preferences anytime from your TalentGraph account settings.</p>
        <a href="${escapeHtml(`${config.primary_frontend_url}/candidate/notifications`)}" style="display:inline-block; padding:10px 18px; border-radius:8px; background:#090D16; color:#FFFFFF; text-decoration:none; font-size:14px; font-weight:600;">Go to Notification Settings</a>`,
      }),
    );
    return;
  }

  res.status(httpStatus.OK).send(
    renderUnsubscribeHtml({
      title: "Unsubscribe from job digests",
      bodyHtml: `<p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#475569;">Confirm below to stop receiving TalentGraph job recommendation digest emails. Transactional account and application updates will not be affected.</p>
      <form method="POST" action="/api/v1/email-preferences/unsubscribe">
        <input type="hidden" name="token" value="${escapeHtml(token)}" />
        <button type="submit" style="cursor:pointer; border:none; border-radius:8px; background:#D4621A; color:#FFFFFF; padding:12px 20px; font-size:14px; font-weight:600;">Confirm unsubscribe</button>
      </form>`,
    }),
  );
});

const postUnsubscribe = catchAsync(async (req: Request, res: Response) => {
  const token = extractToken(req);
  const verified = verifyJobDigestUnsubscribeToken(token);
  const acceptHeader = String(req.headers?.accept ?? "");
  const isOneClickOrJson =
    Boolean(
      req.body &&
        typeof req.body === "object" &&
        "List-Unsubscribe" in (req.body as Record<string, unknown>),
    ) ||
    Boolean(req.is?.("application/json")) ||
    !acceptHeader.includes("text/html");

  if (!verified.valid) {
    if (isOneClickOrJson) {
      res.status(httpStatus.BAD_REQUEST).json({
        success: false,
        statusCode: httpStatus.BAD_REQUEST,
        message: "Invalid or expired unsubscribe token.",
      });
      return;
    }

    setHtmlSecurityHeaders(res);
    res.status(httpStatus.BAD_REQUEST).send(
      renderUnsubscribeHtml({
        title: "Invalid or expired unsubscribe link",
        bodyHtml: `<p style="margin:0 0 16px; font-size:14px; line-height:1.6; color:#475569;">This unsubscribe token could not be verified. Please manage your preferences in TalentGraph.</p>`,
      }),
    );
    return;
  }

  await prisma.user.updateMany({
    where: { id: verified.userId },
    data: { jobRecommendationEmailsEnabled: false },
  });

  if (isOneClickOrJson) {
    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Unsubscribed from job recommendation emails.",
      data: { unsubscribed: true },
    });
    return;
  }

  setHtmlSecurityHeaders(res);
  res.status(httpStatus.OK).send(
    renderUnsubscribeHtml({
      title: "You are unsubscribed",
      bodyHtml: `<p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#475569;">You will no longer receive job recommendation digest emails from TalentGraph. You can opt back in anytime from your notification preferences.</p>
      <a href="${escapeHtml(`${config.primary_frontend_url}/candidate/notifications`)}" style="display:inline-block; padding:10px 18px; border-radius:8px; background:#D4621A; color:#FFFFFF; text-decoration:none; font-size:14px; font-weight:600;">Manage Preferences</a>`,
    }),
  );
});

export const EmailController = {
  getPreferences,
  updatePreferences,
  getUnsubscribePage,
  postUnsubscribe,
};
