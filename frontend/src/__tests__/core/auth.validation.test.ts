import { describe, expect, it } from "vitest";
import {
  ChangePasswordZodSchema,
  ForgotPasswordZodSchema,
  LoginZodSchema,
  ResetPasswordZodSchema,
  passwordSchema,
} from "@/validation/auth.validation";

describe("auth.validation schemas", () => {
  describe("passwordSchema", () => {
    it("accepts a strong password", () => {
      expect(passwordSchema.safeParse("StrongPass@1").success).toBe(true);
    });

    it.each([
      ["short", "Ab1@"],
      ["no uppercase", "weakpass@1"],
      ["no lowercase", "WEAKPASS@1"],
      ["no number", "WeakPass@!"],
      ["no special character", "WeakPass12"],
    ])("rejects password with %s", (_label, candidate) => {
      expect(passwordSchema.safeParse(candidate).success).toBe(false);
    });
  });

  describe("LoginZodSchema", () => {
    it("accepts valid email and password", () => {
      expect(
        LoginZodSchema.safeParse({
          email: "candidate@talentgraph.test",
          password: "secret",
        }).success,
      ).toBe(true);
    });

    it("rejects invalid email or empty password", () => {
      expect(
        LoginZodSchema.safeParse({ email: "not-an-email", password: "secret" })
          .success,
      ).toBe(false);
      expect(
        LoginZodSchema.safeParse({
          email: "candidate@talentgraph.test",
          password: "",
        }).success,
      ).toBe(false);
    });
  });

  describe("ForgotPasswordZodSchema", () => {
    it("validates email format", () => {
      expect(
        ForgotPasswordZodSchema.safeParse({ email: "user@example.com" }).success,
      ).toBe(true);
      expect(ForgotPasswordZodSchema.safeParse({ email: "bad" }).success).toBe(
        false,
      );
    });
  });

  describe("ResetPasswordZodSchema", () => {
    it("requires valid email, strong password, and 6-digit OTP", () => {
      expect(
        ResetPasswordZodSchema.safeParse({
          email: "user@example.com",
          newPassword: "StrongPass@1",
          otp: "123456",
        }).success,
      ).toBe(true);

      expect(
        ResetPasswordZodSchema.safeParse({
          email: "user@example.com",
          newPassword: "StrongPass@1",
          otp: "12345",
        }).success,
      ).toBe(false);
    });
  });

  describe("ChangePasswordZodSchema", () => {
    it("requires non-empty old password and strong new password", () => {
      expect(
        ChangePasswordZodSchema.safeParse({
          oldPassword: "OldPassword!1",
          newPassword: "NewPassword@2",
        }).success,
      ).toBe(true);

      expect(
        ChangePasswordZodSchema.safeParse({
          oldPassword: "",
          newPassword: "NewPassword@2",
        }).success,
      ).toBe(false);
    });
  });
});
