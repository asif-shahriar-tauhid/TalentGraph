import type { NextFunction, Request, Response } from "express";
import type { JwtPayload } from "jsonwebtoken";
import httpStatus from "http-status";
import config from "../config";
import { prisma } from "../lib/prisma";
import { SessionService } from "../lib/session";
import { AppError } from "../utils/AppError";
import { catchAsync } from "../utils/catchAsync";
import { jwtUtils } from "../utils/jwt";

declare global {
  namespace Express {
    interface Request {
      user?: {
        userId: string;
        email: string;
        name: string;
        role: string;
      };
    }
  }
}

export const extractAccessTokenFromRequest = (req: Request): string | undefined => {
  const authHeader = req.headers?.authorization;
  if (typeof authHeader === "string" && authHeader.trim().length > 0) {
    const trimmed = authHeader.trim();
    const bearerMatch = trimmed.match(/^Bearer\s+(\S+)$/i);
    return bearerMatch ? bearerMatch[1] : trimmed;
  }
  const cookieToken = req.cookies?.accessToken;
  return typeof cookieToken === "string" && cookieToken.trim().length > 0
    ? cookieToken.trim()
    : undefined;
};

export const auth = (...requiredRoles: string[]) => {
  return catchAsync(async (req: Request, _res: Response, next: NextFunction) => {
    const token = extractAccessTokenFromRequest(req);

    if (!token) {
      throw new AppError(
        httpStatus.UNAUTHORIZED,
        "You are not logged in. Please log in to access this resource.",
      );
    }

    const verifiedToken = jwtUtils.verifyToken(token, config.jwt_access_secret);

    if (!verifiedToken.success || !verifiedToken.data) {
      throw new AppError(httpStatus.UNAUTHORIZED, "Invalid or expired access token.");
    }

    const { userId, role: tokenRole, iat, iatMs } = verifiedToken.data as JwtPayload & {
      userId?: string;
      role?: string;
      iatMs?: number;
    };

    if (!userId) {
      throw new AppError(httpStatus.UNAUTHORIZED, "Invalid or expired access token.");
    }

    const tokenIssuedAtMs =
      typeof iatMs === "number" && Number.isFinite(iatMs)
        ? iatMs
        : typeof iat === "number" && Number.isFinite(iat)
          ? iat * 1000
          : 0;

    const isRevoked = await SessionService.isAccessTokenRevoked(userId, tokenIssuedAtMs);
    if (isRevoked) {
      throw new AppError(httpStatus.UNAUTHORIZED, "Session has been revoked. Please log in again.");
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new AppError(httpStatus.UNAUTHORIZED, "User account does not exist.");
    }

    if (tokenRole && tokenRole !== user.role) {
      throw new AppError(
        httpStatus.UNAUTHORIZED,
        "Your account role has changed. Please log in again.",
      );
    }

    if (requiredRoles.length > 0 && !requiredRoles.includes(user.role)) {
      throw new AppError(
        httpStatus.FORBIDDEN,
        "Forbidden: You do not have permission to access this resource.",
      );
    }

    if (user.status === "BLOCKED") {
      throw new AppError(
        httpStatus.FORBIDDEN,
        "Your account has been blocked. Please contact support.",
      );
    }

    if (user.isDeleted || user.status === "DELETED") {
      throw new AppError(httpStatus.FORBIDDEN, "This account has been deleted.");
    }

    req.user = {
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };

    next();
  });
};

export const optionalAuth = () => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    req.user = undefined;

    try {
      const token = extractAccessTokenFromRequest(req);
      if (token) {
        const verifiedToken = jwtUtils.verifyToken(token, config.jwt_access_secret);
        if (verifiedToken.success && verifiedToken.data) {
          const { userId, role: tokenRole, iat, iatMs } = verifiedToken.data as JwtPayload & {
            userId?: string;
            role?: string;
            iatMs?: number;
          };

          if (userId) {
            const tokenIssuedAtMs =
              typeof iatMs === "number" && Number.isFinite(iatMs)
                ? iatMs
                : typeof iat === "number" && Number.isFinite(iat)
                  ? iat * 1000
                  : 0;

            const isRevoked = await SessionService.isAccessTokenRevoked(userId, tokenIssuedAtMs);
            if (!isRevoked) {
              const user = await prisma.user.findUnique({
                where: { id: userId },
              });

              if (
                user &&
                (!tokenRole || tokenRole === user.role) &&
                user.status !== "BLOCKED" &&
                !user.isDeleted &&
                user.status !== "DELETED"
              ) {
                req.user = {
                  userId: user.id,
                  email: user.email,
                  name: user.name,
                  role: user.role,
                };
              }
            }
          }
        }
      }
    } catch {
      req.user = undefined;
    }

    next();
  };
};
