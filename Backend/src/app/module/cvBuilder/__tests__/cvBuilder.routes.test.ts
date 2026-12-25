import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";
import config from "../../../config";
import { hasValidSignature } from "../../../lib/fileSignature";
import { prisma as globalPrisma } from "../../../lib/prisma";
import { SessionService } from "../../../lib/session";
import { globalErrorHandler } from "../../../middleware/globalErrorHandler";
import { validateRequest } from "../../../middleware/validateRequest";
import { AppError } from "../../../utils/AppError";
import { jwtUtils } from "../../../utils/jwt";
import { createCvBuilderController } from "../cvBuilder.controller";
import type { CvDraft } from "../cvBuilder.interface";
import { CvBuilderRoutes } from "../cvBuilder.route";
import {
  type CvBuilderPrismaClient,
  type ICvStorage,
  createCvBuilderService,
} from "../cvBuilder.service";
import {
  exportCvRequestSchema,
  generateCvRequestSchema,
  saveCvToProfileRequestSchema,
} from "../cvBuilder.validation";

const PDF_MIME = "application/pdf";
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const sampleDraft = (overrides: Partial<CvDraft> = {}): CvDraft => ({
  header: {
    fullName: "Asif Shahriar",
    headline: "Full-Stack Engineer",
    email: "asif@example.com",
    phone: "+880 1700-000000",
    location: "Dhaka, Bangladesh",
    links: [{ label: "GitHub", url: "https://github.com/asifshahriar" }],
  },
  summary: "Engineer focused on reliable backend APIs and TypeScript web applications.",
  skillGroups: [{ category: "Languages", skills: ["TypeScript", "SQL"] }],
  experience: [
    {
      company: "Acme Systems",
      role: "Software Engineer",
      startDate: "2024-01",
      current: true,
      bullets: ["Designed transactional webhook ingestion with row-level locking."],
    },
  ],
  projects: [
    {
      name: "talentgraph-api",
      repoUrl: "https://github.com/asifshahriar/talentgraph-api",
      liveDemoUrl: "https://talentgraph.example.com",
      techStack: ["TypeScript", "PostgreSQL"],
      highlights: ["Built modular REST APIs with Zod validation."],
    },
  ],
  education: [
    {
      institution: "BUET",
      degree: "B.Sc.",
      fieldOfStudy: "CSE",
      result: "CGPA 3.88 / 4.00",
    },
  ],
  achievements: [],
  extraLinks: [],
  ...overrides,
});

interface MockRes {
  res: Response;
  statusCode: number;
  headers: Map<string, string>;
  body: unknown;
}

const createMockRes = (): MockRes => {
  const state: MockRes = {
    res: {} as Response,
    statusCode: 0,
    headers: new Map<string, string>(),
    body: undefined,
  };

  state.res = {
    setHeader(name: string, value: string | number | readonly string[]) {
      state.headers.set(name.toLowerCase(), String(value));
      return state.res;
    },
    status(code: number) {
      state.statusCode = code;
      return state.res;
    },
    json(payload: unknown) {
      state.body = payload;
      return state.res;
    },
    send(payload: unknown) {
      state.body = payload;
      return state.res;
    },
  } as unknown as Response;

  return state;
};

const runMiddleware = (
  mw: (req: Request, res: Response, next: NextFunction) => unknown,
  req: Request,
): Promise<{ nextError: unknown; resState: MockRes }> =>
  new Promise((resolve) => {
    const resState = createMockRes();
    const next: NextFunction = (err?: unknown) => {
      resolve({ nextError: err, resState });
    };
    Promise.resolve(mw(req, resState.res, next)).catch((err) => {
      resolve({ nextError: err, resState });
    });
  });

const invokeHandler = async (
  handler: (req: Request, res: Response, next: NextFunction) => unknown,
  req: Request,
): Promise<{ nextError: unknown; resState: MockRes }> => {
  const resState = createMockRes();
  let nextError: unknown;
  await handler(req, resState.res, (err?: unknown) => {
    nextError = err;
  });
  return { nextError, resState };
};

interface RouteLayer {
  route?: {
    path: string;
    methods: Record<string, boolean>;
    stack: Array<{ handle: (req: Request, res: Response, next: NextFunction) => unknown }>;
  };
}

