import httpStatus from "http-status";
import config from "../config";
import { AppError } from "../utils/AppError";

export interface IGoogleUserProfile {
  id: string;
  name: string;
  email: string;
  /** true only when Google reports email_verified === true. Never link accounts by an unverified email. */
  emailVerified: boolean;
  picture: string;
}

const GOOGLE_OAUTH_TIMEOUT_MS = 10_000;

const assertGoogleUrlConfig = () => {
  if (!config.google_client_id) {
    throw new AppError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "Google OAuth is not configured: GOOGLE_CLIENT_ID is missing.",
    );
  }
  if (!config.google_callback_url) {
    throw new AppError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "Google OAuth is not configured: GOOGLE_CALLBACK_URL is missing.",
    );
  }
};

const assertGoogleExchangeConfig = () => {
  assertGoogleUrlConfig();
  if (!config.google_client_secret) {
    throw new AppError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "Google OAuth is not configured: GOOGLE_CLIENT_SECRET is missing.",
    );
  }
};

export const getGoogleAuthUrl = (state?: string): string => {
  assertGoogleUrlConfig();

  const rootUrl = "https://accounts.google.com/o/oauth2/v2/auth";
  const params = new URLSearchParams({
    client_id: config.google_client_id,
    redirect_uri: config.google_callback_url,
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    prompt: "select_account",
    state: state || "",
  });

  return `${rootUrl}?${params.toString()}`;
};

export const getGoogleAccessToken = async (code: string): Promise<string> => {
  assertGoogleExchangeConfig();

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({
      code,
      client_id: config.google_client_id,
      client_secret: config.google_client_secret,
      redirect_uri: config.google_callback_url,
      grant_type: "authorization_code",
    }).toString(),
    signal: AbortSignal.timeout(GOOGLE_OAUTH_TIMEOUT_MS),
  });

  if (!response.ok) {
    let errorDescription: string | undefined;
    try {
      const errBody = (await response.json()) as {
        error?: string;
        error_description?: string;
      };
      errorDescription = errBody.error_description || errBody.error;
    } catch {
      // Ignore non-JSON error bodies
    }

    if (response.status >= 400 && response.status < 500) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        errorDescription || "Invalid or expired Google authorization code.",
      );
    }

    throw new AppError(
      httpStatus.BAD_GATEWAY,
      "Failed to exchange Google authorization code.",
    );
  }

  const data = (await response.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };

  if (data.error || !data.access_token) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      data.error_description || "Invalid or expired Google authorization code.",
    );
  }

  return data.access_token;
};

export const getGoogleUserProfile = async (
  accessToken: string,
): Promise<IGoogleUserProfile> => {
  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(GOOGLE_OAUTH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new AppError(
      httpStatus.BAD_GATEWAY,
      "Failed to fetch user profile from Google.",
    );
  }

  const gUser = (await response.json()) as {
    sub?: string;
    name?: string;
    email?: string;
    email_verified?: boolean;
    picture?: string;
  };

  if (!gUser.sub || !gUser.email) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Google account did not provide a valid identifier and email address.",
    );
  }

  const normalizedEmail = gUser.email.trim().toLowerCase();
  const displayName = (gUser.name || normalizedEmail.split("@")[0] || "Recruiter").trim();

  return {
    id: String(gUser.sub),
    name: displayName,
    email: normalizedEmail,
    emailVerified: gUser.email_verified === true,
    picture: gUser.picture || "",
  };
};

export const googleAuth = {
  getGoogleAuthUrl,
  getGoogleAccessToken,
  getGoogleUserProfile,
};
