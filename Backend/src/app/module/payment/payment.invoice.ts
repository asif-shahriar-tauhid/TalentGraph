import httpStatus from "http-status";
import PDFDocument from "pdfkit";
import {
  cloudinary,
  deleteFromCloudinary,
  parseCloudinaryAssetFromUrl,
  uploadToCloudinary,
} from "../../lib/cloudinary";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
import { EmailService } from "../email/email.service";
import { PAYMENT_PLANS, type PaymentPlanCode, formatMoney } from "./payment.plans";

export interface InvoiceData {
  paymentId: string;
  merchantInvoiceNumber: string;
  planName: string;
  planCode: string;
  amount: string;
  currency: string;
  status: string;
  gateway: string;
  gatewayPaymentId: string | null;
  gatewayTransactionId: string | null;
  payerName: string;
  payerEmail: string;
  companyName?: string | null;
  paidAt: string;
  userId?: string | null;
  ownerType?: "CANDIDATE" | "COMPANY";
  validUntilText?: string | null;
}

export interface InvoiceStorage {
  uploadRaw(
    buffer: Buffer,
    folder: string,
    options?: Record<string, unknown>,
  ): Promise<{ secure_url: string; public_id: string }>;
  deleteRaw(publicId: string): Promise<void>;
}

const defaultInvoiceStorage: InvoiceStorage = {
  uploadRaw: (buffer, folder, options = {}) =>
    uploadToCloudinary(buffer, folder, { resource_type: "raw", ...options }),
  deleteRaw: (publicId) => deleteFromCloudinary(publicId, "raw"),
};

/** Generates an A4 PDF receipt buffer. Uses ASCII "BDT" because Helvetica lacks U+09F3 (৳). */
export const generateInvoicePdf = (data: InvoiceData): Promise<Buffer> => {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(20).font("Helvetica-Bold").text("TalentGraph Payment Receipt", {
      align: "left",
    });
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .font("Helvetica")
      .fillColor("#555555")
      .text("Server-verified bKash Tokenized Checkout invoice");
    doc.moveDown(1);

    doc.strokeColor("#E2E8F0").lineWidth(1).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(1);

    const row = (label: string, value: string) => {
      const y = doc.y;
      doc.fontSize(10).font("Helvetica-Bold").fillColor("#111827").text(label, 50, y, {
        width: 170,
      });
      doc.fontSize(10).font("Helvetica").fillColor("#374151").text(value, 225, y, {
        width: 320,
      });
      doc.moveDown(0.6);
    };

    row("Invoice Number", data.merchantInvoiceNumber);
    row("Payment ID", data.paymentId);
    row("Status", data.status);
    row("Plan", `${data.planName} (${data.planCode})`);
    row("Amount Paid", `${data.currency} ${formatMoney(data.amount)}`);
    row("Gateway", data.gateway);
    row("bKash Payment ID", data.gatewayPaymentId ?? "N/A");
    row("bKash Transaction ID", data.gatewayTransactionId ?? "N/A");
    row("Paid At (UTC)", data.paidAt);
    doc.moveDown(0.5);

    doc.strokeColor("#E2E8F0").lineWidth(1).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(1);

    row("Billed To", data.payerName);
    row("Email", data.payerEmail);
    if (data.companyName) {
      row("Company", data.companyName);
    }

    doc.moveDown(1.5);
    doc
      .fontSize(9)
      .font("Helvetica")
      .fillColor("#6B7280")
      .text(
        "This receipt was generated automatically from server-reconciled payment state. Candidate payments never alter SkillGraph scores, match scores, or hiring rank.",
        { align: "left" },
      );

    doc.end();
  });
};

