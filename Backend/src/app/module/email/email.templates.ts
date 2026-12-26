import config from "../../config";

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;

export const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const sanitizeEmailUrl = (
  rawUrl: string | null | undefined,
  baseUrl?: string,
): string | null => {
  if (typeof rawUrl !== "string") return null;
  const cleaned = rawUrl.replace(CONTROL_CHARS_RE, "").trim();
  if (!cleaned) return null;

  if (cleaned.startsWith("/")) {
    if (cleaned.startsWith("//") || cleaned.includes("\\")) return null;
    const origin = (baseUrl ?? config.primary_frontend_url).replace(/\/+$/, "");
    try {
      const resolved = new URL(`${origin}${cleaned}`);
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
      return resolved.toString();
    } catch {
      return null;
    }
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
};

const isCloudinaryUrl = (url: string): boolean => {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return hostname === "res.cloudinary.com" || hostname.endsWith(".cloudinary.com");
  } catch {
    return false;
  }
};

const sanitizeSupportEmail = (value?: string): string => {
  const email = (value ?? config.email_support_address).replace(CONTROL_CHARS_RE, "").trim();
  return email || "support@talentgraph.app";
};

const greeting = (name?: string): string => {
  const cleaned = (name ?? "").replace(CONTROL_CHARS_RE, " ").trim();
  return cleaned ? `Hello ${cleaned},` : "Hello,";
};

interface LayoutOptions {
  preheader?: string;
  heading: string;
  bodyHtml: string;
  bodyText: string;
  ctaLabel?: string;
  ctaUrl?: string | null;
  unsubscribeUrl?: string | null;
  footerReason?: string;
  supportEmail?: string;
}

