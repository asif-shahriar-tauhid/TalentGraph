import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import httpStatus from "http-status";
import config from "../../config";
import { githubAuth } from "../../lib/githubAuth";
import { googleAuth } from "../../lib/googleAuth";
import { OTP_EXPIRY_SECONDS, generateOtp, storeOtp, verifyOtp } from "../../lib/otp";
import { SessionService } from "../../lib/session";
import { prisma } from "../../lib/prisma";
import { redisClient } from "../../lib/redis";
import { type Clock, systemClock } from "../../shared/clock";
import { AppError } from "../../utils/AppError";
import { encryptToken } from "../../lib/tokenCrypto";
import { jwtUtils } from "../../utils/jwt";
import { EmailService, isEmailEnabled } from "../email/email.service";
import { syncExpiredSubscriptionsForCandidate } from "../payment/payment.service";
import type {
  IChangePasswordPayload,
  IConnectGithubPayload,
  IForgotPasswordPayload,
  IGithubAuthPayload,
  IGoogleAuthPayload,
  ILoginUserPayload,
  IRequestUser,
  IResetPasswordPayload,
} from "./auth.interface";

const getPasswordlessAccountMessage = (user: {
  authProvider?: string | null;
  googleId?: string | null;
  githubId?: string | null;
}): string => {
  if (user.googleId || user.authProvider === "GOOGLE") {
    return "This account uses Google sign-in and does not use a password.";
  }
  if (user.githubId || user.authProvider === "GITHUB") {
    return "This account uses GitHub sign-in and does not use a password.";
  }
  return "This account does not use a password.";
};

const loginUser = async (payload: ILoginUserPayload) => {
  const email = payload.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Invalid email or password.");
  }

  if (user.status === "BLOCKED") {
    throw new AppError(httpStatus.FORBIDDEN, "Your account has been blocked.");
  }

  if (user.isDeleted || user.status === "DELETED") {
    throw new AppError(httpStatus.FORBIDDEN, "Account no longer exists.");
  }

  if (!user.password) {
    if (user.githubId) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "This account was created with GitHub. Please log in using GitHub.",
      );
    }
    if (user.googleId || user.authProvider === "GOOGLE") {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "This account was created with Google. Please log in using Google.",
      );
    }
    throw new AppError(httpStatus.UNAUTHORIZED, "Invalid email or password.");
  }

  const isPasswordValid = await bcrypt.compare(payload.password, user.password);
  if (!isPasswordValid) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Invalid email or password.");
  }

  const { accessToken, refreshToken } = await SessionService.issueTokens(user);

  const { password, githubToken: _gh, ...userData } = user;
  return { user: { ...userData, hasPassword: Boolean(password) }, accessToken, refreshToken };
};

const githubAuthCallback = async (payload: IGithubAuthPayload) => {
  const ghAccessToken = await githubAuth.getGithubAccessToken(payload.code);
  const ghProfile = await githubAuth.getGithubUserProfile(ghAccessToken);
  const githubUrl = `https://github.com/${ghProfile.login}`;

  // Match by GitHub id first; only if no githubId match exists AND GitHub reports the email
  // as verified, fall back to email lookup so an unverified email can never hijack an account.
  let user = await prisma.user.findUnique({
    where: { githubId: ghProfile.id },
    include: { candidateProfile: true },
  });

  if (!user && ghProfile.emailVerified) {
    user = await prisma.user.findUnique({
      where: { email: ghProfile.email },
      include: { candidateProfile: true },
    });
  }

  if (user) {
    if (user.status === "BLOCKED") {
      throw new AppError(httpStatus.FORBIDDEN, "Your account has been blocked.");
    }
    if (user.isDeleted || user.status === "DELETED") {
      throw new AppError(httpStatus.FORBIDDEN, "Account no longer exists.");
    }
    if (user.githubId && user.githubId !== ghProfile.id) {
      throw new AppError(
        httpStatus.CONFLICT,
        "This email is already linked to a different GitHub account.",
      );
    }

    const existingLinks =
      user.candidateProfile?.links &&
      typeof user.candidateProfile.links === "object" &&
      !Array.isArray(user.candidateProfile.links)
        ? (user.candidateProfile.links as Record<string, unknown>)
        : {};

    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        githubId: user.githubId || ghProfile.id,
        githubToken: encryptToken(ghAccessToken),
        imageUrl: user.imageUrl || ghProfile.avatarUrl,
        emailVerified: user.emailVerified || ghProfile.emailVerified,
        ...(user.role === "CANDIDATE"
          ? {
              candidateProfile: {
                upsert: {
                  create: {
                    name: user.name || ghProfile.name,
                    links: { github: githubUrl },
                  },
                  update: {
                    links: { ...existingLinks, github: githubUrl },
                  },
                },
              },
            }
          : {}),
      },
      include: {
        candidateProfile: true,
      },
    });
  } else {
    const targetRole = payload.role || "CANDIDATE";

    user = await prisma.user.create({
      data: {
        name: ghProfile.name,
        email: ghProfile.email,
        githubId: ghProfile.id,
        githubToken: encryptToken(ghAccessToken),
        imageUrl: ghProfile.avatarUrl,
        authProvider: "GITHUB",
        emailVerified: ghProfile.emailVerified,
        role: targetRole,
        ...(targetRole === "CANDIDATE"
          ? {
              candidateProfile: {
                create: {
                  name: ghProfile.name,
                  links: { github: githubUrl },
                },
              },
            }
          : {}),
      },
      include: {
        candidateProfile: true,
      },
    });

    if (isEmailEnabled() && user.email) {
      void EmailService.sendEmailVerification({
        userId: user.id,
        to: user.email,
        recipientName: user.name,
        dashboardUrl:
          user.role === "RECRUITER" ? "/recruiter/dashboard" : "/candidate/dashboard",
        idempotencyKey: `welcome:${user.id}`,
      }).catch(() => {});
    }
  }

  const { accessToken, refreshToken } = await SessionService.issueTokens(user);

  const { password, githubToken: _gh, ...userData } = user;
  return {
    user: { ...userData, hasPassword: Boolean(password), isGithubConnected: true },
    accessToken,
    refreshToken,
  };
};

