import "../../../test/setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import multer from "multer";
import { Prisma } from "../../../generated/prisma/client";
import config from "../../config";
import { AppError } from "../../utils/AppError";
import { formatUniqueTarget, globalErrorHandler } from "../globalErrorHandler";

const run = (err: unknown) => {
  const out: { status?: number; body?: any } = {};
  const res = {
    status(code: number) {
      out.status = code;
      return this;
    },
    json(body: unknown) {
      out.body = body;
      return this;
    },
  };
  const original = console.error;
  console.error = () => {};
  try {
    globalErrorHandler(err, { method: "GET", originalUrl: "/x" } as any, res as any, () => {});
  } finally {
    console.error = original;
  }
  return out;
};

describe("globalErrorHandler", () => {
  it("maps multer size/count errors to 4xx instead of 500", () => {
    assert.equal(run(new multer.MulterError("LIMIT_FILE_SIZE")).status, 413);
    assert.equal(run(new multer.MulterError("LIMIT_UNEXPECTED_FILE")).status, 400);
  });

  it("maps malformed JSON and oversized bodies", () => {
    assert.equal(run(Object.assign(new SyntaxError("bad"), { type: "entity.parse.failed" })).status, 400);
    assert.equal(run(Object.assign(new Error("big"), { type: "entity.too.large" })).status, 413);
  });

  it("handles P2002 with array, string and missing targets without crashing", () => {
    const make = (target: unknown) =>
      new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "x", meta: { target } });
    assert.equal(run(make(["email"])).body.message, "Duplicate key error: Field (email) already exists.");
    assert.equal(run(make("User_email_key")).status, 409);
    assert.equal(run(make(undefined)).status, 409);
    assert.equal(formatUniqueTarget(undefined), "unique field");
  });

  it("keeps AppError status and message", () => {
    const out = run(new AppError(418, "teapot"));
    assert.equal(out.status, 418);
    assert.equal(out.body.message, "teapot");
  });

  it("does not leak internals of unexpected errors outside development", () => {
    const out = run(new Error("connection string postgres://secret"));
    assert.equal(out.status, 500);
    assert.equal(out.body.message, "Internal Server Error");
    assert.equal(out.body.stack, undefined);
  });

  it("sanitizes Prisma, pg, socket, and raw errors even in development while logging server-side", () => {
    const origEnv = config.node_env;
    const origLog = console.error;
    const logged: unknown[][] = [];
    config.node_env = "development";
    console.error = (...args: unknown[]) => {
      logged.push(args);
    };

    const runCapture = (err: unknown) => {
      const out: { status?: number; body?: any } = {};
      const res = {
        status(code: number) {
          out.status = code;
          return this;
        },
        json(body: unknown) {
          out.body = body;
          return this;
        },
      };
      globalErrorHandler(err, { method: "GET", originalUrl: "/secret-test" } as any, res as any, () => {});
      return out;
    };

    try {
      const known = runCapture(
        new Prisma.PrismaClientKnownRequestError(
          "SELECT * FROM /home/rohit/secret.ts postgres://user:pass@host",
          { code: "P2010", clientVersion: "7.0.0" },
        ),
      );
      assert.equal(known.status, 500);
      assert.equal(known.body.message, "A database error occurred. Please try again shortly.");
      assert.equal(known.body.stack, undefined);
      assert.equal(known.body.error, undefined);

      const validation = runCapture(
        Object.assign(new Error("Unknown arg secretField at /app/src/service.ts"), {
          name: "PrismaClientValidationError",
        }),
      );
      assert.equal(validation.status, 400);
      assert.equal(
        validation.body.message,
        "Incorrect field types or missing required fields in database query.",
      );
      assert.equal(validation.body.stack, undefined);

      const unknownPrisma = runCapture(
        Object.assign(new Error("Connector error postgres://secret /srv/app/prisma.ts"), {
          name: "PrismaClientUnknownRequestError",
        }),
      );
      assert.equal(unknownPrisma.status, 500);
      assert.equal(unknownPrisma.body.message, "A database error occurred. Please try again shortly.");
      assert.equal(unknownPrisma.body.stack, undefined);

      const pgErr = runCapture(
        Object.assign(new Error('password authentication failed for user "admin"'), {
          name: "DatabaseError",
          code: "28P01",
          severity: "FATAL",
        }),
      );
      assert.equal(pgErr.status, 503);
      assert.equal(
        pgErr.body.message,
        "Database service temporarily unavailable. Please try again shortly.",
      );
      assert.equal(pgErr.body.stack, undefined);

      const socketErr = runCapture(
        Object.assign(new Error("connect ECONNREFUSED 10.0.0.1:5432"), {
          code: "ECONNREFUSED",
        }),
      );
      assert.equal(socketErr.status, 503);
      assert.equal(socketErr.body.message, "Service temporarily unavailable. Please try again shortly.");

      const raw = runCapture(new Error("postgres://user:pass /home/rohit/TalentGraph/Backend/src/x.ts"));
      assert.equal(raw.status, 500);
      assert.equal(raw.body.message, "Internal Server Error");
      assert.equal(raw.body.stack, undefined);
      assert.equal(raw.body.error, undefined);

      assert.ok(logged.length >= 5);
    } finally {
      config.node_env = origEnv;
      console.error = origLog;
    }
  });
});
