"use client";

import { isValidHttpUrl } from "@/lib/cvBuilder";
import type { CvDraft, CvHeaderLink } from "@/types";

export interface CvA4PreviewProps {
  draft: CvDraft;
}

function formatDateRange(
  startDate?: string,
  endDate?: string,
  current?: boolean,
): string {
  const start = (startDate ?? "").trim();
  const end = current ? "Present" : (endDate ?? "").trim();
  if (start && end) return `${start} - ${end}`;
  if (start) return start;
  if (end) return end;
  return "";
}

function InlineLinks({ links }: { links: CvHeaderLink[] }) {
  const safeLinks = links
    .filter((link) => isValidHttpUrl(link.url))
    .map((link) => ({
      label: link.label.trim() || link.url.trim(),
      url: link.url.trim(),
    }))
    .filter((link) => link.label.length > 0 && link.url.length > 0);

  if (safeLinks.length === 0) return null;

  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-4 text-slate-600">
      {safeLinks.map((link, idx) => (
        <span key={`${link.url}-${idx}`} className="inline-flex items-center">
          {idx > 0 && (
            <span aria-hidden="true" className="mr-1.5 text-slate-400">
              |
            </span>
          )}
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-blue-700 underline underline-offset-2 hover:text-blue-900"
          >
            {link.label}
          </a>
        </span>
      ))}
    </p>
  );
}

function SectionHeading({ title }: { title: string }) {
  return (
    <h3 className="mb-1.5 border-b border-slate-300 pb-0.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-900">
      {title}
    </h3>
  );
}

/**
 * Crisp, strictly score-free single-column white A4 ATS resume preview.
 * Always renders light paper styling even in dark mode so it accurately
 * previews the exported PDF/DOCX document.
 */
