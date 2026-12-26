import type { SendMailOptions } from "nodemailer";
import type { Prisma } from "../../../generated/prisma/client";
import config from "../../config";
import { transporter } from "../../lib/nodemailer";
import { prisma } from "../../lib/prisma";
import {
  type ApplicationReceivedTemplateInput,
  type ApplicationStatusUpdateTemplateInput,
  type AssessmentReadyTemplateInput,
  type AssessmentResultsReadyTemplateInput,
  type EmailContent,
  type EmailVerificationTemplateInput,
  type JobRecommendationDigestTemplateInput,
  type PasswordResetTemplateInput,
  type PaymentReceiptTemplateInput,
  type SubscriptionExpiringSoonTemplateInput,
  buildApplicationReceivedTemplate,
  buildApplicationStatusUpdateTemplate,
  buildAssessmentReadyTemplate,
  buildAssessmentResultsReadyTemplate,
  buildEmailVerificationTemplate,
  buildJobRecommendationDigestTemplate,
  buildPasswordResetTemplate,
  buildPaymentReceiptTemplate,
  buildSubscriptionExpiringSoonTemplate,
} from "./email.templates";

export const MAX_EMAIL_ATTACHMENT_BYTES = 2 * 1024 * 1024;

export interface SafePdfAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface SendTemplatedEmailOptions {
  userId?: string | null;
  to: string;
  template: string;
  idempotencyKey: string;
  content: EmailContent;
  headers?: Record<string, string>;
  attachments?: SafePdfAttachment[];
  metadata?: Prisma.InputJsonValue;
}

export type SendEmailResult =
  | { status: "SENT"; deliveryId: string }
  | { status: "FAILED"; deliveryId?: string }
  | { status: "SKIPPED" }
  | { status: "DUPLICATE_SKIPPED" };

let warnedDisabled = false;

export const _emailInternals = {
  sendMail: (options: SendMailOptions) => transporter.sendMail(options),
  resetState: () => {
    warnedDisabled = false;
  },
};

const resolveSmtpConfigured = (): boolean => {
  const user =
    process.env.SMTP_USER !== undefined
      ? process.env.SMTP_USER.trim()
      : (config.smtp_user ?? "").trim();
  const pass =
    process.env.SMTP_PASSWORD !== undefined
      ? process.env.SMTP_PASSWORD.trim()
      : (config.smtp_password ?? "").trim();
  return Boolean(user && pass);
};

const resolveEmailNotificationsEnabled = (): boolean => {
  if (process.env.EMAIL_NOTIFICATIONS_ENABLED !== undefined) {
    const normalized = process.env.EMAIL_NOTIFICATIONS_ENABLED.trim().toLowerCase();
    return normalized !== "false" && normalized !== "0" && normalized !== "no";
  }
  return config.email_notifications_enabled;
};

const resolveEmailFrom = (): string => {
  if (process.env.EMAIL_FROM !== undefined && process.env.EMAIL_FROM.trim()) {
    return process.env.EMAIL_FROM.trim();
  }
  if (process.env.EMAIL_SENDER !== undefined && process.env.EMAIL_SENDER.trim()) {
    return process.env.EMAIL_SENDER.trim();
  }
  return config.email_from || config.email_sender || "TalentGraph <no-reply@talentgraph.app>";
};

export const isEmailEnabled = (): boolean =>
  resolveEmailNotificationsEnabled() && resolveSmtpConfigured();

const isPdfBuffer = (buffer: Buffer): boolean =>
  buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";

export const filterSafePdfAttachments = (
  attachments?: SafePdfAttachment[],
): Array<{ filename: string; content: Buffer; contentType: string }> => {
  if (!attachments || attachments.length === 0) return [];
  const safe: Array<{ filename: string; content: Buffer; contentType: string }> = [];
  for (const item of attachments) {
    if (!Buffer.isBuffer(item.content)) continue;
    if (item.content.length === 0 || item.content.length > MAX_EMAIL_ATTACHMENT_BYTES) {
      continue;
    }
    if (!isPdfBuffer(item.content)) continue;
    safe.push({
      filename: item.filename.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 100) || "receipt.pdf",
      content: item.content,
      contentType: "application/pdf",
    });
  }
  return safe;
};

