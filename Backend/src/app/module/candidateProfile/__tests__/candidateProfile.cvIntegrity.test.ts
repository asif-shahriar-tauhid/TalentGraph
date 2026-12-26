import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { cloudinary } from "../../../lib/cloudinary";
import { prisma } from "../../../lib/prisma";
import { CandidateProfileService } from "../candidateProfile.service";

const MINIMAL_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n",
  "utf8",
);

const makePdfFile = (name = "resume-v2.pdf"): Express.Multer.File =>
  ({
    originalname: name,
    mimetype: "application/pdf",
    size: MINIMAL_PDF.length,
    buffer: MINIMAL_PDF,
  }) as Express.Multer.File;

describe("Finding 6: CV reference integrity on CandidateProfileService.uploadCV", () => {
  const origUserFind = prisma.user.findUnique;
  const origProfileFind = prisma.candidateProfile.findUnique;
  const origProfileUpdate = prisma.candidateProfile.update;
  const origBgCreate = prisma.backgroundJob.create;
  const origBgFindFirst = prisma.backgroundJob.findFirst;
  const origAppCount = prisma.application.count;
  const origTransaction = prisma.$transaction;
  const origUploadStream = cloudinary.uploader.upload_stream;
  const origDestroy = cloudinary.uploader.destroy;

  afterEach(() => {
    (prisma.user as any).findUnique = origUserFind;
    (prisma.candidateProfile as any).findUnique = origProfileFind;
    (prisma.candidateProfile as any).update = origProfileUpdate;
    (prisma.backgroundJob as any).create = origBgCreate;
    (prisma.backgroundJob as any).findFirst = origBgFindFirst;
    (prisma.application as any).count = origAppCount;
    (prisma as any).$transaction = origTransaction;
    (cloudinary.uploader as any).upload_stream = origUploadStream;
    (cloudinary.uploader as any).destroy = origDestroy;
  });

  it("NEVER deletes a previous CV from Cloudinary when any Application references it", async () => {
    const deletedPublicIds: string[] = [];

    (cloudinary.uploader as any).upload_stream = (
      _opts: unknown,
      cb: (err: unknown, result?: unknown) => void,
    ) => ({
      end: () => {
        cb(null, {
          secure_url: "https://res.cloudinary.com/demo/raw/upload/v2/candidate_cvs/cv_v2.pdf",
          public_id: "candidate_cvs/cv_v2.pdf",
        });
      },
    });
    (cloudinary.uploader as any).destroy = async (publicId: string) => {
      deletedPublicIds.push(publicId);
      return { result: "ok" };
    };

    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Candidate One",
      isDeleted: false,
      candidateProfile: {
        id: "cp1",
        userId: "u1",
        name: "Candidate One",
        cvUrl: "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/cv_v1.pdf",
        cvPublicId: "candidate_cvs/cv_v1.pdf",
      },
    });

    const mockTx = {
      $queryRaw: async () => [
        {
          id: "cp1",
          cvUrl: "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/cv_v1.pdf",
          cvPublicId: "candidate_cvs/cv_v1.pdf",
        },
      ],
      candidateProfile: {
        update: async ({ data }: any) => ({ id: "cp1", ...data }),
      },
      application: {
        count: async () => 1, // Referenced by an existing application!
      },
      backgroundJob: {
        create: async ({ data }: any) => ({ id: "bg-1", status: data.status }),
      },
    };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) => fn(mockTx);
    (prisma.candidateProfile as any).update = mockTx.candidateProfile.update;
    (prisma.application as any).count = mockTx.application.count;
    (prisma.backgroundJob as any).create = mockTx.backgroundJob.create;

    const result = await CandidateProfileService.uploadCV("u1", makePdfFile());
    assert.equal(
      result.cvUrl,
      "https://res.cloudinary.com/demo/raw/upload/v2/candidate_cvs/cv_v2.pdf",
    );
    assert.deepEqual(
      deletedPublicIds,
      [],
      "Expected referenced CV asset NOT to be deleted from Cloudinary",
    );
  });

  it("deletes an unreferenced previous CV AFTER the locked transaction commits (never during tx)", async () => {
    const events: string[] = [];

    (cloudinary.uploader as any).upload_stream = (
      _opts: unknown,
      cb: (err: unknown, result?: unknown) => void,
    ) => ({
      end: () => {
        events.push("upload");
        cb(null, {
          secure_url: "https://res.cloudinary.com/demo/raw/upload/v2/candidate_cvs/cv_v2.pdf",
          public_id: "candidate_cvs/cv_v2.pdf",
        });
      },
    });
    (cloudinary.uploader as any).destroy = async (publicId: string) => {
      events.push(`delete:${publicId}`);
      return { result: "ok" };
    };

    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Candidate One",
      isDeleted: false,
      candidateProfile: {
        id: "cp1",
        userId: "u1",
        name: "Candidate One",
        cvUrl: "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/cv_v1.pdf",
        cvPublicId: "candidate_cvs/cv_v1.pdf",
      },
    });

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) => {
      events.push("tx:start");
      const res = await fn({
        $queryRaw: async () => {
          events.push("tx:lock");
          return [
            {
              id: "cp1",
              cvUrl: "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/cv_v1.pdf",
              cvPublicId: "candidate_cvs/cv_v1.pdf",
            },
          ];
        },
        candidateProfile: {
          update: async ({ data }: any) => {
            events.push("tx:update");
            return { id: "cp1", ...data };
          },
        },
        application: {
          count: async () => {
            events.push("tx:count");
            return 0;
          },
        },
        backgroundJob: {
          create: async ({ data }: any) => {
            events.push("tx:bg");
            return { id: "bg-2", status: data.status };
          },
        },
      });
      events.push("tx:commit");
      return res;
    };

    await CandidateProfileService.uploadCV("u1", makePdfFile());

    assert.deepEqual(events, [
      "upload",
      "tx:start",
      "tx:lock",
      "tx:update",
      "tx:count",
      "tx:bg",
      "tx:commit",
      "delete:candidate_cvs/cv_v1.pdf",
    ]);
  });

  it("cleans up newly uploaded CV outside transaction when DB transaction fails", async () => {
    const deleted: string[] = [];
    const fakeStorage = {
      uploadRaw: async () => ({
        secure_url: "https://res.cloudinary.com/demo/raw/upload/v2/candidate_cvs/orphan.pdf",
        public_id: "candidate_cvs/orphan.pdf",
      }),
      deleteRaw: async (publicId: string) => {
        deleted.push(publicId);
      },
    };

    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Candidate One",
      isDeleted: false,
      candidateProfile: { id: "cp1", userId: "u1", name: "Candidate One", cvUrl: "", cvPublicId: "" },
    });
    (prisma as any).$transaction = async () => {
      throw new Error("DB transient error");
    };

    await assert.rejects(
      CandidateProfileService.uploadCV("u1", makePdfFile(), { storage: fakeStorage }),
      /DB transient error/,
    );
    assert.deepEqual(deleted, ["candidate_cvs/orphan.pdf"]);
  });

  it("cleanupUnreferencedCvAsset is idempotent and skips deletion when still referenced on profile or application", async () => {
    const deleted: string[] = [];
    const fakeStorage = {
      uploadRaw: async () => ({ secure_url: "", public_id: "" }),
      deleteRaw: async (publicId: string) => {
        deleted.push(publicId);
      },
    };

    // Case 1: still active on CandidateProfile -> do NOT delete
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          { id: "cp1", cvUrl: "https://cdn/cv1.pdf", cvPublicId: "candidate_cvs/cv1.pdf" },
        ],
        application: { count: async () => 0 },
      });
    assert.equal(
      await CandidateProfileService.cleanupUnreferencedCvAsset(
        "cp1",
        "https://cdn/cv1.pdf",
        "candidate_cvs/cv1.pdf",
        fakeStorage,
      ),
      false,
    );
    assert.deepEqual(deleted, []);

    // Case 2: replaced on profile, still referenced by an Application -> do NOT delete
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          { id: "cp1", cvUrl: "https://cdn/cv2.pdf", cvPublicId: "candidate_cvs/cv2.pdf" },
        ],
        application: { count: async () => 1 },
      });
    assert.equal(
      await CandidateProfileService.cleanupUnreferencedCvAsset(
        "cp1",
        "https://cdn/cv1.pdf",
        "candidate_cvs/cv1.pdf",
        fakeStorage,
      ),
      false,
    );
    assert.deepEqual(deleted, []);

    // Case 3: replaced on profile AND 0 Application references -> delete
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          { id: "cp1", cvUrl: "https://cdn/cv2.pdf", cvPublicId: "candidate_cvs/cv2.pdf" },
        ],
        application: { count: async () => 0 },
      });
    assert.equal(
      await CandidateProfileService.cleanupUnreferencedCvAsset(
        "cp1",
        "https://cdn/cv1.pdf",
        "candidate_cvs/cv1.pdf",
        fakeStorage,
      ),
      true,
    );
    assert.deepEqual(deleted, ["candidate_cvs/cv1.pdf"]);
  });

  it("uploadCV passes a sanitized unique .pdf public_id to storage.uploadRaw", async () => {
    let capturedFolder = "";
    let capturedOptions: Record<string, unknown> = {};
    const fakeStorage = {
      uploadRaw: async (_buf: Buffer, folder: string, options: Record<string, unknown> = {}) => {
        capturedFolder = folder;
        capturedOptions = options;
        return {
          secure_url: `https://res.cloudinary.com/demo/raw/upload/v1/${folder}/${String(options.public_id)}`,
          public_id: `${folder}/${String(options.public_id)}`,
        };
      },
      deleteRaw: async () => {},
    };

    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Candidate One",
      isDeleted: false,
      candidateProfile: { id: "cp1", userId: "u1", name: "Candidate One", cvUrl: "", cvPublicId: "" },
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [{ id: "cp1", cvUrl: "", cvPublicId: "" }],
        candidateProfile: { update: async ({ data }: any) => ({ id: "cp1", ...data }) },
        application: { count: async () => 0 },
        backgroundJob: { create: async ({ data }: any) => ({ id: "bg-3", status: data.status }) },
      });

    await CandidateProfileService.uploadCV("u1", makePdfFile("My Resume (2026).pdf"), {
      storage: fakeStorage,
    });

    assert.equal(capturedFolder, "candidate_cvs");
    assert.equal(capturedOptions.resource_type, "raw");
    assert.match(String(capturedOptions.public_id ?? ""), /^My_Resume_2026_[a-f0-9]{8}\.pdf$/);
  });

  it("getCVStatus returns NOT_UPLOADED with active cvUrl when latest parse job belongs to an older CV", async () => {
    const newCvUrl = "https://res.cloudinary.com/demo/raw/upload/v2/candidate_cvs/Builder_CV_abcd1234.pdf";
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp1",
      cvUrl: newCvUrl,
    });
    (prisma.backgroundJob as any).findFirst = async () => ({
      id: "old-job",
      status: "FAILED",
      errorSummary: "Old parse failed",
      payload: {
        cvUrl: "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/old_hash",
      },
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
      updatedAt: new Date("2026-12-01T00:01:00.000Z"),
    });

    const status = await CandidateProfileService.getCVStatus("u1");
    assert.equal(status.status, "NOT_UPLOADED");
    assert.equal(status.jobId, null);
    assert.equal(status.cvUrl, newCvUrl);
    assert.equal(status.errorSummary, null);
  });
});
