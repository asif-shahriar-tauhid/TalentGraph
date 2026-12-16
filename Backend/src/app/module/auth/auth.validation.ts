import { z } from "zod";

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters long.")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter.")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter.")
  .regex(/[0-9]/, "Password must include at least one number.")
  .regex(/[^A-Za-z0-9]/, "Password must include at least one special character.");

/** Only these can be self-selected; SUB_RECRUITER is created by a recruiter, SYSTEM_ADMIN is seeded. */
const publicRoleSchema = z.enum(["CANDIDATE", "RECRUITER"]);

const otpSchema = z.string().regex(/^\d{6}$/, "OTP must be exactly 6 digits");
const emailSchema = z.string().trim().email("Invalid email address");

const RegisterZodSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60),
  email: z.string().trim().email("Invalid email address format"),
  password: passwordSchema,
  role: publicRoleSchema.optional(),
});

const VerifyEmailZodSchema = z.object({
  email: emailSchema,
  otp: otpSchema,
});

const LoginZodSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required"),
});

const GithubAuthZodSchema = z.object({
  code: z.string().min(1, "Authorization code is required"),
  role: publicRoleSchema.optional(),
});

const ConnectGithubZodSchema = z.object({
  code: z.string().min(1, "Authorization code is required"),
});

const ForgotPasswordZodSchema = z.object({
  email: emailSchema,
});

const ResetPasswordZodSchema = z.object({
  email: emailSchema,
  newPassword: passwordSchema,
  otp: otpSchema,
});

const ChangePasswordZodSchema = z.object({
  oldPassword: z.string().min(1, "Old password is required"),
  newPassword: passwordSchema,
});

export const AuthValidation = {
  RegisterZodSchema,
  VerifyEmailZodSchema,
  LoginZodSchema,
  GithubAuthZodSchema,
  ConnectGithubZodSchema,
  ForgotPasswordZodSchema,
  ResetPasswordZodSchema,
  ChangePasswordZodSchema,
};
