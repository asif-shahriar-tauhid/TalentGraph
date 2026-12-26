import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { inflateRawSync } from "node:zlib";
import type { Request, Response } from "express";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { ApplicationController } from "../application.controller";
import { ApplicationService } from "../application.service";

const JOB_ID = "11111111-1111-4111-8111-111111111111";

const origRecruiterFindUnique = prisma.recruiterProfile.findUnique;
const origJobFindUnique = prisma.job.findUnique;
const origApplicationFindMany = prisma.application.findMany;
const origDownloadService = ApplicationService.downloadJobApplicantCvsZip;

const parseZipEntries = (zipBuf: Buffer): Map<string, Buffer> => {
  const map = new Map<string, Buffer>();
  let offset = 0;

  while (offset + 4 <= zipBuf.length) {
    if (zipBuf.readUInt32LE(offset) !== 0x04034b50) break;
    const method = zipBuf.readUInt16LE(offset + 8);
    const compressedSize = zipBuf.readUInt32LE(offset + 18);
    const nameLen = zipBuf.readUInt16LE(offset + 26);
    const extraLen = zipBuf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const name = zipBuf.subarray(nameStart, nameStart + nameLen).toString("utf8");
    const compressed = zipBuf.subarray(dataStart, dataStart + compressedSize);
    map.set(name, method === 8 ? inflateRawSync(compressed) : compressed);
    offset = dataStart + compressedSize;
  }

  return map;
};

afterEach(() => {
  (prisma.recruiterProfile as any).findUnique = origRecruiterFindUnique;
  (prisma.job as any).findUnique = origJobFindUnique;
  (prisma.application as any).findMany = origApplicationFindMany;
  (ApplicationService as any).downloadJobApplicantCvsZip = origDownloadService;
});

describe("ApplicationService.downloadJobApplicantCvsZip", () => {
  it("rejects invalid jobId UUID (400) and invalid status filter (400)", async () => {
    await assert.rejects(
      ApplicationService.downloadJobApplicantCvsZip("rec-user-1", "not-a-uuid"),
      (err: unknown) => err instanceof AppError && err.statusCode === 400,
    );

    await assert.rejects(
      ApplicationService.downloadJobApplicantCvsZip("rec-user-1", JOB_ID, {
        status: "INVALID_STATUS",
      }),
      (err: unknown) => err instanceof AppError && err.statusCode === 400,
    );
  });

  it("enforces recruiter ownership (403 for non-owner or missing company, 404 for missing job)", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => null;
    await assert.rejects(
      ApplicationService.downloadJobApplicantCvsZip("rec-user-1", JOB_ID),
      (err: unknown) => err instanceof AppError && err.statusCode === 403,
    );

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "company-a",
    });
    (prisma.job as any).findUnique = async () => null;
    await assert.rejects(
      ApplicationService.downloadJobApplicantCvsZip("rec-user-1", JOB_ID),
      (err: unknown) => err instanceof AppError && err.statusCode === 404,
    );

    (prisma.job as any).findUnique = async () => ({
      id: JOB_ID,
      title: "Backend Engineer",
      companyId: "company-b",
    });
    await assert.rejects(
      ApplicationService.downloadJobApplicantCvsZip("rec-user-1", JOB_ID),
      (err: unknown) => err instanceof AppError && err.statusCode === 403,
    );
  });

  it("returns 404 when no downloadable CVs exist for the job", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "company-a",
    });
    (prisma.job as any).findUnique = async () => ({
      id: JOB_ID,
      title: "Backend Engineer",
      companyId: "company-a",
    });
    (prisma.application as any).findMany = async () => [
      {
        id: "app-1",
        status: "APPLIED",
        cvSnapshotUrl: "",
        candidate: { id: "c-1", name: "No CV User", cvUrl: "" },
      },
    ];

    await assert.rejects(
      ApplicationService.downloadJobApplicantCvsZip("rec-user-1", JOB_ID),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 404 &&
        err.message === "No applicant CVs are available to download for this job.",
    );
  });

  it("generates multi-CV ZIP with .pdf and .docx extensions and uses candidate.cvUrl fallback", async () => {
    const pdfBytes = Buffer.from("%PDF-1.7\nAda Lovelace CV", "utf8");
    const docxBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0xaa, 0xbb]);
    const requestedUrls: string[] = [];

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "company-a",
    });
    (prisma.job as any).findUnique = async () => ({
      id: JOB_ID,
      title: "Senior TypeScript Engineer!",
      companyId: "company-a",
    });
    (prisma.application as any).findMany = async () => [
      {
        id: "app-1",
        status: "SHORTLISTED",
        cvSnapshotUrl: "https://cdn.example.com/ada-snapshot",
        candidate: {
          id: "c-1",
          name: "Ada Lovelace",
          cvUrl: "https://cdn.example.com/ada-profile.pdf",
        },
      },
      {
        id: "app-2",
        status: "UNDER_REVIEW",
        cvSnapshotUrl: "",
        candidate: {
          id: "c-2",
          name: "Grace Hopper",
          cvUrl: "https://cdn.example.com/grace-profile",
        },
      },
    ];

    const result = await ApplicationService.downloadJobApplicantCvsZip(
      "rec-user-1",
      JOB_ID,
      undefined,
      {
        downloadFile: async (url) => {
          requestedUrls.push(url);
          if (url === "https://cdn.example.com/ada-snapshot") {
            return {
              buffer: pdfBytes,
              contentType: "application/pdf",
              filename: "ada.pdf",
              extension: ".pdf",
              size: pdfBytes.length,
              status: 200,
            };
          }
          return {
            buffer: docxBytes,
            contentType: "application/octet-stream",
            filename: "grace",
            extension: "",
            size: docxBytes.length,
            status: 200,
          };
        },
      },
    );

    assert.deepEqual(requestedUrls, [
      "https://cdn.example.com/ada-snapshot",
      "https://cdn.example.com/grace-profile",
    ]);
    assert.equal(result.filename, "senior-typescript-engineer-applicant-cvs.zip");
    assert.equal(result.includedCount, 2);
    assert.equal(result.skippedCount, 0);
    assert.equal(result.totalApplicants, 2);

    const entries = parseZipEntries(result.buffer);
    assert.deepEqual(Array.from(entries.keys()), [
      "01_Ada_Lovelace.pdf",
      "02_Grace_Hopper.docx",
    ]);
    assert.deepEqual(entries.get("01_Ada_Lovelace.pdf"), pdfBytes);
    assert.deepEqual(entries.get("02_Grace_Hopper.docx"), docxBytes);
    assert.equal(entries.has("_download_summary.txt"), false);
  });

  it("gracefully skips missing/failed CVs and includes _download_summary.txt", async () => {
    const pdfBytes = Buffer.from("%PDF-1.7\nValid Candidate", "utf8");

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "company-a",
    });
    (prisma.job as any).findUnique = async () => ({
      id: JOB_ID,
      title: "Platform Engineer",
      companyId: "company-a",
    });
    (prisma.application as any).findMany = async () => [
      {
        id: "app-1",
        status: "SHORTLISTED",
        cvSnapshotUrl: "https://cdn.example.com/ok.pdf",
        candidate: { id: "c-1", name: "Valid Candidate", cvUrl: "" },
      },
      {
        id: "app-2",
        status: "SHORTLISTED",
        cvSnapshotUrl: "",
        candidate: { id: "c-2", name: "Missing CV Candidate", cvUrl: "" },
      },
      {
        id: "app-3",
        status: "SHORTLISTED",
        cvSnapshotUrl: "https://cdn.example.com/broken.pdf",
        candidate: { id: "c-3", name: "Broken Link Candidate", cvUrl: "" },
      },
    ];

    const result = await ApplicationService.downloadJobApplicantCvsZip(
      "rec-user-1",
      JOB_ID,
      { status: "SHORTLISTED" },
      {
        downloadFile: async (url) => {
          if (url.includes("broken")) {
            throw new Error("Upstream 500");
          }
          return {
            buffer: pdfBytes,
            contentType: "application/pdf",
            filename: "ok.pdf",
            extension: ".pdf",
            size: pdfBytes.length,
            status: 200,
          };
        },
      },
    );

    assert.equal(
      result.filename,
      "platform-engineer-shortlisted-applicant-cvs.zip",
    );
    assert.equal(result.includedCount, 1);
    assert.equal(result.skippedCount, 2);

    const entries = parseZipEntries(result.buffer);
    assert.deepEqual(Array.from(entries.keys()), [
      "01_Valid_Candidate.pdf",
      "_download_summary.txt",
    ]);
    assert.deepEqual(entries.get("01_Valid_Candidate.pdf"), pdfBytes);

    const summary = entries.get("_download_summary.txt")?.toString("utf8") ?? "";
    assert.ok(summary.includes("Included CVs: 1"));
    assert.ok(summary.includes("Skipped Applicants: 2"));
    assert.ok(summary.includes("Missing CV Candidate"));
    assert.ok(summary.includes("No CV on file"));
    assert.ok(summary.includes("Broken Link Candidate"));
    assert.ok(summary.includes("Failed to download CV"));
  });
});