const googleAuthCallback = async (payload: IGoogleAuthPayload) => {
  const googleAccessToken = await googleAuth.getGoogleAccessToken(payload.code);
  const googleProfile = await googleAuth.getGoogleUserProfile(googleAccessToken);

  if (!googleProfile.emailVerified) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Your Google email address must be verified before signing in.",
    );
  }

  // Match by Google sub first; fall back to verified email lookup only when emailVerified === true.
  let user = await prisma.user.findUnique({
    where: { googleId: googleProfile.id },
    include: {
      recruiterProfile: {
        include: { company: true },
      },
    },
  });

  if (!user) {
    user = await prisma.user.findUnique({
      where: { email: googleProfile.email },
      include: {
        recruiterProfile: {
          include: { company: true },
        },
      },
    });
  }

  if (user) {
    if (user.status === "BLOCKED") {
      throw new AppError(httpStatus.FORBIDDEN, "Your account has been blocked.");
    }
    if (user.isDeleted || user.status === "DELETED") {
      throw new AppError(httpStatus.FORBIDDEN, "Account no longer exists.");
    }
    if (user.role !== "RECRUITER") {
      throw new AppError(
        httpStatus.FORBIDDEN,
        "Google sign-in is only available for recruiter accounts.",
      );
    }
    if (user.googleId && user.googleId !== googleProfile.id) {
      throw new AppError(
        httpStatus.CONFLICT,
        "This email is already linked to a different Google account.",
      );
    }

    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        googleId: user.googleId || googleProfile.id,
        imageUrl: user.imageUrl || googleProfile.picture,
        emailVerified: true,
      },
      include: {
        recruiterProfile: {
          include: { company: true },
        },
      },
    });
  } else {
    user = await prisma.user.create({
      data: {
        name: googleProfile.name,
        email: googleProfile.email,
        googleId: googleProfile.id,
        imageUrl: googleProfile.picture,
        authProvider: "GOOGLE",
        emailVerified: true,
        role: "RECRUITER",
      },
      include: {
        recruiterProfile: {
          include: { company: true },
        },
      },
    });

    if (isEmailEnabled() && user.email) {
      void EmailService.sendEmailVerification({
        userId: user.id,
        to: user.email,
        recipientName: user.name,
        dashboardUrl: "/recruiter/dashboard",
        idempotencyKey: `welcome:${user.id}`,
      }).catch(() => {});
    }
  }

  const { accessToken, refreshToken } = await SessionService.issueTokens(user);

  const { password, githubToken: _gh, ...userData } = user;
  return {
    user: {
      ...userData,
      hasPassword: Boolean(password),
      isGithubConnected: Boolean(user.githubId && user.githubToken),
    },
    accessToken,
    refreshToken,
  };
};

