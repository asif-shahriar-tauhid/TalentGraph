import "../../../test/setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildRawCvPublicId,
  detectDownloadedFileMetadata,
  downloadCloudinaryOrRemoteFile,
  parseCloudinaryAssetFromUrl,
} from "../cloudinary";

describe("parseCloudinaryAssetFromUrl", () => {
  it("parses raw PDF URLs while keeping extension inside publicId", () => {
    const parsed = parseCloudinaryAssetFromUrl(
      "https://res.cloudinary.com/demo-cloud/raw/upload/v1730000000/application_cvs/model_comparison_5c39cbdc.pdf",
    );
    assert.deepEqual(parsed, {
      cloudName: "demo-cloud",
      resourceType: "raw",
      deliveryType: "upload",
      publicId: "application_cvs/model_comparison_5c39cbdc.pdf",
      format: "pdf",
    });
  });

  it("parses legacy extensionless raw URLs under candidate_cvs/", () => {
    const parsed = parseCloudinaryAssetFromUrl(
      "https://res.cloudinary.com/demo-cloud/raw/upload/v1720000000/candidate_cvs/legacy_resume_abc123",
    );
    assert.deepEqual(parsed, {
      cloudName: "demo-cloud",
      resourceType: "raw",
      deliveryType: "upload",
      publicId: "candidate_cvs/legacy_resume_abc123",
      format: "",
    });
  });

  it("decodes URL-encoded segments cleanly", () => {
    const parsed = parseCloudinaryAssetFromUrl(
      "https://res.cloudinary.com/demo-cloud/raw/upload/v1730000001/application_cvs/John%20Doe%20CV%20%282026%29.pdf",
    );
    assert.deepEqual(parsed, {
      cloudName: "demo-cloud",
      resourceType: "raw",
      deliveryType: "upload",
      publicId: "application_cvs/John Doe CV (2026).pdf",
      format: "pdf",
    });
  });

  it("parses image and video URLs and strips extension from publicId", () => {
    const img = parseCloudinaryAssetFromUrl(
      "https://res.cloudinary.com/demo-cloud/image/upload/c_fill,w_400/v1730000002/snapshots/cam_1.png",
    );
    assert.deepEqual(img, {
      cloudName: "demo-cloud",
      resourceType: "image",
      deliveryType: "upload",
      publicId: "snapshots/cam_1",
      format: "png",
    });

    const vid = parseCloudinaryAssetFromUrl(
      "https://res.cloudinary.com/demo-cloud/video/authenticated/s--abc123--/audio/clip_1.m4a",
    );
    assert.deepEqual(vid, {
      cloudName: "demo-cloud",
      resourceType: "video",
      deliveryType: "authenticated",
      publicId: "audio/clip_1",
      format: "m4a",
    });
  });

  it("returns null for non-Cloudinary or invalid URLs", () => {
    assert.equal(parseCloudinaryAssetFromUrl("https://example.com/files/cv.pdf"), null);
    assert.equal(parseCloudinaryAssetFromUrl("not-a-valid-url"), null);
    assert.equal(parseCloudinaryAssetFromUrl("https://res.cloudinary.com/cloud/raw"), null);
  });
});

describe("buildRawCvPublicId", () => {
  it("preserves exact .pdf and .docx extensions and sanitizes filenames", () => {
    const pdfId = buildRawCvPublicId("Ada Lovelace CV (2026)!.pdf", "pdf", "a1b2c3d4");
    assert.equal(pdfId, "Ada_Lovelace_CV_2026_a1b2c3d4.pdf");

    const docxId = buildRawCvPublicId("my/folder/Resume.docx", ".docx", "99ff0011");
    assert.equal(docxId, "Resume_99ff0011.docx");
  });

  it("avoids double extensions, defaults empty names, and generates unique ids", () => {
    const id1 = buildRawCvPublicId("candidate.pdf", ".pdf");
    const id2 = buildRawCvPublicId("candidate.pdf", ".pdf");
    assert.match(id1, /^candidate_[a-f0-9]{8}\.pdf$/);
    assert.match(id2, /^candidate_[a-f0-9]{8}\.pdf$/);
    assert.notEqual(id1, id2);

    const fallback = buildRawCvPublicId("!!!", "docx", "deadbeef");
    assert.equal(fallback, "Candidate_CV_deadbeef.docx");
  });
});

describe("detectDownloadedFileMetadata", () => {
  it("detects PDF magic bytes and produces clean .pdf filename", () => {
    const pdfBuf = Buffer.from("%PDF-1.7\n...");
    const meta = detectDownloadedFileMetadata(
      pdfBuf,
      "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/legacy_no_ext",
    );
    assert.equal(meta.contentType, "application/pdf");
    assert.equal(meta.extension, ".pdf");
    assert.equal(meta.filename, "legacy_no_ext.pdf");
  });

  it("detects DOCX PK magic bytes and produces clean .docx filename without doubling extension", () => {
    const docxBuf = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const meta = detectDownloadedFileMetadata(
      docxBuf,
      "https://res.cloudinary.com/demo/raw/upload/v1/application_cvs/My%20Resume%20%28Final%29.docx",
    );
    assert.equal(
      meta.contentType,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    assert.equal(meta.extension, ".docx");
    assert.equal(meta.filename, "My_Resume_Final.docx");
  });

  it("falls back to URL extension and then response content-type", () => {
    const unknownBuf = Buffer.from("plain-bytes");

    const byExt = detectDownloadedFileMetadata(
      unknownBuf,
      "https://cdn.example.com/docs/resume.pdf?token=123",
    );
    assert.equal(byExt.contentType, "application/pdf");
    assert.equal(byExt.extension, ".pdf");
    assert.equal(byExt.filename, "resume.pdf");

    const byHeader = detectDownloadedFileMetadata(
      unknownBuf,
      "https://cdn.example.com/download",
      "application/pdf; charset=utf-8",
      "Applicant CV (2026)!!",
    );
    assert.equal(byHeader.contentType, "application/pdf");
    assert.equal(byHeader.extension, ".pdf");
    assert.equal(byHeader.filename, "Applicant_CV_2026.pdf");
  });
});

describe("downloadCloudinaryOrRemoteFile", () => {
  it("passes an AbortSignal timeout to fetch", async () => {
    const origFetch = globalThis.fetch;
    let receivedSignal: AbortSignal | undefined | null;
    globalThis.fetch = async (_input, init) => {
      receivedSignal = init?.signal;
      return new Response(Buffer.from("%PDF-1.7\nok"), {
        status: 200,
        headers: { "content-type": "application/pdf" },
      });
    };
    try {
      const result = await downloadCloudinaryOrRemoteFile(
        "https://cdn.example.com/invoices/test.pdf",
      );
      assert.equal(receivedSignal instanceof AbortSignal, true);
      assert.equal(result.contentType, "application/pdf");
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