const findRouteLayer = (method: string, path: string) => {
  const stack = (CvBuilderRoutes as unknown as { stack: RouteLayer[] }).stack;
  const match = stack.find(
    (layer) => layer.route?.path === path && layer.route.methods[method],
  );
  assert.ok(match?.route, `Expected route ${method.toUpperCase()} ${path} to be registered`);
  return match.route;
};

describe("cvBuilder service export & saveGeneratedCvToProfile", () => {
  it("exportCvBuffer returns valid PDF and DOCX buffers with safe filenames and zero DB/quota calls", async () => {
    let dbCalls = 0;
    const throwingPrisma = new Proxy(
      {},
      {
        get() {
          dbCalls += 1;
          throw new Error("exportCvBuffer must not touch Prisma");
        },
      },
    ) as unknown as CvBuilderPrismaClient;

    const service = createCvBuilderService({ prisma: throwingPrisma });

    const pdfRes = await service.exportCvBuffer(
      { draft: sampleDraft() },
      "pdf",
    );
    assert.equal(pdfRes.contentType, PDF_MIME);
    assert.equal(pdfRes.fileName, "Asif_Shahriar_CV.pdf");
    assert.equal(hasValidSignature(pdfRes.buffer, PDF_MIME), true);

    const docxRes = await service.exportCvBuffer(
      { draft: sampleDraft(), fileName: "../../Custom Resume.pdf" },
      "docx",
    );
    assert.equal(docxRes.contentType, DOCX_MIME);
    assert.equal(docxRes.fileName, "Custom_Resume.docx");
    assert.equal(hasValidSignature(docxRes.buffer, DOCX_MIME), true);

    assert.equal(dbCalls, 0);
  });

  it("uploads PDF (default) and DOCX, locks row FOR UPDATE, creates zero backgroundJobs, and deletes unreferenced previous CV AFTER commit", async () => {
    const events: string[] = [];
    const uploadedMeta: Array<{ folder: string; options?: Record<string, unknown>; size: number }> = [];
    let currentCvUrl = "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/old.pdf";
    let currentCvPublicId = "candidate_cvs/old.pdf";
    let uploadCounter = 0;
    let bgJobCreates = 0;

    const storage: ICvStorage = {
      async uploadRaw(buffer, folder, options) {
        uploadCounter += 1;
        events.push(`upload:${uploadCounter}`);
        uploadedMeta.push({ folder, options, size: buffer.length });
        const ext = uploadCounter === 1 ? "pdf" : "docx";
        return {
          secure_url: `https://res.cloudinary.com/demo/raw/upload/v${uploadCounter + 1}/candidate_cvs/new_${uploadCounter}.${ext}`,
          public_id: `candidate_cvs/new_${uploadCounter}.${ext}`,
        };
      },
      async deleteRaw(publicId) {
        events.push(`delete:${publicId}`);
      },
    };

    const prismaClient: CvBuilderPrismaClient = {
      user: {
        findUnique: async () => ({
          id: "u1",
          name: "Asif Shahriar",
          email: "asif@example.com",
          isDeleted: false,
          candidateProfile: {
            id: "cp1",
            userId: "u1",
            name: "Asif Shahriar",
            headline: "",
            education: [],
            links: {},
            subscriptionTier: "FREE",
            githubRepos: [],
            skills: [],
          },
        }),
      },
      candidateProfile: {
        create: async () => {
          throw new Error("Unexpected profile create");
        },
        findUnique: async () => null,
      },
      backgroundJob: {
        count: async () => 0,
        findFirst: async () => null,
        create: async () => {
          bgJobCreates += 1;
          return { id: "unexpected" };
        },
      },
      $transaction: async (fn) => {
        events.push("tx:start");
        const result = await fn({
          $queryRaw: async () => {
            events.push("tx:lock");
            return [
              {
                id: "cp1",
                cvUrl: currentCvUrl,
                cvPublicId: currentCvPublicId,
              },
            ] as never;
          },
          candidateProfile: {
            update: async ({ data }) => {
              events.push("tx:update");
              currentCvUrl = data.cvUrl;
              currentCvPublicId = data.cvPublicId;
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
            count: async () => 0,
            create: async () => {
              bgJobCreates += 1;
              return { id: "unexpected" };
            },
          },
        });
        events.push("tx:end");
        return result;
      },
    };

    const service = createCvBuilderService({ prisma: prismaClient, storage });

    // Default format -> PDF
    const savedPdf = await service.saveGeneratedCvToProfile("u1", {
      draft: sampleDraft(),
    });
    assert.equal(savedPdf.format, "pdf");
    assert.equal(savedPdf.fileName, "Asif_Shahriar_CV.pdf");
    assert.equal(
      savedPdf.cvUrl,
      "https://res.cloudinary.com/demo/raw/upload/v2/candidate_cvs/new_1.pdf",
    );
    assert.deepEqual(events, [
      "upload:1",
      "tx:start",
      "tx:lock",
      "tx:update",
      "tx:count",
      "tx:end",
      "delete:candidate_cvs/old.pdf",
    ]);

    // Explicit DOCX format
    events.length = 0;
    const savedDocx = await service.saveGeneratedCvToProfile("u1", {
      draft: sampleDraft(),
      format: "docx",
      fileName: "Asif_Backend",
    });
    assert.equal(savedDocx.format, "docx");
    assert.equal(savedDocx.fileName, "Asif_Backend.docx");
    assert.equal(
      savedDocx.cvUrl,
      "https://res.cloudinary.com/demo/raw/upload/v3/candidate_cvs/new_2.docx",
    );
    assert.deepEqual(events, [
      "upload:2",
      "tx:start",
      "tx:lock",
      "tx:update",
      "tx:count",
      "tx:end",
      "delete:candidate_cvs/new_1.pdf",
    ]);

    assert.equal(uploadedMeta[0]?.folder, "candidate_cvs");
    assert.equal(uploadedMeta[0]?.options?.resource_type, "raw");
    assert.match(
      String(uploadedMeta[0]?.options?.public_id ?? ""),
      /^Asif_Shahriar_CV_[a-f0-9]{8}\.pdf$/,
    );
    assert.equal(uploadedMeta[1]?.folder, "candidate_cvs");
    assert.equal(uploadedMeta[1]?.options?.resource_type, "raw");
    assert.match(
      String(uploadedMeta[1]?.options?.public_id ?? ""),
      /^Asif_Backend_[a-f0-9]{8}\.docx$/,
    );
    assert.equal(bgJobCreates, 0, "Must not create CV_PARSING or CV_GENERATION job");
  });

  it("preserves previous CV in Cloudinary when referenced by an existing Application", async () => {
    const deletedPublicIds: string[] = [];

    const storage: ICvStorage = {
      async uploadRaw() {
        return {
          secure_url: "https://res.cloudinary.com/demo/raw/upload/v2/candidate_cvs/new.pdf",
          public_id: "candidate_cvs/new.pdf",
        };
      },
      async deleteRaw(publicId) {
        deletedPublicIds.push(publicId);
      },
    };

    const prismaClient: CvBuilderPrismaClient = {
      user: {
        findUnique: async () => ({
          id: "u1",
          name: "Asif Shahriar",
          email: "asif@example.com",
          isDeleted: false,
          candidateProfile: {
            id: "cp1",
            userId: "u1",
            name: "Asif Shahriar",
            headline: "",
            education: [],
            links: {},
            subscriptionTier: "FREE",
            githubRepos: [],
            skills: [],
          },
        }),
      },
      candidateProfile: {
        create: async () => {
          throw new Error("Unexpected profile create");
        },
        findUnique: async () => null,
      },
      backgroundJob: {
        count: async () => 0,
        findFirst: async () => null,
        create: async () => ({ id: "unexpected" }),
      },
      $transaction: async (fn) =>
        fn({
          $queryRaw: async () => [
            {
              id: "cp1",
              cvUrl: "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/old.pdf",
              cvPublicId: "candidate_cvs/old.pdf",
            },
          ] as never,
          candidateProfile: {
            update: async ({ data }) => ({ id: "cp1", ...data }),
          },
          application: {
            count: async () => 2,
          },
          backgroundJob: {
            count: async () => 0,
            create: async () => ({ id: "unexpected" }),
          },
        }),
    };

    const service = createCvBuilderService({ prisma: prismaClient, storage });
    const result = await service.saveGeneratedCvToProfile("u1", {
      draft: sampleDraft(),
    });

    assert.equal(
      result.cvUrl,
      "https://res.cloudinary.com/demo/raw/upload/v2/candidate_cvs/new.pdf",
    );
    assert.deepEqual(deletedPublicIds, []);
  });

  it("cleans up newly uploaded orphaned asset and rethrows when DB transaction fails", async () => {
    const deletedPublicIds: string[] = [];
    const storage: ICvStorage = {
      async uploadRaw() {
        return {
          secure_url: "https://res.cloudinary.com/demo/raw/upload/v2/candidate_cvs/orphan.pdf",
          public_id: "candidate_cvs/orphan.pdf",
        };
      },
      async deleteRaw(publicId) {
        deletedPublicIds.push(publicId);
      },
    };

    const prismaClient: CvBuilderPrismaClient = {
      user: {
        findUnique: async () => ({
          id: "u1",
          name: "Asif Shahriar",
          email: "asif@example.com",
          isDeleted: false,
          candidateProfile: {
            id: "cp1",
            userId: "u1",
            name: "Asif Shahriar",
            headline: "",
            education: [],
            links: {},
            subscriptionTier: "FREE",
            githubRepos: [],
            skills: [],
          },
        }),
      },
      candidateProfile: {
        create: async () => {
          throw new Error("Unexpected profile create");
        },
        findUnique: async () => null,
      },
      backgroundJob: {
        count: async () => 0,
        findFirst: async () => null,
        create: async () => ({ id: "unexpected" }),
      },
      $transaction: async () => {
        throw new Error("Simulated DB deadlock");
      },
    };

    const service = createCvBuilderService({ prisma: prismaClient, storage });
    await assert.rejects(
      () => service.saveGeneratedCvToProfile("u1", { draft: sampleDraft() }),
      /Simulated DB deadlock/,
    );
    assert.deepEqual(deletedPublicIds, ["candidate_cvs/orphan.pdf"]);
  });

  it("auto-creates missing profile (handling P2002 race) and rejects deleted users with 404", async () => {
    let createdCount = 0;
    let foundAfterRace = false;

    const storage: ICvStorage = {
      async uploadRaw() {
        return {
          secure_url: "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/first.pdf",
          public_id: "candidate_cvs/first.pdf",
        };
      },
      async deleteRaw() {},
    };

    const racePrisma: CvBuilderPrismaClient = {
      user: {
        findUnique: async () => ({
          id: "u-race",
          name: "Asif Shahriar",
          email: "asif@example.com",
          isDeleted: false,
          candidateProfile: null,
        }),
      },
      candidateProfile: {
        create: async () => {
          createdCount += 1;
          const err = Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
          throw err;
        },
        findUnique: async () => {
          foundAfterRace = true;
          return {
            id: "cp-race",
            userId: "u-race",
            name: "Asif Shahriar",
            headline: "",
            education: [],
            links: {},
            subscriptionTier: "FREE",
            githubRepos: [],
            skills: [],
          };
        },
      },
      backgroundJob: {
        count: async () => 0,
        findFirst: async () => null,
        create: async () => ({ id: "unexpected" }),
      },
      $transaction: async (fn) =>
        fn({
          $queryRaw: async () => [{ id: "cp-race", cvUrl: "", cvPublicId: "" }] as never,
          candidateProfile: {
            update: async ({ data }) => ({ id: "cp-race", ...data }),
          },
          application: {
            count: async () => 0,
          },
          backgroundJob: {
            count: async () => 0,
            create: async () => ({ id: "unexpected" }),
          },
        }),
    };

    const raceService = createCvBuilderService({ prisma: racePrisma, storage });
    const raceResult = await raceService.saveGeneratedCvToProfile("u-race", {
      draft: sampleDraft(),
    });
    assert.equal(createdCount, 1);
    assert.equal(foundAfterRace, true);
    assert.equal(raceResult.format, "pdf");

    const deletedPrisma: CvBuilderPrismaClient = {
      ...racePrisma,
      user: {
        findUnique: async () => ({
          id: "u-del",
          name: "Deleted",
          email: "del@example.com",
          isDeleted: true,
          candidateProfile: null,
        }),
      },
    };
    const deletedService = createCvBuilderService({ prisma: deletedPrisma, storage });
    await assert.rejects(
      () => deletedService.saveGeneratedCvToProfile("u-del", { draft: sampleDraft() }),
      (err: unknown) => err instanceof AppError && err.statusCode === 404,
    );
  });
});

describe("cvBuilder routes, auth, validation & controller", () => {
  const origIsRevoked = SessionService.isAccessTokenRevoked;
  const origUserFind = globalPrisma.user.findUnique;

  afterEach(() => {
    SessionService.isAccessTokenRevoked = origIsRevoked;
    (globalPrisma.user as unknown as { findUnique: typeof origUserFind }).findUnique = origUserFind;
  });

  it("registers all 5 endpoints with auth middleware and validation middleware on POST routes", () => {
    const bootstrap = findRouteLayer("get", "/bootstrap");
    const generate = findRouteLayer("post", "/generate");
    const exportPdf = findRouteLayer("post", "/export/pdf");
    const exportDocx = findRouteLayer("post", "/export/docx");
    const saveToProfile = findRouteLayer("post", "/save-to-profile");

    assert.equal(bootstrap.stack.length, 2); // auth + controller
    assert.equal(generate.stack.length, 3); // auth + validateRequest + controller
    assert.equal(exportPdf.stack.length, 3);
    assert.equal(exportDocx.stack.length, 3);
    assert.equal(saveToProfile.stack.length, 3);
  });

  it("rejects unauthenticated requests (401) and non-CANDIDATE roles (403) via route auth middleware", async () => {
    const route = findRouteLayer("post", "/export/pdf");
    const authMw = route.stack[0]!.handle;

    // 1. Unauthenticated -> 401
    const unauth = await runMiddleware(authMw, {
      headers: {},
      cookies: {},
    } as unknown as Request);
    assert.equal(unauth.nextError instanceof AppError, true);
    assert.equal((unauth.nextError as AppError).statusCode, httpStatus.UNAUTHORIZED);

    // 2. Authenticated RECRUITER -> 403
    SessionService.isAccessTokenRevoked = async () => false;
    (globalPrisma.user as unknown as { findUnique: () => Promise<unknown> }).findUnique =
      async () => ({
        id: "rec-1",
        email: "rec@example.com",
        name: "Recruiter One",
        role: "RECRUITER",
        status: "ACTIVE",
        isDeleted: false,
      });

    const recruiterToken = jwtUtils.createToken(
      { userId: "rec-1", role: "RECRUITER" },
      config.jwt_access_secret,
      "15m",
    );

    const forbidden = await runMiddleware(authMw, {
      headers: { authorization: `Bearer ${recruiterToken}` },
      cookies: {},
    } as unknown as Request);
    assert.equal(forbidden.nextError instanceof AppError, true);
    assert.equal((forbidden.nextError as AppError).statusCode, httpStatus.FORBIDDEN);
  });

  it("rejects malformed draft, unsafe javascript: URLs, and invalid format with 400", async () => {
    const assertValidation400 = async (
      schema: Parameters<typeof validateRequest>[0],
      body: unknown,
    ) => {
      const mw = validateRequest(schema);
      const req = { body } as Request;
      const { nextError } = await runMiddleware(mw, req);
      assert.ok(nextError, `Expected validation error for ${JSON.stringify(body)}`);

      const errRes = createMockRes();
      globalErrorHandler(
        nextError,
        { method: "POST", originalUrl: "/api/v1/candidate/cv-builder" } as Request,
        errRes.res,
        () => {},
      );
      assert.equal(errRes.statusCode, httpStatus.BAD_REQUEST);
    };

    // Malformed draft
    await assertValidation400(exportCvRequestSchema, {
      draft: { header: { fullName: "Missing email" } },
    });

    // Unsafe javascript: URL in draft links
    const badDraft = sampleDraft({
      header: {
        ...sampleDraft().header,
        links: [{ label: "XSS", url: "javascript:alert(1)" }],
      },
    });
    await assertValidation400(exportCvRequestSchema, { draft: badDraft });

    // Unsafe javascript: URL in generate selectedRepoUrls
    await assertValidation400(generateCvRequestSchema, {
      selectedRepoUrls: ["javascript:alert(1)"],
    });

    // Invalid format on save-to-profile
    await assertValidation400(saveCvToProfileRequestSchema, {
      draft: sampleDraft(),
      format: "txt",
    });

    // Default format is "pdf"
    const validSaveReq = { body: { draft: sampleDraft() } } as Request;
    const validSave = await runMiddleware(
      validateRequest(saveCvToProfileRequestSchema),
      validSaveReq,
    );
    assert.equal(validSave.nextError, undefined);
    assert.equal(validSaveReq.body.format, "pdf");
  });

  it("exportPdf and exportDocx controllers set required download/security headers and return binary buffers", async () => {
    const controller = createCvBuilderController();

    const pdfOut = await invokeHandler(controller.exportPdf, {
      body: { draft: sampleDraft() },
    } as Request);
    assert.equal(pdfOut.nextError, undefined);
    assert.equal(pdfOut.resState.statusCode, httpStatus.OK);
    assert.equal(pdfOut.resState.headers.get("content-type"), PDF_MIME);
    assert.equal(
      pdfOut.resState.headers.get("content-disposition"),
      'attachment; filename="Asif_Shahriar_CV.pdf"',
    );
    assert.equal(pdfOut.resState.headers.get("x-content-type-options"), "nosniff");
    assert.equal(pdfOut.resState.headers.get("cache-control"), "no-store");
    assert.equal(Buffer.isBuffer(pdfOut.resState.body), true);
    assert.equal(hasValidSignature(pdfOut.resState.body as Buffer, PDF_MIME), true);

    const docxOut = await invokeHandler(controller.exportDocx, {
      body: { draft: sampleDraft() },
    } as Request);
    assert.equal(docxOut.nextError, undefined);
    assert.equal(docxOut.resState.statusCode, httpStatus.OK);
    assert.equal(docxOut.resState.headers.get("content-type"), DOCX_MIME);
    assert.equal(
      docxOut.resState.headers.get("content-disposition"),
      'attachment; filename="Asif_Shahriar_CV.docx"',
    );
    assert.equal(docxOut.resState.headers.get("x-content-type-options"), "nosniff");
    assert.equal(docxOut.resState.headers.get("cache-control"), "no-store");
    assert.equal(Buffer.isBuffer(docxOut.resState.body), true);
    assert.equal(hasValidSignature(docxOut.resState.body as Buffer, DOCX_MIME), true);
  });

  it("getBootstrapData, generateCvDraft, and saveToProfile controllers return 200 envelopes", async () => {
    const mockService = {
      getBootstrapData: async () => ({ profileReadiness: { isComplete: true, missingFields: [] } }),
      generateCvDraft: async () => ({ draft: sampleDraft(), usedFallback: false }),
      exportCvBuffer: async () => {
        throw new Error("unused");
      },
      saveGeneratedCvToProfile: async () => ({
        cvUrl: "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/cv.pdf",
        fileName: "Asif_Shahriar_CV.pdf",
        format: "pdf" as const,
      }),
    };
    const controller = createCvBuilderController(
      mockService as unknown as Parameters<typeof createCvBuilderController>[0],
    );
    const req = {
      user: { userId: "u1", email: "asif@example.com", name: "Asif", role: "CANDIDATE" },
      body: { draft: sampleDraft() },
    } as unknown as Request;

    const bootOut = await invokeHandler(controller.getBootstrapData, req);
    assert.equal(bootOut.resState.statusCode, httpStatus.OK);
    assert.equal((bootOut.resState.body as { success: boolean }).success, true);

    const genOut = await invokeHandler(controller.generateCvDraft, req);
    assert.equal(genOut.resState.statusCode, httpStatus.OK);
    assert.equal((genOut.resState.body as { success: boolean }).success, true);

    const saveOut = await invokeHandler(controller.saveToProfile, req);
    assert.equal(saveOut.resState.statusCode, httpStatus.OK);
    assert.equal((saveOut.resState.body as { success: boolean }).success, true);
    assert.equal(
      (saveOut.resState.body as { data: { format: string } }).data.format,
      "pdf",
    );
  });
});