const connectGithubAccount = async (
  requestUser: IRequestUser,
  payload: IConnectGithubPayload,
) => {
  const ghAccessToken = await githubAuth.getGithubAccessToken(payload.code);
  const ghProfile = await githubAuth.getGithubUserProfile(ghAccessToken);
  const githubUrl = `https://github.com/${ghProfile.login}`;

  const conflictingUser = await prisma.user.findFirst({
    where: {
      githubId: ghProfile.id,
      NOT: { id: requestUser.userId },
    },
  });

  if (conflictingUser) {
    throw new AppError(
      httpStatus.CONFLICT,
      "This GitHub account is already connected to another TalentGraph user.",
    );
  }

  const currentUser = await prisma.user.findUnique({
    where: { id: requestUser.userId },
    include: { candidateProfile: true },
  });

  if (!currentUser || currentUser.isDeleted || currentUser.status === "DELETED") {
    throw new AppError(httpStatus.NOT_FOUND, "User account not found.");
  }

  const existingLinks =
    currentUser.candidateProfile?.links &&
    typeof currentUser.candidateProfile.links === "object" &&
    !Array.isArray(currentUser.candidateProfile.links)
      ? (currentUser.candidateProfile.links as Record<string, unknown>)
      : {};

  const updatedUser = await prisma.user.update({
    where: { id: currentUser.id },
    data: {
      githubId: ghProfile.id,
      githubToken: encryptToken(ghAccessToken),
      imageUrl: currentUser.imageUrl || ghProfile.avatarUrl,
      ...(currentUser.role === "CANDIDATE"
        ? {
            candidateProfile: {
              upsert: {
                create: {
                  name: currentUser.name || ghProfile.name,
                  links: { github: githubUrl },
                },
                update: {
                  links: { ...existingLinks, github: githubUrl },
                },
              },
            },
          }
        : {}),
    },
    include: {
      candidateProfile: true,
    },
  });

  const { password, githubToken: _gh, ...userData } = updatedUser;
  return {
    ...userData,
    hasPassword: Boolean(password),
    isGithubConnected: true,
  };
};

const disconnectGithubAccount = async (requestUser: IRequestUser) => {
  const currentUser = await prisma.user.findUnique({
    where: { id: requestUser.userId },
  });

  if (!currentUser || currentUser.isDeleted) {
    throw new AppError(httpStatus.NOT_FOUND, "User account not found.");
  }

  if (!currentUser.githubId && !currentUser.githubToken) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "No GitHub account is currently connected.",
    );
  }

  const updatedUser = await prisma.user.update({
    where: { id: currentUser.id },
    data: {
      githubToken: null,
      ...(currentUser.password ? { githubId: null } : {}),
    },
    include: {
      candidateProfile: true,
    },
  });

  const { password, githubToken: _gh, ...userData } = updatedUser;
  return {
    ...userData,
    hasPassword: Boolean(password),
    isGithubConnected: false,
  };
};

const refreshToken = async (token: string) => {
  if (!token) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Refresh token is missing.");
  }

  const { userId } = await SessionService.consumeRefreshToken(token);
  const user = await prisma.user.findUnique({ where: { id: userId } });

  if (!user || user.status !== "ACTIVE" || user.isDeleted) {
    await SessionService.revokeAllSessions(userId);
    throw new AppError(httpStatus.UNAUTHORIZED, "User account is inactive or not found.");
  }

  return SessionService.issueTokens(user);
};

const logout = async (
  input?:
    | string
    | {
        bodyRefreshToken?: string;
        cookieRefreshToken?: string;
        accessToken?: string;
      },
) => {
  if (typeof input === "string" || input === undefined) {
    const userId = await SessionService.revokeRefreshToken(input);
    if (userId) {
      await SessionService.markTokensRevokedBefore(userId);
    }
    return;
  }

  const revokedUserIds = new Set<string>();
  const refreshTokens = [input.bodyRefreshToken, input.cookieRefreshToken].filter(
    (t): t is string => typeof t === "string" && t.trim().length > 0,
  );

  for (const rt of new Set(refreshTokens)) {
    const uid = await SessionService.revokeRefreshToken(rt);
    if (uid) revokedUserIds.add(uid);
  }

  if (typeof input.accessToken === "string" && input.accessToken.trim().length > 0) {
    const verified = jwtUtils.verifyToken(input.accessToken.trim(), config.jwt_access_secret);
    const uid = verified.success ? (verified.data as { userId?: string })?.userId : undefined;
    if (uid) revokedUserIds.add(uid);
  }

  for (const uid of revokedUserIds) {
    await SessionService.markTokensRevokedBefore(uid);
  }
};

