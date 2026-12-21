import type { Request, Response } from "express";
import httpStatus from "http-status";
import config from "../../config";
import { githubAuth } from "../../lib/githubAuth";
import { googleAuth } from "../../lib/googleAuth";
import { extractAccessTokenFromRequest } from "../../middleware/checkAuth";
import { AppError } from "../../utils/AppError";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import type { IRequestUser } from "./auth.interface";
import {
  buildMobileRedirect,
  classifyGithubState,
  getRoleDashboardPath,
  isSafeRecruiterRedirectPath,
} from "./auth.helpers";
import { AuthService } from "./auth.service";
import {
  GOOGLE_OAUTH_STATE_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
  consumeWebOAuthState,
  issueWebOAuthState,
  mapGithubProviderErrorToCode,
  mapGoogleProviderErrorToCode,
  mapOAuthErrorToFixedCode,
} from "./oauthState";

const setAuthCookies = (res: Response, accessToken: string, refreshToken: string) => {
  const isProd = config.node_env === "production";
  res.cookie("accessToken", accessToken, {
    // shortcut: httpOnly deferred until frontend/ stops reading/writing accessToken via document.cookie
    httpOnly: false,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/",
    maxAge: config.jwt_access_max_age_ms,
  });
  res.cookie("refreshToken", refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/",
    maxAge: config.jwt_refresh_max_age_ms,
  });
};

const clearAuthCookies = (res: Response) => {
  const isProd = config.node_env === "production";
  res.clearCookie("accessToken", {
    httpOnly: false,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/",
  });
  res.clearCookie("refreshToken", {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/",
  });
};

const registerUser = catchAsync(async (req: Request, res: Response) => {
  await AuthService.registerUser(req.body);
  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Verification OTP code sent to your email.",
    data: null,
  });
});

const verifyEmail = catchAsync(async (req: Request, res: Response) => {
  const result = await AuthService.verifyEmail(req.body);
  setAuthCookies(res, result.accessToken, result.refreshToken);
  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Email verified successfully.",
    data: result,
  });
});

const loginUser = catchAsync(async (req: Request, res: Response) => {
  const result = await AuthService.loginUser(req.body);
  setAuthCookies(res, result.accessToken, result.refreshToken);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "User logged in successfully.",
    data: result,
  });
});

const getGithubAuthUrl = catchAsync(async (req: Request, res: Response) => {
  const rawState = typeof req.query.state === "string" ? req.query.state : undefined;
  const flow = classifyGithubState(rawState);

  if (flow === "mobile") {
    const url = githubAuth.getGithubAuthUrl(rawState);
    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "GitHub authorization URL generated.",
      data: { url },
    });
    return;
  }

  const rawOrigin = typeof req.query.origin === "string" ? req.query.origin : undefined;
  const issued = await issueWebOAuthState({ redirectPath: rawState, originPath: rawOrigin });
  res.cookie(OAUTH_STATE_COOKIE_NAME, issued.cookieNonce, {
    httpOnly: true,
    secure: config.node_env === "production",
    sameSite: "lax",
    path: "/",
    maxAge: issued.maxAgeMs,
  });

  const url = githubAuth.getGithubAuthUrl(issued.state);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "GitHub authorization URL generated.",
    data: { url },
  });
});

const githubAuthCallback = catchAsync(async (req: Request, res: Response) => {
  const result = await AuthService.githubAuthCallback(req.body);
  setAuthCookies(res, result.accessToken, result.refreshToken);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "GitHub authentication successful.",
    data: result,
  });
});