export const buildInvoiceData = async (paymentId: string): Promise<InvoiceData> => {
  const tx = await prisma.transaction.findUnique({
    where: { id: paymentId },
    include: {
      candidate: { include: { user: { select: { id: true, name: true, email: true } } } },
      company: {
        include: {
          recruiters: {
            include: { user: { select: { id: true, name: true, email: true, role: true } } },
          },
        },
      },
      subscription: {
        select: { currentPeriodEnd: true },
      },
    },
  });

  if (!tx) {
    throw new AppError(httpStatus.NOT_FOUND, "Transaction not found.");
  }

  const plan = PAYMENT_PLANS[tx.planCode as PaymentPlanCode];
  const primaryRecruiter =
    tx.company?.recruiters.find((r) => r.user.role === "RECRUITER") ??
    tx.company?.recruiters[0];

  const payerName = tx.candidate?.user.name ?? primaryRecruiter?.user.name ?? "TalentGraph Customer";
  const payerEmail = tx.candidate?.user.email ?? primaryRecruiter?.user.email ?? "";
  const userId = tx.candidate?.user.id ?? primaryRecruiter?.user.id ?? tx.initiatedByUserId ?? null;
  const ownerType: "CANDIDATE" | "COMPANY" = tx.companyId ? "COMPANY" : "CANDIDATE";
  const validUntilText = tx.subscription?.currentPeriodEnd
    ? tx.subscription.currentPeriodEnd.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    : null;

  return {
    paymentId: tx.id,
    merchantInvoiceNumber: tx.merchantInvoiceNumber,
    planName: plan?.name ?? tx.planCode,
    planCode: tx.planCode,
    amount: tx.amount.toString(),
    currency: tx.currency,
    status: tx.status,
    gateway: tx.gateway,
    gatewayPaymentId: tx.gatewayPaymentId,
    gatewayTransactionId: tx.gatewayTransactionId,
    payerName,
    payerEmail,
    companyName: tx.company?.name ?? null,
    paidAt: (tx.completedAt ?? tx.updatedAt).toISOString(),
    userId,
    ownerType,
    validUntilText,
  };
};

export const generateAndPersistInvoice = async (
  paymentId: string,
  storage: InvoiceStorage = defaultInvoiceStorage,
): Promise<{
  invoiceUrl: string;
  invoicePublicId: string;
  pdfBuffer: Buffer;
  data: InvoiceData;
}> => {
  const data = await buildInvoiceData(paymentId);
  const pdfBuffer = await generateInvoicePdf(data);

  const uploaded = await storage.uploadRaw(pdfBuffer, "talentgraph/invoices", {
    public_id: `${data.merchantInvoiceNumber}.pdf`,
    overwrite: true,
  });

  try {
    await prisma.transaction.update({
      where: { id: paymentId },
      data: {
        invoiceUrl: uploaded.secure_url,
        invoicePublicId: uploaded.public_id,
      },
    });
  } catch (err) {
    await storage.deleteRaw(uploaded.public_id);
    throw err;
  }

  return {
    invoiceUrl: uploaded.secure_url,
    invoicePublicId: uploaded.public_id,
    pdfBuffer,
    data,
  };
};

export const emailInvoiceReceipt = async (
  data: InvoiceData,
  pdfBuffer?: Buffer | null,
): Promise<boolean> => {
  if (!data.payerEmail) {
    return false;
  }

  const invoiceUrl =
    data.ownerType === "COMPANY" ? "/recruiter/billing" : "/candidate/subscription";

  const result = await EmailService.sendPaymentReceipt({
    userId: data.userId ?? null,
    to: data.payerEmail,
    recipientName: data.payerName,
    planName: data.planName,
    invoiceNumber: data.merchantInvoiceNumber,
    amountFormatted: `${data.currency} ${formatMoney(data.amount)}`,
    validUntilText: data.validUntilText ?? null,
    invoiceUrl,
    idempotencyKey: `payment_receipt:${data.paymentId}`,
    attachments:
      pdfBuffer && Buffer.isBuffer(pdfBuffer)
        ? [
            {
              filename: sanitizeInvoiceFilename(data.merchantInvoiceNumber),
              content: pdfBuffer,
              contentType: "application/pdf",
            },
          ]
        : undefined,
  });

  return result.status === "SENT";
};

const isPdfBuffer = (buffer: Buffer): boolean =>
  buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";

export const sanitizeInvoiceFilename = (merchantInvoiceNumber: string): string => {
  const base = merchantInvoiceNumber
    .replace(/\.pdf$/i, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "")
    .slice(0, 80);
  return `${base || "invoice"}.pdf`;
};

export const buildInvoiceDownloadPath = (paymentId: string): string =>
  `/api/v1/payments/${encodeURIComponent(paymentId)}/invoice?download=1`;