const renderEmailLayout = (opts: LayoutOptions): { html: string; text: string } => {
  const supportEmail = sanitizeSupportEmail(opts.supportEmail);
  const safeCtaUrl = opts.ctaUrl ? sanitizeEmailUrl(opts.ctaUrl) : null;
  const safeUnsubscribeUrl = opts.unsubscribeUrl
    ? sanitizeEmailUrl(opts.unsubscribeUrl)
    : null;
  const footerReason =
    opts.footerReason ??
    "Sent by TalentGraph · Transactional notification for your account activity";

  const ctaHtml =
    opts.ctaLabel && safeCtaUrl
      ? `
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 16px;">
                <tr>
                  <td align="center" bgcolor="#D4621A" style="border-radius:8px; background-color:#D4621A;">
                    <a href="${escapeHtml(safeCtaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; padding:12px 24px; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; font-size:14px; font-weight:600; color:#FFFFFF; text-decoration:none; border-radius:8px;">
                      ${escapeHtml(opts.ctaLabel)}
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px; font-size:12px; line-height:1.5; color:#64748B;">
                If the button does not work, copy and paste this URL into your browser:<br />
                <a href="${escapeHtml(safeCtaUrl)}" style="color:#B94F0B; word-break:break-all;">${escapeHtml(safeCtaUrl)}</a>
              </p>`
      : "";

  const digestFooterHtml = safeUnsubscribeUrl
    ? `
              <p style="margin:8px 0 0; font-size:12px; line-height:1.5; color:#64748B;">
                You opted in to job recommendation digests from TalentGraph.
                <a href="${escapeHtml(safeUnsubscribeUrl)}" style="color:#B94F0B; text-decoration:underline;">Unsubscribe</a>
              </p>`
    : "";

  const preheaderHtml = opts.preheader
    ? `<div style="display:none; max-height:0; overflow:hidden; mso-hide:all; font-size:1px; line-height:1px; color:#F8FAFC;">${escapeHtml(opts.preheader)}</div>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(opts.heading)}</title>
</head>
<body style="margin:0; padding:0; background-color:#F8FAFC; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color:#090D16;">
  ${preheaderHtml}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F8FAFC; padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px; background-color:#FFFFFF; border:1px solid #E2E8F0; border-radius:12px; overflow:hidden;">
          <tr>
            <td style="padding:24px 32px; border-bottom:1px solid #E2E8F0; background-color:#FFFFFF;">
              <span style="font-size:20px; font-weight:800; letter-spacing:-0.02em; color:#090D16;">Talent</span><span style="font-size:20px; font-weight:800; letter-spacing:-0.02em; color:#D4621A;">Graph</span>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 16px; font-size:22px; font-weight:700; line-height:1.3; color:#090D16;">
                ${escapeHtml(opts.heading)}
              </h1>
              ${opts.bodyHtml}
              ${ctaHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px; border-top:1px solid #E2E8F0; background-color:#F8FAFC;">
              <p style="margin:0; font-size:12px; line-height:1.5; color:#64748B;">
                ${escapeHtml(footerReason)}
              </p>
              <p style="margin:4px 0 0; font-size:12px; line-height:1.5; color:#64748B;">
                Need help? Contact <a href="mailto:${escapeHtml(supportEmail)}" style="color:#475569; text-decoration:underline;">${escapeHtml(supportEmail)}</a>
              </p>
              ${digestFooterHtml}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textParts: string[] = [
    opts.heading,
    "",
    opts.bodyText,
  ];
  if (opts.ctaLabel && safeCtaUrl) {
    textParts.push("", `${opts.ctaLabel}: ${safeCtaUrl}`);
  }
  textParts.push("", "---", footerReason, `Support: ${supportEmail}`);
  if (safeUnsubscribeUrl) {
    textParts.push(
      "You opted in to job recommendation digests from TalentGraph.",
      `Unsubscribe: ${safeUnsubscribeUrl}`,
    );
  }

  return { html, text: textParts.join("\n") };
};

const paragraph = (contentHtml: string): string =>
  `<p style="margin:0 0 14px; font-size:15px; line-height:1.6; color:#334155;">${contentHtml}</p>`;

const detailRow = (label: string, value: string): string =>
  `<tr>
    <td style="padding:8px 12px 8px 0; font-size:13px; color:#64748B; vertical-align:top; white-space:nowrap;">${escapeHtml(label)}</td>
    <td style="padding:8px 0; font-size:13px; font-weight:600; color:#090D16; vertical-align:top;">${escapeHtml(value)}</td>
  </tr>`;

// #1 — Email Verification / Welcome
export interface EmailVerificationTemplateInput {
  recipientName: string;
  verifyUrl?: string | null;
  expiryHours?: number;
  dashboardUrl?: string | null;
}

export const buildEmailVerificationTemplate = (
  input: EmailVerificationTemplateInput,
): EmailContent => {
  const greet = greeting(input.recipientName);
  if (input.verifyUrl) {
    const expiryHours = input.expiryHours ?? 24;
    const { html, text } = renderEmailLayout({
      preheader: "Confirm your email address to get started with TalentGraph.",
      heading: "Verify your email address",
      bodyHtml:
        paragraph(escapeHtml(greet)) +
        paragraph(
          "Welcome to TalentGraph. Please confirm your email address to complete your account setup.",
        ) +
        paragraph(
          `This verification link expires in <strong>${escapeHtml(String(expiryHours))} ${expiryHours === 1 ? "hour" : "hours"}</strong>.`,
        ),
      bodyText: [
        greet,
        "",
        "Welcome to TalentGraph. Please confirm your email address to complete your account setup.",
        `This verification link expires in ${expiryHours} ${expiryHours === 1 ? "hour" : "hours"}.`,
      ].join("\n"),
      ctaLabel: "Verify Email",
      ctaUrl: input.verifyUrl,
    });
    return { subject: "Verify your TalentGraph email", html, text };
  }

  const targetUrl = input.dashboardUrl ?? "/candidate/dashboard";
  const { html, text } = renderEmailLayout({
    preheader: "Your TalentGraph account is ready.",
    heading: "Welcome to TalentGraph",
    bodyHtml:
      paragraph(escapeHtml(greet)) +
      paragraph(
        "Your TalentGraph account is now active. You can manage your profile, track applications, and review verified skill evidence from your dashboard.",
      ),
    bodyText: [
      greet,
      "",
      "Your TalentGraph account is now active. You can manage your profile, track applications, and review verified skill evidence from your dashboard.",
    ].join("\n"),
    ctaLabel: "Open Dashboard",
    ctaUrl: targetUrl,
  });
  return { subject: "Welcome to TalentGraph", html, text };
};

// #2 — Password Reset
export interface PasswordResetTemplateInput {
  recipientName: string;
  otp?: string;
  resetUrl?: string | null;
  expiryMinutes: number;
}

export const buildPasswordResetTemplate = (
  input: PasswordResetTemplateInput,
): EmailContent => {
  const greet = greeting(input.recipientName);
  const mins = Math.max(1, Math.round(input.expiryMinutes));
  const otpBlock = input.otp
    ? `<div style="margin:20px 0; padding:16px; background-color:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; text-align:center;">
         <div style="font-size:12px; font-weight:600; text-transform:uppercase; letter-spacing:0.06em; color:#64748B; margin-bottom:8px;">One-Time Password</div>
         <div style="font-size:28px; font-weight:800; letter-spacing:6px; color:#090D16; font-family:ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;">${escapeHtml(input.otp)}</div>
       </div>`
    : "";

  const bodyTextLines = [
    greet,
    "",
    "We received a request to reset the password for your TalentGraph account.",
  ];
  if (input.otp) {
    bodyTextLines.push(`Your password reset code (OTP): ${input.otp}`);
  }
  bodyTextLines.push(
    `This ${input.otp ? "code" : "link"} expires in ${mins} ${mins === 1 ? "minute" : "minutes"}.`,
    "",
    "If you did not request a password reset, you can safely ignore this email.",
  );

  const { html, text } = renderEmailLayout({
    preheader: `Your TalentGraph password reset request expires in ${mins} minutes.`,
    heading: "Reset your password",
    bodyHtml:
      paragraph(escapeHtml(greet)) +
      paragraph(
        "We received a request to reset the password for your TalentGraph account.",
      ) +
      otpBlock +
      paragraph(
        `This ${input.otp ? "code" : "link"} expires in <strong>${escapeHtml(String(mins))} ${mins === 1 ? "minute" : "minutes"}</strong>.`,
      ) +
      paragraph(
        "If you did not request a password reset, you can safely ignore this email.",
      ),
    bodyText: bodyTextLines.join("\n"),
    ctaLabel: "Reset Password",
    ctaUrl: input.resetUrl ?? "/reset-password",
  });

  return { subject: "Reset your TalentGraph password", html, text };
};

// #3 — Application Received
export interface ApplicationReceivedTemplateInput {
  recipientName: string;
  jobTitle: string;
  companyName: string;
  hasAssessment: boolean;
  ctaLabel?: string;
  targetUrl: string;
}

export const buildApplicationReceivedTemplate = (
  input: ApplicationReceivedTemplateInput,
): EmailContent => {
  const greet = greeting(input.recipientName);
  const ctaLabel =
    input.ctaLabel ??
    (input.hasAssessment ? "Open Assessment Center" : "View Application");
  const nextStepHtml = input.hasAssessment
    ? paragraph(
        "This role requires a timed assessment. Open your Assessment Center to review the schedule and instructions when you are ready.",
      )
    : paragraph(
        "The hiring team will review your application and verified skill evidence. You can track your status anytime from your applications page.",
      );
  const nextStepText = input.hasAssessment
    ? "This role requires a timed assessment. Open your Assessment Center to review the schedule and instructions when you are ready."
    : "The hiring team will review your application and verified skill evidence. You can track your status anytime from your applications page.";

  const { html, text } = renderEmailLayout({
    preheader: `Application received for ${input.jobTitle} at ${input.companyName}.`,
    heading: "Application received",
    bodyHtml:
      paragraph(escapeHtml(greet)) +
      paragraph(
        `We have received your application for <strong>${escapeHtml(input.jobTitle)}</strong> at <strong>${escapeHtml(input.companyName)}</strong>.`,
      ) +
      nextStepHtml,
    bodyText: [
      greet,
      "",
      `We have received your application for ${input.jobTitle} at ${input.companyName}.`,
      "",
      nextStepText,
    ].join("\n"),
    ctaLabel,
    ctaUrl: input.targetUrl,
  });

  return {
    subject: `Application received: ${input.jobTitle}`,
    html,
    text,
  };
};

// #4 — Assessment Ready / Action Required
export interface AssessmentReadyTemplateInput {
  recipientName: string;
  assessmentTitle: string;
  jobTitle: string;
  companyName: string;
  durationMinutes: number;
  deadlineText?: string | null;
  assessmentUrl: string;
}

export const buildAssessmentReadyTemplate = (
  input: AssessmentReadyTemplateInput,
): EmailContent => {
  const greet = greeting(input.recipientName);
  const durationLabel = `${Math.max(1, Math.round(input.durationMinutes))} min`;
  const rows =
    detailRow("Assessment", input.assessmentTitle) +
    detailRow("Role", input.jobTitle) +
    detailRow("Company", input.companyName) +
    detailRow("Duration", durationLabel) +
    (input.deadlineText ? detailRow("Schedule", input.deadlineText) : "");

  const textDetails = [
    `Assessment: ${input.assessmentTitle}`,
    `Role: ${input.jobTitle}`,
    `Company: ${input.companyName}`,
    `Duration: ${durationLabel}`,
    ...(input.deadlineText ? [`Schedule: ${input.deadlineText}`] : []),
  ];

  const { html, text } = renderEmailLayout({
    preheader: `Your assessment for ${input.jobTitle} at ${input.companyName} is ready.`,
    heading: "Assessment ready",
    bodyHtml:
      paragraph(escapeHtml(greet)) +
      paragraph(
        `Your required assessment for <strong>${escapeHtml(input.jobTitle)}</strong> at <strong>${escapeHtml(input.companyName)}</strong> is ready.`,
      ) +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0; padding:14px 16px; background-color:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px;">
        ${rows}
      </table>` +
      paragraph(
        "Please make sure you have a stable connection and quiet environment before starting, as each assessment allows a single attempt.",
      ),
    bodyText: [
      greet,
      "",
      `Your required assessment for ${input.jobTitle} at ${input.companyName} is ready.`,
      "",
      ...textDetails,
      "",
      "Please make sure you have a stable connection and quiet environment before starting, as each assessment allows a single attempt.",
    ].join("\n"),
    ctaLabel: "Open Assessment Center",
    ctaUrl: input.assessmentUrl,
  });

  return {
    subject: `Assessment ready: ${input.jobTitle}`,
    html,
    text,
  };
};