const githubAuthRedirectCallback = catchAsync(async (req: Request, res: Response) => {
  const code = typeof req.query.code === "string" ? req.query.code : undefined;
  const state = typeof req.query.state === "string" ? req.query.state : undefined;
  const error = typeof req.query.error === "string" ? req.query.error : undefined;

  const flow = classifyGithubState(state);

  // Mobile: never exchange the code here; hand it (and the app's CSRF state) back via the
  // deep link so the app verifies state itself and calls POST /auth/github.
  if (flow === "mobile") {
    res.redirect(
      buildMobileRedirect(config.mobile_callback_url, {
        ...(error || !code
          ? { error: mapGithubProviderErrorToCode(error) }
          : { code }),
        state,
      }),
    );
    return;
  }

  const cookieNonce =
    typeof req.cookies?.[OAUTH_STATE_COOKIE_NAME] === "string"
      ? req.cookies[OAUTH_STATE_COOKIE_NAME]
      : undefined;

  res.clearCookie(OAUTH_STATE_COOKIE_NAME, {
    httpOnly: true,
    secure: config.node_env === "production",
    sameSite: "lax",
    path: "/",
  });

  const consumed = await consumeWebOAuthState({ state, cookieNonce });
  const errorPagePath = consumed.originPath ?? "/login";
  if (!consumed.valid) {
    res.redirect(`${config.primary_frontend_url}${errorPagePath}?error=${consumed.errorCode}`);
    return;
  }

  if (error || !code) {
    const errorCode = mapGithubProviderErrorToCode(error);
    res.redirect(`${config.primary_frontend_url}${errorPagePath}?error=${errorCode}`);
    return;
  }

  try {
    const result = await AuthService.githubAuthCallback({ code });
    setAuthCookies(res, result.accessToken, result.refreshToken);

    const targetPath = consumed.redirectPath ?? getRoleDashboardPath(result.user.role);
    res.redirect(`${config.primary_frontend_url}${targetPath}`);
  } catch (err: unknown) {
    console.error("[auth] GitHub OAuth callback failed:", err);
    const errorCode = mapOAuthErrorToFixedCode(err);
    res.redirect(`${config.primary_frontend_url}${errorPagePath}?error=${errorCode}`);
  }
});

const getGoogleAuthUrl = catchAsync(async (req: Request, res: Response) => {
  const requestedRole =
    typeof req.query.role === "string" ? req.query.role.trim().toUpperCase() : undefined;
  if (requestedRole && requestedRole !== "RECRUITER") {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "Google authentication is only available for recruiter accounts.",
    );
  }

  const platform =
    typeof req.query.platform === "string" ? req.query.platform.trim().toLowerCase() : undefined;
  if (platform && platform !== "web") {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "Google authentication is only available on the web app.",
    );
  }

  const rawState = typeof req.query.state === "string" ? req.query.state : undefined;
  const rawOrigin = typeof req.query.origin === "string" ? req.query.origin : undefined;
  const redirectPath = isSafeRecruiterRedirectPath(rawState) ? rawState : undefined;

  const issued = await issueWebOAuthState({
    redirectPath,
    provider: "google",
    originPath: rawOrigin,
  });
  res.cookie(GOOGLE_OAUTH_STATE_COOKIE_NAME, issued.cookieNonce, {
    httpOnly: true,
    secure: config.node_env === "production",
    sameSite: "lax",
    path: "/",
    maxAge: issued.maxAgeMs,
  });

  const url = googleAuth.getGoogleAuthUrl(issued.state);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Google authorization URL generated.",
    data: { url },
  });
});

