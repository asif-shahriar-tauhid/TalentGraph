import { Router } from "express";
import { auth } from "../../middleware/checkAuth";
import { emailIdentity, rateLimit } from "../../lib/rateLimit";
import { validateRequest } from "../../middleware/validateRequest";
import { AuthController } from "./auth.controller";
import { AuthValidation } from "./auth.validation";

const router = Router();

const MIN = 60;
const limits = {
  register: rateLimit({ name: "register", windowSeconds: 60 * MIN, max: 5 }),
  verifyEmail: rateLimit({ name: "verify-email", windowSeconds: 15 * MIN, max: 10, identity: emailIdentity }),
  login: rateLimit({ name: "login", windowSeconds: 15 * MIN, max: 10, identity: emailIdentity }),
  github: rateLimit({ name: "github", windowSeconds: 15 * MIN, max: 20 }),
  refresh: rateLimit({ name: "refresh", windowSeconds: 15 * MIN, max: 60 }),
  forgotPassword: rateLimit({ name: "forgot-password", windowSeconds: 60 * MIN, max: 5, identity: emailIdentity }),
  resetPassword: rateLimit({ name: "reset-password", windowSeconds: 15 * MIN, max: 10, identity: emailIdentity }),
  changePassword: rateLimit({ name: "change-password", windowSeconds: 15 * MIN, max: 10 }),
};

router.post(
  "/register",
  limits.register,
  validateRequest(AuthValidation.RegisterZodSchema),
  AuthController.registerUser,
);

router.post(
  "/verify-email",
  limits.verifyEmail,
  validateRequest(AuthValidation.VerifyEmailZodSchema),
  AuthController.verifyEmail,
);

router.post(
  "/login",
  limits.login,
  validateRequest(AuthValidation.LoginZodSchema),
  AuthController.loginUser,
);

router.get("/github/url", AuthController.getGithubAuthUrl);
router.get("/github/callback", AuthController.githubAuthRedirectCallback);

router.post(
  "/github",
  limits.github,
  validateRequest(AuthValidation.GithubAuthZodSchema),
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
  limits.forgotPassword,
  validateRequest(AuthValidation.ForgotPasswordZodSchema),
  AuthController.forgotPassword,
);

router.post(
  "/reset-password",
  limits.resetPassword,
  validateRequest(AuthValidation.ResetPasswordZodSchema),
  AuthController.resetPassword,
);

router.post(
  "/change-password",
  auth(),
  limits.changePassword,
  validateRequest(AuthValidation.ChangePasswordZodSchema),
  AuthController.changePassword,
);

router.post("/logout", AuthController.logout);

router.get("/me", auth(), AuthController.getMe);

export const AuthRoutes = router;