// #5 — Assessment Results & Percentiles Ready (NO raw scores or integrity flags)
export interface AssessmentResultsReadyTemplateInput {
  recipientName: string;
  jobTitle: string;
  companyName: string;
  resultsUrl: string;
}

export const buildAssessmentResultsReadyTemplate = (
  input: AssessmentResultsReadyTemplateInput,
): EmailContent => {
  const greet = greeting(input.recipientName);
  const { html, text } = renderEmailLayout({
    preheader: `Your published assessment results for ${input.jobTitle} are available.`,
    heading: "Your assessment results are ready",
    bodyHtml:
      paragraph(escapeHtml(greet)) +
      paragraph(
        `The hiring team at <strong>${escapeHtml(input.companyName)}</strong> has published your assessment results and anonymized percentile standing for <strong>${escapeHtml(input.jobTitle)}</strong>.`,
      ) +
      paragraph(
        "Sign in to your TalentGraph account to view your published results securely.",
      ),
    bodyText: [
      greet,
      "",
      `The hiring team at ${input.companyName} has published your assessment results and anonymized percentile standing for ${input.jobTitle}.`,
      "",
      "Sign in to your TalentGraph account to view your published results securely.",
    ].join("\n"),
    ctaLabel: "View Published Results",
    ctaUrl: input.resultsUrl,
  });

  return {
    subject: `Assessment results ready: ${input.jobTitle}`,
    html,
    text,
  };
};

