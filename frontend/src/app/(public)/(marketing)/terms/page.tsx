import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Terms governing candidate and recruiter use of the TalentGraph evidence-based technical recruitment platform.",
};

const sections = [
  {
    id: "overview",
    title: "1. Platform overview and acceptance",
    body: [
      "TalentGraph is an evidence-based technical recruitment platform connecting candidate CVs, explicitly selected GitHub repositories, and structured technical assessments to support human hiring decisions.",
      "By creating an account, connecting an OAuth provider, or accessing TalentGraph workspaces, you agree to these Terms of Service and our Privacy Policy.",
    ],
  },
  {
    id: "accounts",
    title: "2. Accounts, roles, and company verification",
    body: [
      "Candidates authenticate on TalentGraph using GitHub OAuth. Recruiters may authenticate using Google OAuth on the web app or with a business email and password. Administrative access is restricted and is not open to public registration.",
      "Creating a recruiter account does not automatically verify a company or authorize job publishing. Company legitimacy and recruiter affiliation must be verified before publishing jobs.",
      "You are responsible for maintaining accurate account details and protecting access to the identity providers connected to your account.",
    ],
  },
  {
    id: "repositories",
    title: "3. Explicit read-only repository permissions",
    body: [
      "Repository analysis is configured separately and explicitly for repositories you choose to connect. TalentGraph uses read-only access for analysis and does not request private SSH keys or perform write operations on your repositories.",
      "You may manage or disconnect connected repositories from your account settings. Analysis signals reflect only the connected sources available at the time of inspection.",
    ],
  },
  {
    id: "decisions",
    title: "4. Assessments, evidence, and human hiring decisions",
    body: [
      "Evidence indicators, SkillGraph entries, matching contributions, and assessment integrity events are informational aids intended for human review. Automated signals do not make final hiring decisions and do not determine whether a candidate lacks a skill outside connected evidence.",
      "Recruiters remain solely responsible for evaluating applicants fairly and complying with applicable employment and privacy laws when making hiring decisions.",
      "Timed assessments are delivered through the candidate mobile app. Candidates must complete assessments independently in accordance with the instructions presented before starting.",
    ],
  },
  {
    id: "acceptable-use",
    title: "5. Acceptable use and account enforcement",
    body: [
      "You agree not to misrepresent your identity or company affiliation, attempt unauthorized access to other users' workspaces or tokens, submit malicious content, abuse API rate limits, or interfere with assessment integrity.",
      "Accounts that violate these terms may be suspended or blocked to protect platform integrity and other users.",
    ],
  },
  {
    id: "contact",
    title: "6. Updates and contact",
    body: [
      "We may update these terms as TalentGraph evolves. Continued use of the platform after updates take effect constitutes acceptance of the revised terms.",
    ],
  },
];

export default function TermsOfServicePage() {
  return (
    <div className="min-h-[calc(100svh-4rem)] min-w-0 overflow-x-clip bg-[#F8FAFC] px-4 py-10 text-[#090D16] dark:bg-[#0B0C0E] dark:text-[#F5F5F5] sm:px-6 md:py-14 lg:px-8">
      <article className="mx-auto max-w-4xl min-w-0 space-y-8">
        <header className="space-y-3 border-b border-[#E4E4E7] pb-6 dark:border-[#27272A]">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#D4621A] dark:text-[#F97316]">
            Legal
          </p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Terms of Service
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#52525B] dark:text-[#A1A1AA] sm:text-base">
            These terms explain how candidates and recruiters may use
            TalentGraph, how read-only repository consent works, and how
            evidence supports human hiring judgment.
          </p>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
            Last updated: December 21, 2026
          </p>
        </header>

        <div className="space-y-5">
          {sections.map((section) => (
            <section
              aria-labelledby={`terms-${section.id}`}
              className="rounded-xl border border-[#E4E4E7] bg-white p-5 dark:border-[#27272A] dark:bg-[#121417] sm:p-6"
              key={section.id}
            >
              <h2
                className="text-lg font-semibold tracking-tight text-[#090D16] dark:text-[#F5F5F5]"
                id={`terms-${section.id}`}
              >
                {section.title}
              </h2>
              <div className="mt-3 space-y-3 text-sm leading-relaxed text-[#3F3F46] dark:text-[#D4D4D8]">
                {section.body.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                {section.id === "contact" && (
                  <p>
                    Questions about these terms can be sent to{" "}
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
              href="/privacy"
            >
              Read Privacy Policy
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
