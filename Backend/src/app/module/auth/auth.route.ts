import { Router } from "express";
import { auth } from "../../middleware/checkAuth";
import { emailIdentity, rateLimit } from "../../lib/rateLimit";
import { validateRequest } from "../../middleware/validateRequest";
import { AuthController } from "./auth.controller";
import { AuthValidation } from "./auth.validation";

const router = Router();

const MIN = 60;
const limits = {
  register: rateLimit({ name: "register", windowSeconds: 60 * MIN, max: 5, ipMax: 15, identity: emailIdentity }),
  verifyEmail: rateLimit({ name: "verify-email", windowSeconds: 15 * MIN, max: 10, ipMax: 25, identity: emailIdentity }),
  login: rateLimit({ name: "login", windowSeconds: 15 * MIN, max: 10, ipMax: 25, identity: emailIdentity }),
  github: rateLimit({ name: "github", windowSeconds: 15 * MIN, max: 20 }),
  githubUrl: rateLimit({ name: "github-url", windowSeconds: 15 * MIN, max: 30 }),
  githubCallback: rateLimit({ name: "github-callback", windowSeconds: 15 * MIN, max: 30 }),
  googleUrl: rateLimit({ name: "google-url", windowSeconds: 15 * MIN, max: 30 }),
  googleCallback: rateLimit({ name: "google-callback", windowSeconds: 15 * MIN, max: 30 }),
  refresh: rateLimit({ name: "refresh", windowSeconds: 15 * MIN, max: 60 }),
  forgotPassword: rateLimit({ name: "forgot-password", windowSeconds: 60 * MIN, max: 5, ipMax: 15, identity: emailIdentity }),
  resetPassword: rateLimit({ name: "reset-password", windowSeconds: 15 * MIN, max: 10, ipMax: 25, identity: emailIdentity }),
  changePassword: rateLimit({ name: "change-password", windowSeconds: 15 * MIN, max: 10 }),
};

router.post(
  "/register",
  validateRequest(AuthValidation.RegisterZodSchema),
  limits.register,
  AuthController.registerUser,
);

router.post(
  "/verify-email",
  validateRequest(AuthValidation.VerifyEmailZodSchema),
  limits.verifyEmail,
  AuthController.verifyEmail,
);

router.post(
  "/login",
  validateRequest(AuthValidation.LoginZodSchema),
  limits.login,
  AuthController.loginUser,
);

router.get("/github/url", limits.githubUrl, AuthController.getGithubAuthUrl);
router.get("/github/callback", limits.githubCallback, AuthController.githubAuthRedirectCallback);

router.get("/google/url", limits.googleUrl, AuthController.getGoogleAuthUrl);
router.get("/google/callback", limits.googleCallback, AuthController.googleAuthRedirectCallback);

router.post(
  "/github",
  validateRequest(AuthValidation.GithubAuthZodSchema),
  limits.github,
  AuthController.githubAuthCallback,
);

router.post(
  "/github/connect",
  auth("CANDIDATE"),
  validateRequest(AuthValidation.ConnectGithubZodSchema),
  AuthController.connectGithubAccount,
);

router.delete(
  "/github/disconnect",
  auth("CANDIDATE"),
  AuthController.disconnectGithubAccount,
);

router.post("/refresh-token", limits.refresh, AuthController.refreshToken);

router.post(
  "/forgot-password",
  validateRequest(AuthValidation.ForgotPasswordZodSchema),
  limits.forgotPassword,
  AuthController.forgotPassword,
);

router.post(
  "/reset-password",
  validateRequest(AuthValidation.ResetPasswordZodSchema),
  limits.resetPassword,
  AuthController.resetPassword,
);

router.post(
  "/change-password",
  auth(),
  validateRequest(AuthValidation.ChangePasswordZodSchema),
  limits.changePassword,
  AuthController.changePassword,
);

router.post("/logout", AuthController.logout);

router.get("/me", auth(), AuthController.getMe);

export const AuthRoutes = router;