const isPrismaUniqueError = (err: unknown): boolean =>
  Boolean(
    err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: unknown }).code === "P2002",
  );

const extractSafeErrorCode = (err: unknown): string => {
  if (err && typeof err === "object") {
    const code = (err as { code?: unknown; responseCode?: unknown }).code;
    if (typeof code === "string" && /^[A-Z0-9_]+$/i.test(code)) return code;
    const responseCode = (err as { responseCode?: unknown }).responseCode;
    if (typeof responseCode === "number") return String(responseCode);
    const name = (err as { name?: unknown }).name;
    if (typeof name === "string" && /^[A-Za-z0-9_]+$/.test(name)) return name;
  }
  return "UNKNOWN";
};

export const sendTemplatedEmail = async (
  options: SendTemplatedEmailOptions,
): Promise<SendEmailResult> => {
  const recipient = options.to.trim().toLowerCase();
  if (!recipient) {
    return { status: "SKIPPED" };
  }

  if (!isEmailEnabled()) {
    if (!warnedDisabled) {
      warnedDisabled = true;
      console.warn(
        "[email.service] Email notifications are disabled or SMTP credentials are missing; skipping sends.",
      );
    }
    return { status: "SKIPPED" };
  }

  let deliveryId: string;
  try {
    const claimed = await prisma.emailDelivery.create({
      data: {
        userId: options.userId ?? null,
        recipientEmail: recipient,
        template: options.template,
        idempotencyKey: options.idempotencyKey,
        status: "PENDING",
        ...(options.metadata !== undefined ? { metadata: options.metadata } : {}),
      },
      select: { id: true },
    });
    deliveryId = claimed.id;
  } catch (err) {
    if (isPrismaUniqueError(err)) {
      return { status: "DUPLICATE_SKIPPED" };
    }
    console.warn(
      `[email.service] Failed to record email delivery for template=${options.template} (code=${extractSafeErrorCode(err)}).`,
    );
    return { status: "FAILED" };
  }

  const safeAttachments = filterSafePdfAttachments(options.attachments);

  try {
    await _emailInternals.sendMail({
      from: resolveEmailFrom(),
      to: recipient,
      subject: options.content.subject,
      html: options.content.html,
      text: options.content.text,
      ...(options.headers ? { headers: options.headers } : {}),
      ...(safeAttachments.length > 0 ? { attachments: safeAttachments } : {}),
    });

    await prisma.emailDelivery
      .update({
        where: { id: deliveryId },
        data: { status: "SENT", sentAt: new Date() },
      })
      .catch((updateErr) => {
        console.warn(
          `[email.service] Sent template=${options.template} but failed to mark SENT (code=${extractSafeErrorCode(updateErr)}).`,
        );
      });

    return { status: "SENT", deliveryId };
  } catch (err) {
    const errCode = extractSafeErrorCode(err);
    console.warn(
      `[email.service] Failed to send template=${options.template} (code=${errCode}).`,
    );

    const existingMeta =
      options.metadata && typeof options.metadata === "object" && !Array.isArray(options.metadata)
        ? (options.metadata as Record<string, unknown>)
        : {};

    await prisma.emailDelivery
      .update({
        where: { id: deliveryId },
        data: {
          status: "FAILED",
          metadata: { ...existingMeta, errorCode: errCode } as Prisma.InputJsonValue,
        },
      })
      .catch(() => {});

    return { status: "FAILED", deliveryId };
  }
};

interface BaseDispatchParams {
  userId?: string | null;
  to: string;
  idempotencyKey: string;
}

const sendEmailVerification = (
  params: BaseDispatchParams & EmailVerificationTemplateInput,
): Promise<SendEmailResult> =>
  sendTemplatedEmail({
    userId: params.userId,
    to: params.to,
    template: "email_verification",
    idempotencyKey: params.idempotencyKey,
    content: buildEmailVerificationTemplate(params),
  });

