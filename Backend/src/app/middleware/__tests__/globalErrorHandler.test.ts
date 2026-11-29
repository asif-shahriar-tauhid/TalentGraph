import "../../../test/setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import multer from "multer";
import { Prisma } from "../../../generated/prisma/client";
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
});