const forgotPassword = async (payload: IForgotPasswordPayload) => {
  const email = payload.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || user.isDeleted || user.status === "BLOCKED" || user.status === "DELETED") {
    throw new AppError(httpStatus.NOT_FOUND, "No active user found with this email.");
  }

  if (!user.password) {
    throw new AppError(httpStatus.BAD_REQUEST, getPasswordlessAccountMessage(user));
  }

  const otp = generateOtp();
  const otpKey = `forgot-password-otp:${email}`;
  const attemptsKey = `forgot-password-otp-attempts:${email}`;
  await storeOtp({ otpKey, attemptsKey, otp, ttlSeconds: OTP_EXPIRY_SECONDS });

  const emailResult = await EmailService.sendPasswordReset({
    userId: user.id,
    to: email,
    recipientName: user.name,
    otp,
    resetUrl: "/reset-password",
    expiryMinutes: OTP_EXPIRY_SECONDS / 60,
    idempotencyKey: `password_reset:${user.id}:${crypto.randomUUID()}`,
  });

  if (emailResult.status === "FAILED") {
    await redisClient.del([otpKey, `${otpKey}:exp`, attemptsKey]);
    throw new AppError(
      httpStatus.BAD_GATEWAY,
      "We could not send the reset email. Please try again shortly.",
    );
  }
};

const resetPassword = async (payload: IResetPasswordPayload) => {
  const email = payload.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || user.isDeleted || user.status === "BLOCKED" || user.status === "DELETED") {
    throw new AppError(httpStatus.NOT_FOUND, "No active user found with this email.");
  }

  if (!user.password) {
    throw new AppError(httpStatus.BAD_REQUEST, getPasswordlessAccountMessage(user));
  }

  const otpKey = `forgot-password-otp:${email}`;
  await verifyOtp({
    otpKey,
    provided: payload.otp,
    attemptsKey: `forgot-password-otp-attempts:${email}`,
    invalidMessage: "Invalid or expired OTP code.",
  });

  const hashedPassword = await bcrypt.hash(payload.newPassword, config.bcrypt_salt_rounds);

  const updated = await prisma.user.update({
    where: { email },
    data: { password: hashedPassword, needPasswordChange: false },
  });

  await SessionService.revokeAllSessions(updated.id);
};

const changePassword = async (requestUser: IRequestUser, payload: IChangePasswordPayload) => {
  const user = await prisma.user.findUnique({ where: { id: requestUser.userId } });

  if (!user || !user.password) {
    throw new AppError(httpStatus.BAD_REQUEST, "Cannot change password for this account.");
  }

  const isPasswordValid = await bcrypt.compare(payload.oldPassword, user.password);
  if (!isPasswordValid) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Incorrect old password.");
  }

  const hashedPassword = await bcrypt.hash(payload.newPassword, config.bcrypt_salt_rounds);

  await prisma.user.update({
    where: { id: user.id },
    data: { password: hashedPassword, needPasswordChange: false },
  });

  // Kill every other device/session, then hand the caller a fresh pair so they stay signed in.
  await SessionService.revokeAllSessions(user.id);
  return SessionService.issueTokens(user);
};

const getMe = async (requestUser: IRequestUser, deps?: { clock?: Clock }) => {
  const user = await prisma.user.findUnique({
    where: { id: requestUser.userId },
    include: {
      candidateProfile: true,
      recruiterProfile: {
        include: {
          company: true,
        },
      },
    },
  });

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User profile not found.");
  }

  if (
    user.candidateProfile &&
    user.candidateProfile.subscriptionTier !== "FREE" &&
    typeof prisma.subscription?.findMany === "function"
  ) {
    const now = (deps?.clock ?? systemClock).now();
    user.candidateProfile.subscriptionTier = await syncExpiredSubscriptionsForCandidate(
      user.candidateProfile.id,
      now,
    );
  }

  const { password, githubToken: _gh, ...userData } = user;
  return {
    ...userData,
    hasPassword: Boolean(password),
    isGithubConnected: Boolean(user.githubId && user.githubToken),
  };
};

export const AuthService = {
  loginUser,
  githubAuthCallback,
  googleAuthCallback,
  connectGithubAccount,
  disconnectGithubAccount,
  refreshToken,
  logout,
  forgotPassword,
  resetPassword,
  changePassword,
  getMe,
};