const googleAuthRedirectCallback = catchAsync(async (req: Request, res: Response) => {
  const code = typeof req.query.code === "string" ? req.query.code : undefined;
  const state = typeof req.query.state === "string" ? req.query.state : undefined;
  const error = typeof req.query.error === "string" ? req.query.error : undefined;

  const cookieNonce =
    typeof req.cookies?.[GOOGLE_OAUTH_STATE_COOKIE_NAME] === "string"
      ? req.cookies[GOOGLE_OAUTH_STATE_COOKIE_NAME]
      : undefined;

  res.clearCookie(GOOGLE_OAUTH_STATE_COOKIE_NAME, {
    httpOnly: true,
    secure: config.node_env === "production",
    sameSite: "lax",
    path: "/",
  });

  const consumed = await consumeWebOAuthState({
    state,
    cookieNonce,
    expectedProvider: "google",
  });
  const errorPagePath = consumed.originPath ?? "/login";
  if (!consumed.valid) {
    res.redirect(`${config.primary_frontend_url}${errorPagePath}?error=${consumed.errorCode}`);
    return;
  }

  if (error || !code) {
    const errorCode = mapGoogleProviderErrorToCode(error);
    res.redirect(`${config.primary_frontend_url}${errorPagePath}?error=${errorCode}`);
    return;
  }

  try {
    const result = await AuthService.googleAuthCallback({ code });
    setAuthCookies(res, result.accessToken, result.refreshToken);

    const targetPath = isSafeRecruiterRedirectPath(consumed.redirectPath ?? undefined)
      ? consumed.redirectPath
      : getRoleDashboardPath(result.user.role);
    res.redirect(`${config.primary_frontend_url}${targetPath}`);
  } catch (err: unknown) {
    console.error("[auth] Google OAuth callback failed:", err);
    const errorCode = mapOAuthErrorToFixedCode(err, "google");
    res.redirect(`${config.primary_frontend_url}${errorPagePath}?error=${errorCode}`);
  }
});

const connectGithubAccount = catchAsync(async (req: Request, res: Response) => {
  const result = await AuthService.connectGithubAccount(
    req.user as unknown as IRequestUser,
    req.body,
  );
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "GitHub account connected successfully.",
    data: result,
  });
});

const disconnectGithubAccount = catchAsync(async (req: Request, res: Response) => {
  const result = await AuthService.disconnectGithubAccount(
    req.user as unknown as IRequestUser,
  );
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "GitHub account disconnected successfully.",
    data: result,
  });
});

const refreshToken = catchAsync(async (req: Request, res: Response) => {
  const token = req.body?.refreshToken || req.cookies?.refreshToken;
  const result = await AuthService.refreshToken(token);
  setAuthCookies(res, result.accessToken, result.refreshToken);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Access token refreshed successfully.",
    data: result,
  });
});

const forgotPassword = catchAsync(async (req: Request, res: Response) => {
  await AuthService.forgotPassword(req.body);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Password reset OTP sent to your email.",
    data: null,
  });
});

const resetPassword = catchAsync(async (req: Request, res: Response) => {
  await AuthService.resetPassword(req.body);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Password reset successfully. You can now log in.",
    data: null,
  });
});

const changePassword = catchAsync(async (req: Request, res: Response) => {
  const tokens = await AuthService.changePassword(
    req.user as unknown as IRequestUser,
    req.body,
  );
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Password changed successfully. Other sessions were signed out.",
    data: tokens,
  });
});

const logout = catchAsync(async (req: Request, res: Response) => {
  await AuthService.logout({
    bodyRefreshToken: typeof req.body?.refreshToken === "string" ? req.body.refreshToken : undefined,
    cookieRefreshToken:
      typeof req.cookies?.refreshToken === "string" ? req.cookies.refreshToken : undefined,
    accessToken: extractAccessTokenFromRequest(req),
  });
  clearAuthCookies(res);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Logged out successfully.",
    data: null,
  });
});

const getMe = catchAsync(async (req: Request, res: Response) => {
  const result = await AuthService.getMe(req.user as unknown as IRequestUser);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "User profile fetched successfully.",
    data: result,
  });
});

export const AuthController = {
  registerUser,
  verifyEmail,
  loginUser,
  getGithubAuthUrl,
  githubAuthCallback,
  githubAuthRedirectCallback,
  getGoogleAuthUrl,
  googleAuthRedirectCallback,
  connectGithubAccount,
  disconnectGithubAccount,
  refreshToken,
  forgotPassword,
  resetPassword,
  changePassword,
  logout,
  getMe,
};
