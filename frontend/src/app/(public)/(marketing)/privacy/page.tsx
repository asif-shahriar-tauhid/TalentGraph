import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How TalentGraph collects, processes, and protects candidate and recruiter information.",
};

const sections = [
  {
    id: "collection",
    title: "1. Information we collect",
    body: [
      "When you create an account or sign in, we collect basic profile information such as your name, email address, account role, and OAuth provider identifier (GitHub for candidates; Google or email/password for recruiters).",
      "Candidates who use profile and evidence workflows may also upload a CV, explicitly select GitHub repositories for read-only analysis, submit job applications, and complete timed assessments on the mobile app (including assessment responses and integrity events presented for human review).",
      "Recruiters may provide company and job posting details used to evaluate applications and verify employer workspaces.",
    ],
  },
  {
    id: "usage",
    title: "2. How we use information",
    body: [
      "We process your data to authenticate sessions, construct evidence-grounded SkillGraph profiles tied to inspectable sources, compute deterministic recruiter-configured job match contributions, manage job applications and assessments, and protect the platform with security controls such as rate limiting and session validation.",
      "We do not claim a candidate lacks a skill solely because it is absent from connected evidence, and we do not use candidate payment status to influence SkillGraph evidence or recruiter visibility.",
    ],
  },
  {
    id: "sharing",
    title: "3. Data sharing and peer anonymity",
    body: [
      "Application records and supporting SkillGraph evidence are shared only with the hiring teams for roles you apply to or as required to operate the platform.",
      "Where candidate comparisons are displayed, TalentGraph uses anonymized skill-wise percentiles for the relevant job. Peer identities, private peer scores, and peer-ranking lists are never exposed.",
    ],
  },
  {
    id: "security",
    title: "4. Security, sessions, and OAuth tokens",
    body: [
      "OAuth sign-in requests use single-use, cookie-bound state tokens with expiration checks to prevent cross-site request forgery and replay attacks. Stored OAuth tokens are encrypted, and authentication sessions are managed through server-verified tokens and cookies.",
      "Repository access requested through GitHub is read-only for selected repositories. TalentGraph does not collect private SSH keys or write changes to your repositories.",
    ],
  },
  {
    id: "controls",
    title: "5. Your controls and contact",
    body: [
      "You can update your profile, disconnect GitHub repositories, and manage active sessions from your workspace settings.",
    ],
  },
];

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-[calc(100svh-4rem)] min-w-0 overflow-x-clip bg-[#F8FAFC] px-4 py-10 text-[#090D16] dark:bg-[#0B0C0E] dark:text-[#F5F5F5] sm:px-6 md:py-14 lg:px-8">
      <article className="mx-auto max-w-4xl min-w-0 space-y-8">
        <header className="space-y-3 border-b border-[#E4E4E7] pb-6 dark:border-[#27272A]">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#D4621A] dark:text-[#F97316]">
            Legal
          </p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Privacy Policy
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#52525B] dark:text-[#A1A1AA] sm:text-base">
            This policy describes what information TalentGraph collects, how
            evidence and OAuth data are handled, and what controls are available
            to candidates and recruiters.
          </p>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
            Last updated: December 21, 2026
          </p>
        </header>

        <div className="space-y-5">
          {sections.map((section) => (
            <section
              aria-labelledby={`privacy-${section.id}`}
              className="rounded-xl border border-[#E4E4E7] bg-white p-5 dark:border-[#27272A] dark:bg-[#121417] sm:p-6"
              key={section.id}
            >
              <h2
                className="text-lg font-semibold tracking-tight text-[#090D16] dark:text-[#F5F5F5]"
                id={`privacy-${section.id}`}
              >
                {section.title}
              </h2>
              <div className="mt-3 space-y-3 text-sm leading-relaxed text-[#3F3F46] dark:text-[#D4D4D8]">
                {section.body.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                {section.id === "controls" && (
                  <p>
                    For privacy questions or account data requests, contact{" "}
                    <a
                      className="break-all font-medium text-[#E85D04] underline underline-offset-4 hover:text-[#D4621A] dark:text-[#F97316]"
                      href="mailto:team@talentgraph.io"
                    >
                      team@talentgraph.io
                    </a>
                    .
                  </p>
                )}
              </div>
            </section>
          ))}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E4E4E7] pt-6 text-sm dark:border-[#27272A]">
          <div className="flex flex-wrap items-center gap-4">
            <Link
              className="font-medium text-[#E85D04] underline underline-offset-4 hover:text-[#D4621A] dark:text-[#F97316]"
              href="/terms"
            >
              Read Terms of Service
            </Link>
            <Link
              className="font-medium text-[#090D16] underline underline-offset-4 hover:text-[#E85D04] dark:text-[#F5F5F5] dark:hover:text-[#F97316]"
              href="/register"
            >
              Back to registration
            </Link>
          </div>
          <Link
            className="text-xs text-[#52525B] hover:text-[#090D16] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
            href="/login"
          >
            Already have an account? Sign in
          </Link>
        </footer>
      </article>
    </div>
  );
}
