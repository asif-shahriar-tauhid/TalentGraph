import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { cloudinary } from "../../../lib/cloudinary";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { ApplicationService } from "../application.service";

const MINIMAL_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n",
  "utf8",
);

describe("Finding 6: applyToJob CV lock & concurrent double-apply resilience", () => {
  const origUserFind = prisma.user.findUnique;
  const origProfileFind = prisma.candidateProfile.findUnique;
  const origJobFindFirst = prisma.job.findFirst;
  const origAppFindUnique = prisma.application.findUnique;
  const origAppCreate = prisma.application.create;
  const origNotifCreateMany = prisma.notification.createMany;
  const origTransaction = prisma.$transaction;
  const origUploadStream = cloudinary.uploader.upload_stream;
  const origDestroy = cloudinary.uploader.destroy;

  afterEach(() => {
    (prisma.user as any).findUnique = origUserFind;
    (prisma.candidateProfile as any).findUnique = origProfileFind;
    (prisma.job as any).findFirst = origJobFindFirst;
    (prisma.application as any).findUnique = origAppFindUnique;
    (prisma.application as any).create = origAppCreate;
    (prisma.notification as any).createMany = origNotifCreateMany;
    (prisma as any).$transaction = origTransaction;
    (cloudinary.uploader as any).upload_stream = origUploadStream;
    (cloudinary.uploader as any).destroy = origDestroy;
  });

  const setupBaseMocks = (profileCvUrl: string) => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Candidate One",
      isDeleted: false,
    });
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp1",
      name: "Candidate One",
      cvUrl: profileCvUrl,
      skills: [],
    });
    (prisma.job as any).findFirst = async () => ({
      id: "job-1",
      title: "Backend Eng",
      status: "ACTIVE",
      closesAt: null,
      assessmentId: null,
      company: { id: "c1", name: "Acme", logoUrl: "", verificationStatus: "VERIFIED" },
      recruiter: { userId: "rec-1" },
      requirements: [],
    });
    (prisma.application as any).findUnique = async () => null;
    (prisma.notification as any).createMany = async () => ({ count: 2 });
  };

  it("maps concurrent Prisma P2002 double-apply to 409 Conflict and cleans up orphaned uploaded CV", async () => {
    setupBaseMocks("");
    const deletedPublicIds: string[] = [];

    (cloudinary.uploader as any).upload_stream = (
      _opts: unknown,
      cb: (err: unknown, result?: unknown) => void,
    ) => ({
      end: () =>
        cb(null, {
          secure_url: "https://res.cloudinary.com/demo/raw/upload/v1/application_cvs/dup.pdf",
          public_id: "application_cvs/dup.pdf",
        }),
    });
    (cloudinary.uploader as any).destroy = async (publicId: string) => {
      deletedPublicIds.push(publicId);
      return { result: "ok" };
    };

    const p2002 = Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    (prisma as any).$transaction = async () => {
      throw p2002;
    };
    (prisma.application as any).create = async () => {
      throw p2002;
    };

    const file = {
      originalname: "resume.pdf",
      mimetype: "application/pdf",
      size: MINIMAL_PDF.length,
      buffer: MINIMAL_PDF,
    } as Express.Multer.File;

    await assert.rejects(
      ApplicationService.applyToJob("u1", { jobId: "job-1" }, file),
      (e: unknown) => e instanceof AppError && e.statusCode === 409,
    );

    assert.deepEqual(deletedPublicIds, ["application_cvs/dup.pdf"]);
  });

  it("reads cvUrl from the FOR UPDATE locked CandidateProfile row instead of stale pre-tx read", async () => {
    // Pre-tx read sees stale cv_v1, while concurrent uploadCV already committed cv_v2 before apply acquires row lock.
    setupBaseMocks("https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/cv_v1.pdf");

    let createdCvUrl = "";
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async (strings: TemplateStringsArray) => {
          const sql = strings.join(" ");
          if (sql.includes("CandidateProfile")) {
            return [
              {
                id: "cp1",
                name: "Candidate One",
                cvUrl: "https://res.cloudinary.com/demo/raw/upload/v2/candidate_cvs/cv_v2.pdf",
              },
            ];
          }
          return [
            {
              id: "job-1",
              status: "ACTIVE",
              closesAt: null,
              assessmentId: null,
            },
          ];
        },
        application: {
          findUnique: async () => null,
          create: async ({ data }: any) => {
            createdCvUrl = data.cvSnapshotUrl;
            return { id: "app-1", ...data };
          },
        },
      });
    (prisma.application as any).create = async ({ data }: any) => {
      createdCvUrl = data.cvSnapshotUrl;
      return { id: "app-1", ...data };
    };

    const app = await ApplicationService.applyToJob("u1", { jobId: "job-1" });
    assert.equal(app.id, "app-1");
    assert.equal(
      createdCvUrl,
      "https://res.cloudinary.com/demo/raw/upload/v2/candidate_cvs/cv_v2.pdf",
      "Expected applyToJob to snapshot the authoritative locked cvUrl, not the stale pre-lock cvUrl",
    );
  });
});