const sendPasswordReset = (
  params: BaseDispatchParams & PasswordResetTemplateInput,
): Promise<SendEmailResult> =>
  sendTemplatedEmail({
    userId: params.userId,
    to: params.to,
    template: "password_reset",
    idempotencyKey: params.idempotencyKey,
    content: buildPasswordResetTemplate(params),
  });

const sendApplicationReceived = (
  params: BaseDispatchParams & ApplicationReceivedTemplateInput,
): Promise<SendEmailResult> =>
  sendTemplatedEmail({
    userId: params.userId,
    to: params.to,
    template: "application_received",
    idempotencyKey: params.idempotencyKey,
    content: buildApplicationReceivedTemplate(params),
  });

const sendAssessmentReady = (
  params: BaseDispatchParams & AssessmentReadyTemplateInput,
): Promise<SendEmailResult> =>
  sendTemplatedEmail({
    userId: params.userId,
    to: params.to,
    template: "assessment_ready",
    idempotencyKey: params.idempotencyKey,
    content: buildAssessmentReadyTemplate(params),
  });

const sendAssessmentResultsReady = (
  params: BaseDispatchParams & AssessmentResultsReadyTemplateInput,
): Promise<SendEmailResult> =>
  sendTemplatedEmail({
    userId: params.userId,
    to: params.to,
    template: "assessment_results_ready",
    idempotencyKey: params.idempotencyKey,
    content: buildAssessmentResultsReadyTemplate(params),
  });

const sendApplicationStatusUpdate = (
  params: BaseDispatchParams & ApplicationStatusUpdateTemplateInput,
): Promise<SendEmailResult> =>
  sendTemplatedEmail({
    userId: params.userId,
    to: params.to,
    template: "application_status_update",
    idempotencyKey: params.idempotencyKey,
    content: buildApplicationStatusUpdateTemplate(params),
  });

const sendPaymentReceipt = (
  params: BaseDispatchParams &
    PaymentReceiptTemplateInput & { attachments?: SafePdfAttachment[] },
): Promise<SendEmailResult> => {
  const safeAttachments = filterSafePdfAttachments(params.attachments);
  return sendTemplatedEmail({
    userId: params.userId,
    to: params.to,
    template: "payment_receipt",
    idempotencyKey: params.idempotencyKey,
    content: buildPaymentReceiptTemplate({
      ...params,
      hasPdfAttachment: safeAttachments.length > 0,
    }),
    attachments: safeAttachments,
  });
};

const sendSubscriptionExpiringSoon = (
  params: BaseDispatchParams & SubscriptionExpiringSoonTemplateInput,
): Promise<SendEmailResult> =>
  sendTemplatedEmail({
    userId: params.userId,
    to: params.to,
    template: "subscription_expiring_soon",
    idempotencyKey: params.idempotencyKey,
    content: buildSubscriptionExpiringSoonTemplate(params),
  });

const sendJobRecommendationDigest = (
  params: BaseDispatchParams &
    JobRecommendationDigestTemplateInput & {
      jobIds: string[];
      listUnsubscribeUrl: string;
    },
): Promise<SendEmailResult> =>
  sendTemplatedEmail({
    userId: params.userId,
    to: params.to,
    template: "job_recommendation_digest",
    idempotencyKey: params.idempotencyKey,
    content: buildJobRecommendationDigestTemplate(params),
    headers: {
      "List-Unsubscribe": `<${params.listUnsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    metadata: { jobIds: params.jobIds } as Prisma.InputJsonValue,
  });

export const EmailService = {
  isEmailEnabled,
  sendTemplatedEmail,
  sendEmailVerification,
  sendPasswordReset,
  sendApplicationReceived,
  sendAssessmentReady,
  sendAssessmentResultsReady,
  sendApplicationStatusUpdate,
  sendPaymentReceipt,
  sendSubscriptionExpiringSoon,
  sendJobRecommendationDigest,
};