const resolveInvoiceUrl = (url: string, paymentId: string): string => {
  const asset = parseCloudinaryAssetFromUrl(url);
  if (!asset || asset.resourceType !== "raw") {
    return url;
  }

  const cld = cloudinary.config();
  if (
    !cld.cloud_name ||
    !cld.api_key ||
    !cld.api_secret ||
    asset.cloudName !== cld.cloud_name
  ) {
    return buildInvoiceDownloadPath(paymentId);
  }

  try {
    const signed = cloudinary.utils.private_download_url(asset.publicId, "", {
      resource_type: "raw",
      type: asset.deliveryType,
      expires_at: Math.floor(Date.now() / 1000) + 300,
    });
    return signed || buildInvoiceDownloadPath(paymentId);
  } catch (err) {
    console.warn(`[payment] Failed to sign invoice URL for ${paymentId}:`, err);
    return buildInvoiceDownloadPath(paymentId);
  }
};

const findAuthorizedCompletedTransaction = async (
  paymentId: string,
  user: { userId: string; role: string },
) => {
  const tx = await prisma.transaction.findFirst({
    where: {
      OR: [
        { id: paymentId },
        { gatewayPaymentId: paymentId },
        { merchantInvoiceNumber: paymentId },
      ],
    },
    include: {
      candidate: { select: { userId: true } },
      company: {
        select: {
          recruiters: { select: { userId: true } },
        },
      },
    },
  });

  if (!tx) {
    throw new AppError(httpStatus.NOT_FOUND, "Payment transaction not found.");
  }

  const isAdmin = user.role === "SYSTEM_ADMIN";
  const isCandidateOwner = tx.candidate?.userId === user.userId;
  const isCompanyMember = Boolean(
    tx.company?.recruiters.some((recruiter) => recruiter.userId === user.userId),
  );

  if (!isAdmin && !isCandidateOwner && !isCompanyMember) {
    throw new AppError(httpStatus.FORBIDDEN, "You do not have access to this invoice.");
  }

  if (tx.status !== "COMPLETED") {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Invoice is only available for completed payments.",
    );
  }

  return tx;
};

export const getOrCreateInvoice = async (
  paymentId: string,
  user: { userId: string; role: string },
  storage: InvoiceStorage = defaultInvoiceStorage,
): Promise<{ paymentId: string; invoiceUrl: string; invoicePublicId: string | null }> => {
  const tx = await findAuthorizedCompletedTransaction(paymentId, user);

  if (tx.invoiceUrl) {
    return {
      paymentId: tx.id,
      invoiceUrl: resolveInvoiceUrl(tx.invoiceUrl, tx.id),
      invoicePublicId: tx.invoicePublicId,
    };
  }

  try {
    const generated = await generateAndPersistInvoice(tx.id, storage);
    return {
      paymentId: tx.id,
      invoiceUrl: resolveInvoiceUrl(generated.invoiceUrl, tx.id),
      invoicePublicId: generated.invoicePublicId,
    };
  } catch (err) {
    console.warn(`[payment] Failed to upload invoice for ${tx.id}; falling back to direct download:`, err);
    return {
      paymentId: tx.id,
      invoiceUrl: buildInvoiceDownloadPath(tx.id),
      invoicePublicId: null,
    };
  }
};

export const getInvoicePdf = async (
  paymentId: string,
  user: { userId: string; role: string },
): Promise<{ paymentId: string; filename: string; pdfBuffer: Buffer }> => {
  const tx = await findAuthorizedCompletedTransaction(paymentId, user);
  const filename = sanitizeInvoiceFilename(tx.merchantInvoiceNumber);

  let pdfBuffer: Buffer;
  try {
    pdfBuffer = await generateInvoicePdf(await buildInvoiceData(tx.id));
  } catch (err) {
    console.warn(`[payment] Failed to generate invoice PDF for ${tx.id}:`, err);
    throw new AppError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "Unable to generate invoice PDF.",
    );
  }

  if (pdfBuffer.length === 0 || !isPdfBuffer(pdfBuffer)) {
    throw new AppError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "Unable to generate invoice PDF.",
    );
  }

  return { paymentId: tx.id, filename, pdfBuffer };
};