// #6 — Application Status Update
export interface ApplicationStatusUpdateTemplateInput {
  recipientName: string;
  jobTitle: string;
  companyName: string;
  status: string;
  targetUrl: string;
  browseJobsUrl?: string | null;
}

export const buildApplicationStatusUpdateTemplate = (
  input: ApplicationStatusUpdateTemplateInput,
): EmailContent => {
  const greet = greeting(input.recipientName);
  const normalizedStatus = input.status.trim().toUpperCase();
  const isRejection =
    normalizedStatus === "REJECTED" || normalizedStatus === "NOT_SELECTED";

  if (isRejection) {
    const browseUrl = input.browseJobsUrl ?? "/candidate/jobs";
    const { html, text } = renderEmailLayout({
      preheader: `An update regarding your application for ${input.jobTitle}.`,
      heading: "Update on your application",
      bodyHtml:
        paragraph(escapeHtml(greet)) +
        paragraph(
          `Thank you for taking the time to apply for <strong>${escapeHtml(input.jobTitle)}</strong> at <strong>${escapeHtml(input.companyName)}</strong>. After reviewing applications for this role, the team has decided not to move forward with your candidacy at this stage.`,
        ) +
        paragraph(
          "We appreciate your interest and encourage you to explore other open roles that match your verified skills on TalentGraph.",
        ),
      bodyText: [
        greet,
        "",
        `Thank you for taking the time to apply for ${input.jobTitle} at ${input.companyName}. After reviewing applications for this role, the team has decided not to move forward with your candidacy at this stage.`,
        "",
        "We appreciate your interest and encourage you to explore other open roles that match your verified skills on TalentGraph.",
      ].join("\n"),
      ctaLabel: "Browse Open Roles",
      ctaUrl: browseUrl,
    });

    return {
      subject: `Application update: ${input.jobTitle}`,
      html,
      text,
    };
  }

  const labelMap: Record<string, string> = {
    SHORTLISTED: "Shortlisted",
    INTERVIEW: "Interview",
    INTERVIEW_SCHEDULED: "Interview Scheduled",
    OFFERED: "Offer Extended",
    HIRED: "Hired",
  };
  const statusLabel = labelMap[normalizedStatus] ?? input.status;

  const { html, text } = renderEmailLayout({
    preheader: `Your application for ${input.jobTitle} moved to ${statusLabel}.`,
    heading: `Application moved to ${statusLabel}`,
    bodyHtml:
      paragraph(escapeHtml(greet)) +
      paragraph(
        `Good news: your application for <strong>${escapeHtml(input.jobTitle)}</strong> at <strong>${escapeHtml(input.companyName)}</strong> has been updated to <strong>${escapeHtml(statusLabel)}</strong>.`,
      ) +
      paragraph(
        "Visit your applications dashboard to review the latest status and next steps.",
      ),
    bodyText: [
      greet,
      "",
      `Good news: your application for ${input.jobTitle} at ${input.companyName} has been updated to ${statusLabel}.`,
      "",
      "Visit your applications dashboard to review the latest status and next steps.",
    ].join("\n"),
    ctaLabel: "View Application",
    ctaUrl: input.targetUrl,
  });

  return {
    subject: `Application update (${statusLabel}): ${input.jobTitle}`,
    html,
    text,
  };
};

