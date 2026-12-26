import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildFallbackInvoiceFilename,
  fetchInvoicePdfBlob,
  isValidPdfBytes,
  parseInvoiceFilename,
} from "../paymentInvoice.ts";

describe("paymentInvoice helpers", () => {
  it("builds safe fallback filenames from paymentId", () => {
    assert.equal(
      buildFallbackInvoiceFilename("pay_1234567890abcdef"),
      "talentgraph-receipt-pay_12345678.pdf",
    );
    assert.equal(
      buildFallbackInvoiceFilename("../!!"),
      "talentgraph-receipt-payment.pdf",
    );
  });

  it("parses Content-Disposition filenames and strips path traversal/CRLF", () => {
    assert.equal(
      parseInvoiceFilename('attachment; filename="TG-INV-100.pdf"', "p1"),
      "TG-INV-100.pdf",
    );
    assert.equal(
      parseInvoiceFilename("attachment; filename*=UTF-8''TG%20Receipt%201.pdf", "p1"),
      "TG_Receipt_1.pdf",
    );
    assert.equal(
      parseInvoiceFilename('attachment; filename="../../evil\r\nname.pdf"', "p1"),
      "evilname.pdf",
    );
    assert.equal(
      parseInvoiceFilename(null, "abc123"),
      "talentgraph-receipt-abc123.pdf",
    );
  });

  it("validates %PDF- magic header boundaries (0B, 4B, 5B)", () => {
    assert.equal(isValidPdfBytes(new Uint8Array([])), false);
    assert.equal(isValidPdfBytes(new TextEncoder().encode("%PDF")), false);
    assert.equal(isValidPdfBytes(new TextEncoder().encode("%PDF-")), true);
    assert.equal(isValidPdfBytes(new TextEncoder().encode("<html>err</html>")), false);
  });
});

describe("fetchInvoicePdfBlob", () => {
  it("downloads valid PDF blob with Bearer token and Accept: application/pdf", async () => {
    const pdfBytes = new TextEncoder().encode("%PDF-1.7\nreceipt");
    let seenUrl = "";
    let seenAuth = "";
    let seenAccept = "";

    const result = await fetchInvoicePdfBlob({
      paymentId: "pay/1",
      baseUrl: "https://api.example.com/api/v1/",
      getToken: () => "tok-1",
      fetchImpl: async (url, init) => {
        seenUrl = String(url);
        const headers = init?.headers ?? {};
        seenAuth = headers.Authorization;
        seenAccept = headers.Accept;
        return new Response(pdfBytes, {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-disposition": 'attachment; filename="TG-1.pdf"',
          },
        });
      },
    });

    assert.equal(seenUrl, "https://api.example.com/api/v1/payments/pay%2F1/invoice?download=1");
    assert.equal(seenAuth, "Bearer tok-1");
    assert.equal(seenAccept, "application/pdf");
    assert.equal(result.filename, "TG-1.pdf");
    assert.equal(result.blob.type, "application/pdf");
    assert.equal(result.blob.size, pdfBytes.length);
  });

  it("rejects HTML/JSON/non-PDF bodies even when HTTP 200", async () => {
    for (const [body, contentType] of [
      ["<html>login</html>", "text/html"],
      [JSON.stringify({ success: true }), "application/json"],
      ["%PDF", "application/pdf"],
      ["", "application/pdf"],
    ]) {
      await assert.rejects(
        () =>
          fetchInvoicePdfBlob({
            paymentId: "p-bad",
            baseUrl: "https://api.example.com/api/v1",
            getToken: () => "tok",
            fetchImpl: async () =>
              new Response(body, { status: 200, headers: { "content-type": contentType } }),
          }),
        /invalid receipt pdf/i,
      );
    }
  });

  it("sanitizes HTTP 500 messages and retries once on 401 refresh", async () => {
    await assert.rejects(
      () =>
        fetchInvoicePdfBlob({
          paymentId: "p-500",
          baseUrl: "https://api.example.com/api/v1",
          getToken: () => "tok",
          fetchImpl: async () =>
            new Response(
              JSON.stringify({ message: "PrismaClientKnownRequestError postgres://secret" }),
              { status: 500, headers: { "content-type": "application/json" } },
            ),
        }),
      (err) => err.message === "Server error while downloading receipt PDF. Please try again shortly.",
    );

    let calls = 0;
    const out = await fetchInvoicePdfBlob({
      paymentId: "p-401",
      baseUrl: "https://api.example.com/api/v1",
      getToken: () => "expired",
      refreshToken: async () => "fresh",
      fetchImpl: async (_url, init) => {
        calls += 1;
        if (calls === 1) {
          return new Response(JSON.stringify({ message: "expired" }), { status: 401 });
        }
        assert.equal(init?.headers?.Authorization, "Bearer fresh");
        return new Response(new TextEncoder().encode("%PDF-"), {
          status: 200,
          headers: { "content-type": "application/pdf" },
        });
      },
    });
    assert.equal(calls, 2);
    assert.equal(out.filename, "talentgraph-receipt-p-401.pdf");

    await assert.rejects(
      () =>
        fetchInvoicePdfBlob({
          paymentId: "p-403",
          baseUrl: "https://api.example.com/api/v1",
          getToken: () => "tok",
          fetchImpl: async () =>
            new Response(JSON.stringify({ message: "Forbidden receipt" }), {
              status: 403,
              headers: { "content-type": "application/json" },
            }),
        }),
      /Forbidden receipt/,
    );
  });
});
