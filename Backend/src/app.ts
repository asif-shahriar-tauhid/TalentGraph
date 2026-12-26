import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Application } from "express";
import httpStatus from "http-status";
import config from "./app/config";
import { globalErrorHandler } from "./app/middleware/globalErrorHandler";
import { notFound } from "./app/middleware/notFound";
import { securityHeaders } from "./app/middleware/securityHeaders";
import { AppError } from "./app/utils/AppError";
import { AdminRoutes } from "./app/module/admin/admin.route";
import {
  ApplicationRoutes,
  CandidateApplicationRoutes,
  RecruiterApplicationRoutes,
} from "./app/module/application/application.route";
import {
  CandidateAssessmentRoutes,
  RecruiterAssessmentRoutes,
} from "./app/module/assessment/assessment.route";
import { AuthRoutes } from "./app/module/auth/auth.route";
import { CandidateProfileRoutes } from "./app/module/candidateProfile/candidateProfile.route";
import { ChatRoutes } from "./app/module/chat/chat.route";
import { CompanyRoutes } from "./app/module/company/company.route";
import { CvBuilderRoutes } from "./app/module/cvBuilder/cvBuilder.route";
import { EmailPreferenceRoutes } from "./app/module/email/email.route";
import { GithubRoutes } from "./app/module/github/github.route";
import { JobRoutes, RecruiterJobRoutes } from "./app/module/job/job.route";
import { NotificationRoutes } from "./app/module/notification/notification.route";
import { PaymentRoutes } from "./app/module/payment/payment.route";
import { normalizeCallbackHint } from "./app/module/payment/payment.plans";
import {
  CandidateSkillRoutes,
  SkillRoutes,
} from "./app/module/skill/skill.route";
import { UserRoutes } from "./app/module/user/user.route";

const app: Application = express();

app.disable("x-powered-by");
if (config.trust_proxy > 0) {
  app.set("trust proxy", config.trust_proxy);
}
app.use(securityHeaders);

const allowedOrigins = new Set(
  [
    ...config.frontend_url.split(",").map((url) => url.trim().replace(/\/+$/, "")),
    ...(config.node_env !== "production"
      ? ["http://localhost:3000", "http://127.0.0.1:3000"]
      : []),
  ].filter(Boolean),
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalizedOrigin = origin.replace(/\/+$/, "");
      if (allowedOrigins.has(normalizedOrigin)) {
        callback(null, true);
        return;
      }
      callback(new AppError(httpStatus.FORBIDDEN, `Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
    exposedHeaders: [
      "Content-Disposition",
      "X-CV-Included-Count",
      "X-CV-Skipped-Count",
    ],
  }),
);

app.use(express.urlencoded({ extended: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

// Health Check (also catches misconfigured bKash callbacks landing on root with ?paymentID=...)
app.get("/", (req, res) => {
  const paymentID = typeof req.query.paymentID === "string" ? req.query.paymentID.trim() : "";
  if (paymentID) {
    const status = normalizeCallbackHint(req.query.status);
    const params = new URLSearchParams({ paymentID, status });
    res.redirect(302, `/api/v1/payments/bkash/callback?${params.toString()}`);
    return;
  }
  res.status(httpStatus.OK).json({
    success: true,
    message: "TalentGraph Backend is healthy and running.",
  });
});

// Application Routes
app.use("/api/v1/auth", AuthRoutes);
app.use("/api/v1/users", UserRoutes);
app.use("/api/v1/skills", SkillRoutes);
app.use("/api/v1/candidate/applications", CandidateApplicationRoutes);
app.use("/api/v1/candidate/assessments", CandidateAssessmentRoutes);
app.use("/api/v1/candidate/github", GithubRoutes);
app.use("/api/v1/candidate/cv-builder", CvBuilderRoutes);
app.use("/api/v1/candidate", CandidateProfileRoutes);
app.use("/api/v1/candidate", CandidateSkillRoutes);
app.use("/api/v1/applications", ApplicationRoutes);
app.use("/api/v1/recruiter/company", CompanyRoutes);
app.use("/api/v1/recruiter/jobs", RecruiterJobRoutes);
app.use("/api/v1/recruiter/assessments", RecruiterAssessmentRoutes);
app.use("/api/v1/recruiter", RecruiterApplicationRoutes);
app.use("/api/v1/jobs", JobRoutes);
app.use("/api/v1/notifications", NotificationRoutes);
app.use("/api/v1/email-preferences", EmailPreferenceRoutes);
app.use("/api/v1/payments", PaymentRoutes);
app.use("/api/v1/admin", AdminRoutes);
app.use("/api/v1/chat", ChatRoutes);

// Error Handling Middlewares
app.use(notFound);
app.use(globalErrorHandler);

export default app;