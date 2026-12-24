import type { Role } from "../../../generated/prisma/client";

/** Roles a person may pick for themselves. SUB_RECRUITER / SYSTEM_ADMIN are never self-service. */
export type TPublicRole = Extract<Role, "CANDIDATE" | "RECRUITER">;

export interface ILoginUserPayload {
  email: string;
  password: string;
}

export interface IGithubAuthPayload {
  code: string;
  role?: TPublicRole;
}

export interface IGoogleAuthPayload {
  code: string;
}

export interface IConnectGithubPayload {
  code: string;
}

export interface IForgotPasswordPayload {
  email: string;
}

export interface IResetPasswordPayload {
  email: string;
  newPassword: string;
  otp: string;
}

export interface IChangePasswordPayload {
  oldPassword: string;
  newPassword: string;
}

export interface IRequestUser {
  userId: string;
  email: string;
  name: string;
  role: Role;
}
