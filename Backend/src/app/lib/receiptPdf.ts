import PDFDocument from "pdfkit";

export interface IPaymentReceiptData {
  invoiceNumber: string;
  status: string;
  paidAt: Date;
  buyerName: string;
  buyerEmail: string;
  planLabel: string;
  periodStart: Date;
  periodEnd: Date;
  gateway: string;
  gatewayTransactionId: string;
  payerAccount?: string | null;
  amount: number;
  currency: string;
}

const bstDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "short",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});

const bstDateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "short",
  day: "2-digit",
});

export const maskPayerAccount = (raw?: string | null): string | null => {
  const cleaned = raw?.trim();
  if (!cleaned) return null;
  if (cleaned.includes("*")) return cleaned;
  if (cleaned.length <= 7) {
    return `${cleaned.slice(0, 2)}****`;
  }
  return `${cleaned.slice(0, 3)}****${cleaned.slice(-4)}`;
};

const formatCurrency = (amount: number, currency: string): string =>
  `${currency.toUpperCase()} ${amount.toFixed(2)}`;

const drawRow = (
  doc: PDFKit.PDFDocument,
  label: string,
  value: string,
  y: number,
  options?: { boldValue?: boolean },
): number => {
  doc
    .font("Helvetica")
    .fontSize(10)
    .fillColor("#4B5563")
    .text(label, 50, y, { width: 190 });

  doc
    .font(options?.boldValue ? "Helvetica-Bold" : "Helvetica")
    .fontSize(10)
    .fillColor("#111827")
    .text(value, 250, y, { width: 295, align: "right" });

  return y + 22;
};

export const generatePaymentReceiptPdf = (
  data: IPaymentReceiptData,
): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 50,
      info: {
        Title: `TalentGraph Receipt ${data.invoiceNumber}`,
        Author: "TalentGraph",
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer | Uint8Array) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // Header
    doc
      .font("Helvetica-Bold")
      .fontSize(22)
      .fillColor("#111827")
      .text("TalentGraph", 50, 50);

    doc
      .font("Helvetica")
      .fontSize(10)
      .fillColor("#6B7280")
      .text("Payment Receipt", 50, 78);

    const normalizedStatus = data.status.toUpperCase();
    doc
      .font("Helvetica-Bold")
      .fontSize(12)
      .fillColor("#047857")
      .text(normalizedStatus, 400, 54, { width: 145, align: "right" });

    doc
      .moveTo(50, 106)
      .lineTo(545, 106)
      .strokeColor("#E5E7EB")
      .lineWidth(1)
      .stroke();

    // Receipt details
    let y = 130;
    const paidAtBst = `${bstDateTimeFormatter.format(data.paidAt)} BST`;
    const billingPeriod = `${bstDateFormatter.format(data.periodStart)} – ${bstDateFormatter.format(data.periodEnd)} (BST)`;
    const gatewayLabel = data.gateway.toUpperCase() === "BKASH" ? "bKash" : data.gateway;
    const maskedWallet = maskPayerAccount(data.payerAccount) ?? "N/A";

    y = drawRow(doc, "Receipt / Invoice ID", data.invoiceNumber, y, { boldValue: true });
    y = drawRow(doc, "Status", normalizedStatus, y, { boldValue: true });
    y = drawRow(doc, "Date & Time", paidAtBst, y);

    y += 10;
    doc
      .moveTo(50, y)
      .lineTo(545, y)
      .strokeColor("#F3F4F6")
      .lineWidth(1)
      .stroke();
    y += 18;

    y = drawRow(doc, "Buyer Name", data.buyerName, y);
    y = drawRow(doc, "Buyer Email", data.buyerEmail, y);

    y += 10;
    doc
      .moveTo(50, y)
      .lineTo(545, y)
      .strokeColor("#F3F4F6")
      .lineWidth(1)
      .stroke();
    y += 18;

    y = drawRow(doc, "Plan", data.planLabel, y, { boldValue: true });
    y = drawRow(doc, "Billing Period", billingPeriod, y);
    y = drawRow(doc, "Gateway", gatewayLabel, y);
    y = drawRow(doc, "bKash trxID", data.gatewayTransactionId, y, { boldValue: true });
    y = drawRow(doc, "Masked Wallet", maskedWallet, y);

    y += 14;
    doc
      .moveTo(50, y)
      .lineTo(545, y)
      .strokeColor("#111827")
      .lineWidth(1)
      .stroke();
    y += 18;

    doc
      .font("Helvetica-Bold")
      .fontSize(12)
      .fillColor("#111827")
      .text("Total Amount", 50, y, { width: 200 });

    doc
      .font("Helvetica-Bold")
      .fontSize(14)
      .fillColor("#111827")
      .text(formatCurrency(data.amount, data.currency), 250, y - 1, {
        width: 295,
        align: "right",
      });

    // Footer
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#6B7280")
      .text(
        "This is an electronically generated receipt from TalentGraph. No signature is required.",
        50,
        740,
        { width: 495, align: "center" },
      );

    doc.end();
  });
