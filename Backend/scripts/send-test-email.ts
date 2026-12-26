/**
 * Standalone CLI helper for previewing / sending a single transactional or digest email.
 * Usage:
 *   npx tsx scripts/send-test-email.ts --to=you@example.com --template=application_received
 *
 * Available templates:
 *   email_verification | password_reset | application_received | assessment_ready |
 *   assessment_results_ready | application_status_update | application_rejected |
 *   payment_receipt | subscription_expiring_soon | job_recommendation_digest
 */
import "../src/app/config";
import { transporter } from "../src/app/lib/nodemailer";
import config from "../src/app/config";
import {
  buildApplicationReceivedTemplate,
  buildApplicationStatusUpdateTemplate,
  buildAssessmentReadyTemplate,
  buildAssessmentResultsReadyTemplate,
  buildEmailVerificationTemplate,
  buildJobRecommendationDigestTemplate,
  buildPasswordResetTemplate,
  buildPaymentReceiptTemplate,
  buildSubscriptionExpiringSoonTemplate,
} from "../src/app/module/email/email.templates";

const args = process.argv.slice(2);
const readArg = (name: string): string => {
  const prefix = `--${name}=`;
  const match = args.find((a) => a.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() : "";
};

const to = readArg("to");
const template = readArg("template") || "application_received";

if (!to) {
  console.error("Usage: npx tsx scripts/send-test-email.ts --to=you@example.com --template=<name>");
  process.exit(1);
}

const buildSample = (name: string) => {
  switch (name) {
    case "email_verification":
      return buildEmailVerificationTemplate({
        recipientName: "Alex Developer",
        verifyUrl: "/verify-email?token=sample",
        expiryHours: 24,
      });
    case "password_reset":
      return buildPasswordResetTemplate({
        recipientName: "Alex Developer",
        otp: "482913",
        resetUrl: "/reset-password",
        expiryMinutes: 5,
      });
    case "application_received":
      return buildApplicationReceivedTemplate({
        recipientName: "Alex Developer",
        jobTitle: "Senior Backend Engineer",
        companyName: "Acme Corp",
        hasAssessment: true,
        targetUrl: "/candidate/assessments",
      });
    case "assessment_ready":
      return buildAssessmentReadyTemplate({
        recipientName: "Alex Developer",
        assessmentTitle: "Distributed Systems Assessment",
        jobTitle: "Senior Backend Engineer",
        companyName: "Acme Corp",
        durationMinutes: 45,
        deadlineText: "Dec 30, 2026, 18:00 UTC",
        assessmentUrl: "/candidate/assessments",
      });
    case "assessment_results_ready":
      return buildAssessmentResultsReadyTemplate({
        recipientName: "Alex Developer",
        jobTitle: "Senior Backend Engineer",
        companyName: "Acme Corp",
        resultsUrl: "/candidate/assessments",
      });
    case "application_status_update":
      return buildApplicationStatusUpdateTemplate({
        recipientName: "Alex Developer",
        jobTitle: "Senior Backend Engineer",
        companyName: "Acme Corp",
        status: "SHORTLISTED",
        targetUrl: "/candidate/applications",
      });
    case "application_rejected":
      return buildApplicationStatusUpdateTemplate({
        recipientName: "Alex Developer",
        jobTitle: "Senior Backend Engineer",
        companyName: "Acme Corp",
        status: "REJECTED",
        targetUrl: "/candidate/applications",
        browseJobsUrl: "/candidate/jobs",
      });
    case "payment_receipt":
      return buildPaymentReceiptTemplate({
        recipientName: "Alex Developer",
        planName: "Candidate Premium",
        invoiceNumber: "TG-SAMPLE-001",
        amountFormatted: "BDT 299.00",
        validUntilText: "Jan 26, 2027",
        invoiceUrl: "/candidate/subscription",
      });
    case "subscription_expiring_soon":
      return buildSubscriptionExpiringSoonTemplate({
        recipientName: "Alex Developer",
        planName: "Candidate Premium",
        daysLeft: 3,
        expiryDateText: "Dec 29, 2026",
        subscriptionUrl: "/candidate/subscription",
      });
    case "job_recommendation_digest":
      return buildJobRecommendationDigestTemplate({
        recipientName: "Alex Developer",
        jobs: [
          {
            title: "Senior TypeScript Backend Engineer",
            companyName: "Acme Corp",
            locationOrRemote: "REMOTE",
            matchedSkills: ["TypeScript", "PostgreSQL", "Node.js"],
            jobUrl: "/candidate/jobs/sample-1",
          },
          {
            title: "Platform Engineer",
            companyName: "Northwind Labs",
            locationOrRemote: "HYBRID · Dhaka",
            matchedSkills: ["Docker", "Redis"],
            jobUrl: "/candidate/jobs/sample-2",
          },
        ],
        browseUrl: "/candidate/jobs",
        unsubscribeUrl: "/api/v1/email-preferences/unsubscribe?token=sample-token",
      });
    default:
      throw new Error(`Unknown template "${name}".`);
  }
};

const run = async () => {
  if (!config.smtp_user || !config.smtp_password) {
    console.error("SMTP credentials are not configured in environment.");
    process.exit(1);
  }
  const content = buildSample(template);
  await transporter.sendMail({
    from: config.email_from,
    to,
    subject: `[TEST] ${content.subject}`,
    html: content.html,
    text: content.text,
  });
  console.log(`Sent test email template="${template}" successfully.`);
};

run().catch((err) => {
  const code = (err as { code?: string; name?: string })?.code ?? "ERROR";
  console.error(`Failed to send test email (code=${code}).`);
  process.exit(1);
});