describe("ApplicationController.downloadJobApplicantCvsZip", () => {
  it("sets ZIP response headers, count headers, and sends archive buffer", async () => {
    const fakeZip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);
    let capturedCall: { userId: string; jobId: string; status?: string } | undefined;

    (ApplicationService as any).downloadJobApplicantCvsZip = async (
      userId: string,
      jobId: string,
      filters?: { status?: string },
    ) => {
      capturedCall = { userId, jobId, status: filters?.status };
      return {
        buffer: fakeZip,
        filename: "backend-dev-applicant-cvs.zip",
        includedCount: 4,
        skippedCount: 1,
        totalApplicants: 5,
      };
    };

    const headers = new Map<string, string>();
    let statusCode = 0;
    let sentBody: unknown;

    const req = {
      user: { userId: "rec-user-1", email: "r@test.com", name: "R", role: "RECRUITER" },
      params: { jobId: JOB_ID },
      query: { status: "SHORTLISTED" },
    } as unknown as Request;

    const res = {
      setHeader(name: string, value: string) {
        headers.set(name, value);
      },
      status(code: number) {
        statusCode = code;
        return res;
      },
      send(body: unknown) {
        sentBody = body;
        return res;
      },
    } as unknown as Response;

    await new Promise<void>((resolve, reject) => {
      const origSend = res.send;
      (res as any).send = (body: unknown) => {
        origSend(body);
        resolve();
        return res;
      };
      ApplicationController.downloadJobApplicantCvsZip(req, res, (err: unknown) => {
        if (err) reject(err);
      });
    });

    assert.deepEqual(capturedCall, {
      userId: "rec-user-1",
      jobId: JOB_ID,
      status: "SHORTLISTED",
    });
    assert.equal(statusCode, 200);
    assert.equal(headers.get("Content-Type"), "application/zip");
    assert.equal(
      headers.get("Content-Disposition"),
      'attachment; filename="backend-dev-applicant-cvs.zip"',
    );
    assert.equal(headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(headers.get("Cache-Control"), "private, no-store");
    assert.equal(headers.get("X-CV-Included-Count"), "4");
    assert.equal(headers.get("X-CV-Skipped-Count"), "1");
    assert.equal(headers.get("Content-Length"), String(fakeZip.length));
    assert.deepEqual(sentBody, fakeZip);
  });
});