// #7 — Payment Confirmed / Receipt
export interface PaymentReceiptTemplateInput {
  recipientName: string;
  planName: string;
  invoiceNumber: string;
  amountFormatted: string;
  validUntilText?: string | null;
  invoiceUrl: string;
  hasPdfAttachment?: boolean;
}

export const buildPaymentReceiptTemplate = (
  input: PaymentReceiptTemplateInput,
): EmailContent => {
  const greet = greeting(input.recipientName);
  const candidateSafeUrl = sanitizeEmailUrl(input.invoiceUrl);
  const safeInvoiceUrl =
    candidateSafeUrl && !isCloudinaryUrl(candidateSafeUrl)
      ? candidateSafeUrl
      : sanitizeEmailUrl("/candidate/subscription");

  const rows =
    detailRow("Plan", input.planName) +
    detailRow("Invoice Number", input.invoiceNumber) +
    detailRow("Amount Paid", input.amountFormatted) +
    (input.validUntilText ? detailRow("Valid Until", input.validUntilText) : "");

  const textDetails = [
    `Plan: ${input.planName}`,
    `Invoice Number: ${input.invoiceNumber}`,
    `Amount Paid: ${input.amountFormatted}`,
    ...(input.validUntilText ? [`Valid Until: ${input.validUntilText}`] : []),
  ];

  const attachmentNote = input.hasPdfAttachment
    ? "A copy of your PDF receipt is attached to this email. You can also download it anytime from your billing page."
    : "You can view and download your PDF receipt anytime from your billing page.";

  const { html, text } = renderEmailLayout({
    preheader: `Payment confirmed for ${input.planName} (${input.invoiceNumber}).`,
    heading: "Payment receipt",
    bodyHtml:
      paragraph(escapeHtml(greet)) +
      paragraph(
        `Thank you for your payment. Your <strong>${escapeHtml(input.planName)}</strong> plan is now active.`,
      ) +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0; padding:14px 16px; background-color:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px;">
        ${rows}
      </table>` +
      paragraph(escapeHtml(attachmentNote)),
    bodyText: [
      greet,
      "",
      `Thank you for your payment. Your ${input.planName} plan is now active.`,
      "",
      ...textDetails,
      "",
      attachmentNote,
    ].join("\n"),
    ctaLabel: "View Billing & Invoice",
    ctaUrl: safeInvoiceUrl,
  });

  return {
    subject: `Payment receipt: ${input.invoiceNumber}`,
    html,
    text,
  };
};

// #8 — Subscription Expiring Soon
export interface SubscriptionExpiringSoonTemplateInput {
  recipientName: string;
  planName: string;
  daysLeft: number;
  expiryDateText: string;
  subscriptionUrl: string;
}

export const buildSubscriptionExpiringSoonTemplate = (
  input: SubscriptionExpiringSoonTemplateInput,
): EmailContent => {
  const greet = greeting(input.recipientName);
  const days = Math.max(0, Math.round(input.daysLeft));
  const daysPhrase = days === 1 ? "1 day" : `${days} days`;

  const { html, text } = renderEmailLayout({
    preheader: `Your ${input.planName} subscription expires in ${daysPhrase}.`,
    heading: "Subscription expiring soon",
    bodyHtml:
      paragraph(escapeHtml(greet)) +
      paragraph(
        `Your <strong>${escapeHtml(input.planName)}</strong> subscription is scheduled to expire in <strong>${escapeHtml(daysPhrase)}</strong> (${escapeHtml(input.expiryDateText)}).`,
      ) +
      paragraph(
        "Renew before expiry to avoid interruption to your paid plan benefits.",
      ),
    bodyText: [
      greet,
      "",
      `Your ${input.planName} subscription is scheduled to expire in ${daysPhrase} (${input.expiryDateText}).`,
      "",
      "Renew before expiry to avoid interruption to your paid plan benefits.",
    ].join("\n"),
    ctaLabel: "Manage Subscription",
    ctaUrl: input.subscriptionUrl,
  });

  return {
    subject: `Your ${input.planName} plan expires in ${daysPhrase}`,
    html,
    text,
  };
};

// #9 — Opt-In Job-Recommendation Digest
export interface DigestJobItem {
  title: string;
  companyName: string;
  locationOrRemote: string;
  matchedSkills: string[];
  jobUrl: string;
}

export interface JobRecommendationDigestTemplateInput {
  recipientName: string;
  jobs: DigestJobItem[];
  browseUrl: string;
  unsubscribeUrl: string;
}

export const buildJobRecommendationDigestTemplate = (
  input: JobRecommendationDigestTemplateInput,
): EmailContent => {
  const greet = greeting(input.recipientName);
  const cappedJobs = input.jobs.slice(0, 5);

  const jobCardsHtml = cappedJobs
    .map((job) => {
      const safeJobUrl = sanitizeEmailUrl(job.jobUrl);
      const skillsText = job.matchedSkills.filter(Boolean).slice(0, 5).join(", ");
      const titleHtml = safeJobUrl
        ? `<a href="${escapeHtml(safeJobUrl)}" target="_blank" rel="noopener noreferrer" style="color:#090D16; text-decoration:none; font-weight:700;">${escapeHtml(job.title)}</a>`
        : `<span style="color:#090D16; font-weight:700;">${escapeHtml(job.title)}</span>`;

      const viewLinkHtml = safeJobUrl
        ? `<div style="margin-top:6px;"><a href="${escapeHtml(safeJobUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:13px; font-weight:600; color:#D4621A; text-decoration:underline;">View role</a></div>`
        : "";

      return `<tr>
        <td style="padding:14px 16px; border:1px solid #E2E8F0; border-radius:8px; background-color:#FFFFFF;">
          <div style="font-size:15px; line-height:1.4;">${titleHtml}</div>
          <div style="margin-top:4px; font-size:13px; color:#475569;">
            ${escapeHtml(job.companyName)} · ${escapeHtml(job.locationOrRemote)}
          </div>
          ${
            skillsText
              ? `<div style="margin-top:6px; font-size:12px; color:#334155;">Matched skills: <strong>${escapeHtml(skillsText)}</strong></div>`
              : ""
          }
          ${viewLinkHtml}
        </td>
      </tr>
      <tr><td style="height:10px; line-height:10px; font-size:0;">&nbsp;</td></tr>`;
    })
    .join("");

  const jobsText = cappedJobs
    .map((job, idx) => {
      const safeJobUrl = sanitizeEmailUrl(job.jobUrl) ?? "";
      const skills = job.matchedSkills.filter(Boolean).slice(0, 5).join(", ");
      return [
        `${idx + 1}. ${job.title} — ${job.companyName} (${job.locationOrRemote})`,
        ...(skills ? [`   Matched skills: ${skills}`] : []),
        ...(safeJobUrl ? [`   ${safeJobUrl}`] : []),
      ].join("\n");
    })
    .join("\n\n");

  const { html, text } = renderEmailLayout({
    preheader: `${cappedJobs.length} open ${cappedJobs.length === 1 ? "role matches" : "roles match"} your verified skills.`,
    heading: "New roles match your skills",
    bodyHtml:
      paragraph(escapeHtml(greet)) +
      paragraph(
        `Here ${cappedJobs.length === 1 ? "is 1 open role" : `are ${cappedJobs.length} open roles`} on TalentGraph matching your verified skills.`,
      ) +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:12px 0;">
        ${jobCardsHtml}
      </table>`,
    bodyText: [
      greet,
      "",
      `Here ${cappedJobs.length === 1 ? "is 1 open role" : `are ${cappedJobs.length} open roles`} on TalentGraph matching your verified skills:`,
      "",
      jobsText,
    ].join("\n"),
    ctaLabel: "Browse Open Roles",
    ctaUrl: input.browseUrl,
    unsubscribeUrl: input.unsubscribeUrl,
    footerReason: "Sent by TalentGraph · Weekly job recommendation digest",
  });

  return {
    subject: `${cappedJobs.length} new ${cappedJobs.length === 1 ? "role matches" : "roles match"} your skills`,
    html,
    text,
  };
};