export function CvA4Preview({ draft }: CvA4PreviewProps) {
  const fullName = draft.header.fullName.trim() || "Candidate Name";
  const headline = (draft.header.headline ?? "").trim();
  const contactParts = [
    (draft.header.phone ?? "").trim(),
    draft.header.email.trim(),
    (draft.header.location ?? "").trim(),
  ].filter(Boolean);

  const safeHeaderLinks = draft.header.links
    .filter((link) => isValidHttpUrl(link.url))
    .map((link) => ({
      label: link.label.trim() || link.url.trim(),
      url: link.url.trim(),
    }))
    .filter((link) => link.label.length > 0 && link.url.length > 0);

  const summary = draft.summary.trim();

  const skillGroups = draft.skillGroups
    .map((group) => ({
      category: group.category.trim() || "Skills",
      skills: group.skills.map((skill) => skill.trim()).filter(Boolean),
    }))
    .filter((group) => group.skills.length > 0);

  const experience = draft.experience.filter(
    (exp) => exp.company.trim() || exp.role.trim() || exp.bullets.length > 0,
  );

  const projects = draft.projects.filter(
    (proj) =>
      proj.name.trim() ||
      Boolean(proj.description?.trim()) ||
      proj.techStack.length > 0 ||
      proj.highlights.length > 0,
  );

  const education = draft.education.filter(
    (edu) => edu.institution.trim() || edu.degree?.trim() || edu.result?.trim(),
  );

  const achievements = draft.achievements.filter((ach) => ach.title.trim());

  const languages = (draft.languages ?? [])
    .map((item) => ({
      language: item.language.trim(),
      proficiency: (item.proficiency ?? "").trim(),
    }))
    .filter((item) => item.language.length > 0);

  const safeExtraLinks = draft.extraLinks.filter((link) =>
    isValidHttpUrl(link.url),
  );

  const hasHeaderBar = contactParts.length > 0 || safeHeaderLinks.length > 0;

  return (
    <article
      aria-label="Live A4 ATS CV Preview"
      className="mx-auto w-full max-w-[794px] min-w-0 rounded-md border border-slate-200 bg-white p-5 font-sans text-slate-900 shadow-sm sm:p-8 lg:p-10"
    >
      {/* 1. Header (clean, compact, ATS-safe — no heavy border or box) */}
      <header className="pb-1">
        <h2 className="break-words text-xl font-bold uppercase tracking-wide text-slate-900 sm:text-2xl">
          {fullName}
        </h2>
        {headline && (
          <p className="mt-0.5 break-words text-[13px] font-semibold text-slate-700">
            {headline}
          </p>
        )}
        {hasHeaderBar && (
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 break-words text-[11.5px] leading-4 text-slate-700">
            {contactParts.map((part, idx) => (
              <span key={`contact-${idx}`} className="inline-flex items-center">
                {idx > 0 && (
                  <span aria-hidden="true" className="mr-1.5 text-slate-400">
                    |
                  </span>
                )}
                <span>{part}</span>
              </span>
            ))}
            {safeHeaderLinks.map((link, idx) => (
              <span
                key={`${link.url}-${idx}`}
                className="inline-flex items-center"
              >
                {(contactParts.length > 0 || idx > 0) && (
                  <span aria-hidden="true" className="mr-1.5 text-slate-400">
                    |
                  </span>
                )}
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-blue-700 underline underline-offset-2 hover:text-blue-900"
                >
                  {link.label}
                </a>
              </span>
            ))}
          </p>
        )}
      </header>

      <div className="mt-3.5 space-y-3.5">
        {/* 2. Professional Summary */}
        {summary && (
          <section>
            <SectionHeading title="Professional Summary" />
            <p className="whitespace-pre-line break-words text-[11.5px] leading-[1.45] text-slate-800">
              {summary}
            </p>
          </section>
        )}

        {/* 3. Skills (strictly score-free) */}
        {skillGroups.length > 0 && (
          <section>
            <SectionHeading title="Skills" />
            <div className="space-y-0.5">
              {skillGroups.map((group, idx) => (
                <p
                  key={`${group.category}-${idx}`}
                  className="break-words text-[11.5px] leading-[1.45] text-slate-800"
                >
                  <span className="font-bold text-slate-900">
                    {group.category}:{" "}
                  </span>
                  {group.skills.join(", ")}
                </p>
              ))}
            </div>
          </section>
        )}

        {/* 4. Work Experience */}
        {experience.length > 0 && (
          <section>
            <SectionHeading title="Work Experience" />
            <div className="space-y-2.5">
              {experience.map((exp, idx) => {
                const role = exp.role.trim();
                const company = exp.company.trim();
                const location = (exp.location ?? "").trim();
                const titleLeft = [role, company].filter(Boolean).join(" — ");
                const fullTitle = location
                  ? `${titleLeft}, ${location}`
                  : titleLeft;
                const dateRange = formatDateRange(
                  exp.startDate,
                  exp.endDate,
                  exp.current,
                );
                const bullets = exp.bullets
                  .map((b) => b.trim())
                  .filter(Boolean);

                return (
                  <div key={`${company}-${role}-${idx}`} className="min-w-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <p className="break-words text-[12px] font-bold text-slate-900">
                        {fullTitle || "Role — Company"}
                      </p>
                      {dateRange && (
                        <span className="shrink-0 text-[11px] text-slate-600">
                          {dateRange}
                        </span>
                      )}
                    </div>
                    {bullets.length > 0 && (
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11.5px] leading-[1.45] text-slate-800">
                        {bullets.map((bullet, bIdx) => (
                          <li key={bIdx} className="break-words">
                            {bullet}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 5. Projects */}
        {projects.length > 0 && (
          <section>
            <SectionHeading title="Projects" />
            <div className="space-y-2.5">
              {projects.map((project, idx) => {
                const projectName = project.name.trim() || "Project";
                const hasDemo = Boolean(
                  project.liveDemoUrl && isValidHttpUrl(project.liveDemoUrl),
                );
                const hasRepo = Boolean(
                  project.repoUrl && isValidHttpUrl(project.repoUrl),
                );
                const hasLinks = hasDemo || hasRepo;
                const techStack = project.techStack
                  .map((t) => t.trim())
                  .filter(Boolean);
                const description = (project.description ?? "").trim();
                const highlights = project.highlights
                  .map((h) => h.trim())
                  .filter(Boolean);

                return (
                  <div key={`${projectName}-${idx}`} className="min-w-0">
                    <p className="break-words text-[12px] font-bold text-slate-900">
                      {projectName}
                    </p>
                    {(hasLinks || techStack.length > 0) && (
                      <p className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 break-words text-[11px] leading-4 text-slate-600">
                        {hasDemo && project.liveDemoUrl && (
                          <a
                            href={project.liveDemoUrl.trim()}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-700 underline underline-offset-2 hover:text-blue-900"
                          >
                            Live Demo
                          </a>
                        )}
                        {hasDemo && hasRepo && (
                          <span aria-hidden="true" className="text-slate-400">
                            |
                          </span>
                        )}
                        {hasRepo && project.repoUrl && (
                          <a
                            href={project.repoUrl.trim()}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-700 underline underline-offset-2 hover:text-blue-900"
                          >
                            GitHub
                          </a>
                        )}
                        {hasLinks && techStack.length > 0 && (
                          <span aria-hidden="true" className="text-slate-400">
                            ·
                          </span>
                        )}
                        {techStack.length > 0 && (
                          <span className="italic text-slate-600">
                            Tech Stack: {techStack.join(", ")}
                          </span>
                        )}
                      </p>
                    )}
                    {description && (
                      <p className="mt-0.5 break-words text-[11.5px] leading-[1.45] text-slate-800">
                        {description}
                      </p>
                    )}
                    {highlights.length > 0 && (
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11.5px] leading-[1.45] text-slate-800">
                        {highlights.map((highlight, hIdx) => (
                          <li key={hIdx} className="break-words">
                            {highlight}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 6. Education */}
        {education.length > 0 && (
          <section>
            <SectionHeading title="Education" />
            <div className="space-y-2">
              {education.map((edu, idx) => {
                const institution = edu.institution.trim() || "Institution";
                const dateRange = formatDateRange(
                  edu.startDate,
                  edu.endDate,
                  edu.current,
                );
                const degreeLine = [
                  (edu.degree ?? "").trim(),
                  (edu.fieldOfStudy ?? "").trim(),
                ]
                  .filter(Boolean)
                  .join(" in ");
                const resultText = (edu.result ?? "").trim();
                const description = (edu.description ?? "").trim();

                return (
                  <div key={`${institution}-${idx}`} className="min-w-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <p className="break-words text-[12px] font-bold text-slate-900">
                        {institution}
                      </p>
                      {dateRange && (
                        <span className="shrink-0 text-[11px] text-slate-600">
                          {dateRange}
                        </span>
                      )}
                    </div>
                    {(degreeLine || resultText) && (
                      <p className="break-words text-[11.5px] leading-[1.4] text-slate-800">
                        {degreeLine && <span>{degreeLine}</span>}
                        {degreeLine && resultText && (
                          <span aria-hidden="true" className="mx-1.5 text-slate-400">
                            |
                          </span>
                        )}
                        {resultText && (
                          <span>
                            <span className="font-bold text-slate-900">
                              Result:{" "}
                            </span>
                            {resultText}
                          </span>
                        )}
                      </p>
                    )}
                    {description && (
                      <p className="mt-0.5 break-words text-[11px] leading-4 text-slate-600">
                        {description}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 7. Achievements & Certifications */}
        {achievements.length > 0 && (
          <section>
            <SectionHeading title="Achievements & Certifications" />
            <div className="space-y-2">
              {achievements.map((ach, idx) => {
                const hasProof = Boolean(
                  ach.proofUrl && isValidHttpUrl(ach.proofUrl),
                );
                const metaParts = [
                  (ach.issuer ?? "").trim(),
                  (ach.date ?? "").trim(),
                ].filter(Boolean);
                const description = (ach.description ?? "").trim();

                return (
                  <div key={`${ach.title}-${idx}`} className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                      <p className="break-words text-[12px] font-bold text-slate-900">
                        {ach.title.trim()}
                      </p>
                      {hasProof && ach.proofUrl && (
                        <>
                          <span aria-hidden="true" className="text-[11px] text-slate-400">
                            |
                          </span>
                          <a
                            href={ach.proofUrl.trim()}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] text-blue-700 underline underline-offset-2 hover:text-blue-900"
                          >
                            View Proof
                          </a>
                        </>
                      )}
                    </div>
                    {metaParts.length > 0 && (
                      <p className="break-words text-[11px] text-slate-600">
                        {metaParts.join(" | ")}
                      </p>
                    )}
                    {description && (
                      <p className="mt-0.5 break-words text-[11.5px] leading-4 text-slate-800">
                        {description}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 8. Languages */}
        {languages.length > 0 && (
          <section>
            <SectionHeading title="Languages" />
            <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 break-words text-[11.5px] leading-[1.45] text-slate-800">
              {languages.map((item, idx) => (
                <span
                  key={`${item.language}-${idx}`}
                  className="inline-flex items-baseline"
                >
                  {idx > 0 && (
                    <span aria-hidden="true" className="mr-1.5 text-slate-400">
                      |
                    </span>
                  )}
                  <span className="font-bold text-slate-900">
                    {item.proficiency ? `${item.language}:` : item.language}
                  </span>
                  {item.proficiency && (
                    <span className="ml-1">{item.proficiency}</span>
                  )}
                </span>
              ))}
            </p>
          </section>
        )}

        {/* 9. Additional Links */}
        {safeExtraLinks.length > 0 && (
          <section>
            <SectionHeading title="Additional Links" />
            <InlineLinks links={safeExtraLinks} />
          </section>
        )}
      </div>
    </article>
  );
}
