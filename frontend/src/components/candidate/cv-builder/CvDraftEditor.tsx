"use client";

import {
  ChevronDown,
  ChevronUp,
  Info,
  Plus,
  Trash2,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { normalizeOptionalHttpUrl } from "@/lib/cvBuilder";
import type {
  CvAchievementItem,
  CvDraft,
  CvEducationItem,
  CvExperienceItem,
  CvExtraLinkInput,
  CvHeaderLink,
  CvLanguageItem,
  CvProjectItem,
  CvSkillGroup,
} from "@/types";

export interface CvDraftEditorProps {
  draft: CvDraft;
  onChange: (next: CvDraft) => void;
}

type EditorSectionKey =
  | "header"
  | "summary"
  | "skills"
  | "experience"
  | "projects"
  | "education"
  | "achievements"
  | "languages"
  | "extraLinks";

const inputClass =
  "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-[#090D16] outline-none placeholder:text-slate-500 focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-[#F97316]";
const textareaClass = `${inputClass} min-h-[76px] resize-y`;
const labelClass =
  "mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300";
const itemCardClass =
  "min-w-0 space-y-2.5 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#0B0C0E]";
const addButtonClass =
  "inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#090D16] transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-[#121417] dark:text-white dark:hover:bg-[#1B1E22]";
const removeButtonClass =
  "shrink-0 rounded-md p-1 text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-zinc-400 dark:hover:bg-red-950/50 dark:hover:text-red-300";

function isInvalidOptionalUrl(value?: string): boolean {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return false;
  return !normalizeOptionalHttpUrl(trimmed);
}

/**
 * Controlled comma-separated list input that preserves trailing commas/spaces
 * while focused and syncs parsed items to `onItemsChange` on every keystroke.
 */
function CommaListInput({
  id,
  ariaLabel,
  placeholder,
  items,
  maxItems,
  maxItemLength,
  onItemsChange,
}: {
  id?: string;
  ariaLabel: string;
  placeholder: string;
  items: string[];
  maxItems: number;
  maxItemLength: number;
  onItemsChange: (next: string[]) => void;
}) {
  const [editingText, setEditingText] = useState<string | null>(null);
  const displayValue = editingText ?? items.join(", ");

  return (
    <input
      id={id}
      type="text"
      aria-label={ariaLabel}
      className={inputClass}
      placeholder={placeholder}
      value={displayValue}
      onFocus={() => setEditingText(items.join(", "))}
      onBlur={() => setEditingText(null)}
      onChange={(e) => {
        const { value } = e.target;
        setEditingText(value);
        const parsed = value
          .split(",")
          .map((part) => part.trim().slice(0, maxItemLength))
          .filter(Boolean)
          .slice(0, maxItems);
        onItemsChange(parsed);
      }}
    />
  );
}

/**
 * Controlled multiline bullets textarea that preserves blank lines while
 * focused and syncs non-empty lines to `onLinesChange` live.
 */
function LinesTextarea({
  ariaLabel,
  placeholder,
  lines,
  maxLines,
  maxLineLength,
  onLinesChange,
}: {
  ariaLabel: string;
  placeholder: string;
  lines: string[];
  maxLines: number;
  maxLineLength: number;
  onLinesChange: (next: string[]) => void;
}) {
  const [editingText, setEditingText] = useState<string | null>(null);
  const displayValue = editingText ?? lines.join("\n");

  return (
    <textarea
      aria-label={ariaLabel}
      className={textareaClass}
      placeholder={placeholder}
      value={displayValue}
      onFocus={() => setEditingText(lines.join("\n"))}
      onBlur={() => setEditingText(null)}
      onChange={(e) => {
        const { value } = e.target;
        setEditingText(value);
        const parsed = value
          .split(/\r?\n/)
          .map((line) => line.replace(/^[-*•]\s*/, "").trim().slice(0, maxLineLength))
          .filter(Boolean)
          .slice(0, maxLines);
        onLinesChange(parsed);
      }}
    />
  );
}

function AccordionCard({
  title,
  count,
  isOpen,
  onToggle,
  children,
}: {
  title: string;
  count?: number;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-white/[0.08] dark:bg-[#121417]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="flex w-full min-w-0 items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F97316] dark:hover:bg-[#1B1E22]"
      >
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="truncate text-sm font-semibold text-[#090D16] dark:text-white">
            {title}
          </h3>
          {typeof count === "number" && (
            <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700 dark:bg-[#1B1E22] dark:text-zinc-300">
              {count}
            </span>
          )}
        </div>
        {isOpen ? (
          <ChevronUp
            aria-hidden="true"
            className="size-4 shrink-0 text-slate-500 dark:text-zinc-400"
          />
        ) : (
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 text-slate-500 dark:text-zinc-400"
          />
        )}
      </button>
      {isOpen && (
        <div className="min-w-0 space-y-3 border-t border-slate-200 p-4 dark:border-white/10">
          {children}
        </div>
      )}
    </section>
  );
}

export function CvDraftEditor({ draft, onChange }: CvDraftEditorProps) {
  const [openSections, setOpenSections] = useState<
    Record<EditorSectionKey, boolean>
  >({
    header: true,
    summary: true,
    skills: true,
    experience: false,
    projects: true,
    education: false,
    achievements: false,
    languages: false,
    extraLinks: false,
  });

  const toggleSection = (key: EditorSectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Header updaters
  const updateHeader = (patch: Partial<CvDraft["header"]>) => {
    onChange({
      ...draft,
      header: { ...draft.header, ...patch },
    });
  };

  const updateHeaderLink = (idx: number, patch: Partial<CvHeaderLink>) => {
    updateHeader({
      links: draft.header.links.map((item, i) =>
        i === idx ? { ...item, ...patch } : item,
      ),
    });
  };

  // Skill groups updaters
  const updateSkillGroup = (idx: number, patch: Partial<CvSkillGroup>) => {
    onChange({
      ...draft,
      skillGroups: draft.skillGroups.map((group, i) =>
        i === idx ? { ...group, ...patch } : group,
      ),
    });
  };

  // Experience updaters
  const updateExperience = (idx: number, patch: Partial<CvExperienceItem>) => {
    onChange({
      ...draft,
      experience: draft.experience.map((exp, i) =>
        i === idx ? { ...exp, ...patch } : exp,
      ),
    });
  };

  // Project updaters
  const updateProject = (idx: number, patch: Partial<CvProjectItem>) => {
    onChange({
      ...draft,
      projects: draft.projects.map((proj, i) =>
        i === idx ? { ...proj, ...patch } : proj,
      ),
    });
  };

  // Education updaters
  const updateEducation = (idx: number, patch: Partial<CvEducationItem>) => {
    onChange({
      ...draft,
      education: draft.education.map((edu, i) =>
        i === idx ? { ...edu, ...patch } : edu,
      ),
    });
  };

  // Achievement updaters
  const updateAchievement = (
    idx: number,
    patch: Partial<CvAchievementItem>,
  ) => {
    onChange({
      ...draft,
      achievements: draft.achievements.map((ach, i) =>
        i === idx ? { ...ach, ...patch } : ach,
      ),
    });
  };

  // Language updaters
  const languagesList = draft.languages ?? [];
  const updateLanguage = (idx: number, patch: Partial<CvLanguageItem>) => {
    onChange({
      ...draft,
      languages: languagesList.map((lang, i) =>
        i === idx ? { ...lang, ...patch } : lang,
      ),
    });
  };

  // Extra links updaters
  const updateExtraLink = (idx: number, patch: Partial<CvExtraLinkInput>) => {
    onChange({
      ...draft,
      extraLinks: draft.extraLinks.map((link, i) =>
        i === idx ? { ...link, ...patch } : link,
      ),
    });
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* 1. Header & Links */}
      <AccordionCard
        title="Header & Links"
        isOpen={openSections.header}
        onToggle={() => toggleSection("header")}
      >
        <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="min-w-0">
            <label className={labelClass} htmlFor="cv-edit-name">
              Full name
            </label>
            <input
              id="cv-edit-name"
              type="text"
              maxLength={150}
              className={inputClass}
              value={draft.header.fullName}
              onChange={(e) => {
                const { value } = e.target;
                updateHeader({ fullName: value });
              }}
            />
          </div>
          <div className="min-w-0">
            <label className={labelClass} htmlFor="cv-edit-email">
              Email
            </label>
            <input
              id="cv-edit-email"
              type="email"
              maxLength={200}
              className={inputClass}
              value={draft.header.email}
              onChange={(e) => {
                const { value } = e.target;
                updateHeader({ email: value });
              }}
            />
          </div>
          <div className="min-w-0 sm:col-span-2">
            <label className={labelClass} htmlFor="cv-edit-headline">
              Headline
            </label>
            <input
              id="cv-edit-headline"
              type="text"
              maxLength={250}
              className={inputClass}
              placeholder="e.g. Full-Stack Software Engineer"
              value={draft.header.headline ?? ""}
              onChange={(e) => {
                const { value } = e.target;
                updateHeader({ headline: value });
              }}
            />
          </div>
          <div className="min-w-0">
            <label className={labelClass} htmlFor="cv-edit-phone">
              Phone
            </label>
            <input
              id="cv-edit-phone"
              type="tel"
              maxLength={40}
              className={inputClass}
              placeholder="+880 1XXX-XXXXXX"
              value={draft.header.phone ?? ""}
              onChange={(e) => {
                const { value } = e.target;
                updateHeader({ phone: value });
              }}
            />
          </div>
          <div className="min-w-0">
            <label className={labelClass} htmlFor="cv-edit-location">
              Location
            </label>
            <input
              id="cv-edit-location"
              type="text"
              maxLength={120}
              className={inputClass}
              placeholder="Dhaka, Bangladesh"
              value={draft.header.location ?? ""}
              onChange={(e) => {
                const { value } = e.target;
                updateHeader({ location: value });
              }}
            />
          </div>
        </div>

        <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-white/10">
          <div className="flex items-center justify-between gap-2">
            <span className={labelClass}>
              Profile links ({draft.header.links.length} / 20)
            </span>
            <button
              type="button"
              disabled={draft.header.links.length >= 20}
              onClick={() =>
                updateHeader({
                  links: [...draft.header.links, { label: "", url: "" }],
                })
              }
              className={addButtonClass}
            >
              <Plus aria-hidden="true" className="size-3.5" />
              Add link
            </button>
          </div>
          {draft.header.links.map((link, idx) => (
            <div key={idx} className={itemCardClass}>
              <div className="flex items-start gap-2">
                <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    aria-label={`Header link ${idx + 1} label`}
                    maxLength={60}
                    className={inputClass}
                    placeholder="Label (e.g. GitHub)"
                    value={link.label}
                    onChange={(e) => {
                      const { value } = e.target;
                      updateHeaderLink(idx, { label: value });
                    }}
                  />
                  <input
                    type="text"
                    inputMode="url"
                    aria-label={`Header link ${idx + 1} URL`}
                    maxLength={500}
                    className={inputClass}
                    placeholder="https://..."
                    value={link.url}
                    onChange={(e) => {
                      const { value } = e.target;
                      updateHeaderLink(idx, { url: value });
                    }}
                  />
                </div>
                <button
                  type="button"
                  aria-label={`Remove header link ${idx + 1}`}
                  onClick={() =>
                    updateHeader({
                      links: draft.header.links.filter((_, i) => i !== idx),
                    })
                  }
                  className={removeButtonClass}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </button>
              </div>
              {isInvalidOptionalUrl(link.url) && (
                <p
                  role="alert"
                  className="text-xs text-red-700 dark:text-red-300"
                >
                  Use a valid http:// or https:// URL.
                </p>
              )}
            </div>
          ))}
        </div>
      </AccordionCard>

      {/* 2. Professional Summary */}
      <AccordionCard
        title="Professional Summary"
        isOpen={openSections.summary}
        onToggle={() => toggleSection("summary")}
      >
        <div className="min-w-0">
          <textarea
            aria-label="Professional summary"
            maxLength={1200}
            className={`${textareaClass} min-h-[110px]`}
            placeholder="Concise summary highlighting your engineering strengths and focus areas..."
            value={draft.summary}
            onChange={(e) => {
              const { value } = e.target;
              onChange({ ...draft, summary: value });
            }}
          />
          <p className="mt-1 text-right text-[11px] tabular-nums text-slate-500 dark:text-zinc-400">
            {draft.summary.length} / 1200
          </p>
        </div>
      </AccordionCard>

      {/* 3. Technical Skills */}
      <AccordionCard
        title="Technical Skills"
        count={draft.skillGroups.length}
        isOpen={openSections.skills}
        onToggle={() => toggleSection("skills")}
      >
        <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-950 dark:border-sky-500/30 dark:bg-sky-950/30 dark:text-sky-100">
          <Info
            aria-hidden="true"
            className="mt-0.5 size-3.5 shrink-0 text-sky-700 dark:text-sky-300"
          />
          <p>
            Platform scores, percentages, and ratings are automatically excluded
            from your exported CV.
          </p>
        </div>

        <div className="space-y-2.5">
          {draft.skillGroups.map((group, idx) => (
            <div key={idx} className={itemCardClass}>
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  aria-label={`Skill group ${idx + 1} category`}
                  maxLength={80}
                  className={inputClass}
                  placeholder="Category (e.g. Backend, Databases)"
                  value={group.category}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateSkillGroup(idx, { category: value });
                  }}
                />
                <button
                  type="button"
                  aria-label={`Remove skill group ${idx + 1}`}
                  onClick={() =>
                    onChange({
                      ...draft,
                      skillGroups: draft.skillGroups.filter(
                        (_, i) => i !== idx,
                      ),
                    })
                  }
                  className={removeButtonClass}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </button>
              </div>
              <CommaListInput
                ariaLabel={`Skills for ${group.category || `group ${idx + 1}`}`}
                placeholder="Comma-separated skills (e.g. TypeScript, Node.js, PostgreSQL)"
                items={group.skills}
                maxItems={60}
                maxItemLength={60}
                onItemsChange={(skills) => updateSkillGroup(idx, { skills })}
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={draft.skillGroups.length >= 15}
          onClick={() =>
            onChange({
              ...draft,
              skillGroups: [...draft.skillGroups, { category: "", skills: [] }],
            })
          }
          className={addButtonClass}
        >
          <Plus aria-hidden="true" className="size-3.5" />
          Add skill group
        </button>
      </AccordionCard>

      {/* 4. Work Experience */}
      <AccordionCard
        title="Work Experience"
        count={draft.experience.length}
        isOpen={openSections.experience}
        onToggle={() => toggleSection("experience")}
      >
        <div className="space-y-2.5">
          {draft.experience.map((exp, idx) => (
            <div key={idx} className={itemCardClass}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-zinc-400">
                  Experience #{idx + 1}
                </span>
                <button
                  type="button"
                  aria-label={`Remove experience ${idx + 1}`}
                  onClick={() =>
                    onChange({
                      ...draft,
                      experience: draft.experience.filter((_, i) => i !== idx),
                    })
                  }
                  className={removeButtonClass}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </button>
              </div>
              <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  aria-label={`Experience ${idx + 1} role`}
                  maxLength={150}
                  className={inputClass}
                  placeholder="Role title *"
                  value={exp.role}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateExperience(idx, { role: value });
                  }}
                />
                <input
                  type="text"
                  aria-label={`Experience ${idx + 1} company`}
                  maxLength={150}
                  className={inputClass}
                  placeholder="Company *"
                  value={exp.company}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateExperience(idx, { company: value });
                  }}
                />
                <input
                  type="text"
                  aria-label={`Experience ${idx + 1} location`}
                  maxLength={120}
                  className={inputClass}
                  placeholder="Location"
                  value={exp.location ?? ""}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateExperience(idx, { location: value });
                  }}
                />
                <input
                  type="text"
                  aria-label={`Experience ${idx + 1} start date`}
                  maxLength={50}
                  className={inputClass}
                  placeholder="Start date (e.g. Jan 2024)"
                  value={exp.startDate ?? ""}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateExperience(idx, { startDate: value });
                  }}
                />
                <input
                  type="text"
                  aria-label={`Experience ${idx + 1} end date`}
                  maxLength={50}
                  disabled={Boolean(exp.current)}
                  className={`${inputClass} disabled:opacity-60`}
                  placeholder={exp.current ? "Present" : "End date"}
                  value={exp.current ? "" : (exp.endDate ?? "")}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateExperience(idx, { endDate: value });
                  }}
                />
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={Boolean(exp.current)}
                    className="size-4 accent-[#E85D04] dark:accent-[#F97316]"
                    onChange={(e) => {
                      const { checked } = e.target;
                      updateExperience(idx, { current: checked });
                    }}
                  />
                  Currently working here
                </label>
              </div>
              <LinesTextarea
                ariaLabel={`Experience ${idx + 1} bullet points`}
                placeholder="One bullet point per line (up to 10 lines)"
                lines={exp.bullets}
                maxLines={10}
                maxLineLength={320}
                onLinesChange={(bullets) => updateExperience(idx, { bullets })}
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={draft.experience.length >= 15}
          onClick={() =>
            onChange({
              ...draft,
              experience: [
                ...draft.experience,
                { company: "", role: "", bullets: [] },
              ],
            })
          }
          className={addButtonClass}
        >
          <Plus aria-hidden="true" className="size-3.5" />
          Add experience
        </button>
      </AccordionCard>

      {/* 5. Projects */}
      <AccordionCard
        title="Projects"
        count={draft.projects.length}
        isOpen={openSections.projects}
        onToggle={() => toggleSection("projects")}
      >
        <div className="space-y-2.5">
          {draft.projects.map((project, idx) => (
            <div key={idx} className={itemCardClass}>
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  aria-label={`Project ${idx + 1} name`}
                  maxLength={150}
                  className={inputClass}
                  placeholder="Project name *"
                  value={project.name}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateProject(idx, { name: value });
                  }}
                />
                <button
                  type="button"
                  aria-label={`Remove project ${idx + 1}`}
                  onClick={() =>
                    onChange({
                      ...draft,
                      projects: draft.projects.filter((_, i) => i !== idx),
                    })
                  }
                  className={removeButtonClass}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </button>
              </div>
              <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="min-w-0">
                  <input
                    type="text"
                    inputMode="url"
                    aria-label={`Project ${idx + 1} GitHub URL`}
                    maxLength={500}
                    className={inputClass}
                    placeholder="GitHub URL (https://...)"
                    value={project.repoUrl ?? ""}
                    onChange={(e) => {
                      const { value } = e.target;
                      updateProject(idx, { repoUrl: value });
                    }}
                  />
                  {isInvalidOptionalUrl(project.repoUrl) && (
                    <p
                      role="alert"
                      className="mt-1 text-xs text-red-700 dark:text-red-300"
                    >
                      Use a valid http:// or https:// URL.
                    </p>
                  )}
                </div>
                <div className="min-w-0">
                  <input
                    type="text"
                    inputMode="url"
                    aria-label={`Project ${idx + 1} Live Demo URL`}
                    maxLength={500}
                    className={inputClass}
                    placeholder="Live Demo URL (https://...)"
                    value={project.liveDemoUrl ?? ""}
                    onChange={(e) => {
                      const { value } = e.target;
                      updateProject(idx, { liveDemoUrl: value });
                    }}
                  />
                  {isInvalidOptionalUrl(project.liveDemoUrl) && (
                    <p
                      role="alert"
                      className="mt-1 text-xs text-red-700 dark:text-red-300"
                    >
                      Use a valid http:// or https:// URL.
                    </p>
                  )}
                </div>
              </div>
              <textarea
                aria-label={`Project ${idx + 1} description`}
                maxLength={300}
                rows={2}
                className={`${textareaClass} min-h-[56px]`}
                placeholder="1-sentence overview of what the project does (optional)"
                value={project.description ?? ""}
                onChange={(e) => {
                  const { value } = e.target;
                  updateProject(idx, { description: value });
                }}
              />
              <CommaListInput
                ariaLabel={`Project ${idx + 1} tech stack`}
                placeholder="Tech stack (comma-separated, e.g. Next.js, Prisma, PostgreSQL)"
                items={project.techStack}
                maxItems={30}
                maxItemLength={60}
                onItemsChange={(techStack) =>
                  updateProject(idx, { techStack })
                }
              />
              <LinesTextarea
                ariaLabel={`Project ${idx + 1} highlights`}
                placeholder="Project highlights (one bullet per line, up to 8 lines)"
                lines={project.highlights}
                maxLines={8}
                maxLineLength={320}
                onLinesChange={(highlights) =>
                  updateProject(idx, { highlights })
                }
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={draft.projects.length >= 50}
          onClick={() =>
            onChange({
              ...draft,
              projects: [
                ...draft.projects,
                { name: "", techStack: [], highlights: [] },
              ],
            })
          }
          className={addButtonClass}
        >
          <Plus aria-hidden="true" className="size-3.5" />
          Add project
        </button>
      </AccordionCard>

      {/* 6. Education */}
      <AccordionCard
        title="Education"
        count={draft.education.length}
        isOpen={openSections.education}
        onToggle={() => toggleSection("education")}
      >
        <div className="space-y-2.5">
          {draft.education.map((edu, idx) => (
            <div key={idx} className={itemCardClass}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-zinc-400">
                  Education #{idx + 1}
                </span>
                <button
                  type="button"
                  aria-label={`Remove education ${idx + 1}`}
                  onClick={() =>
                    onChange({
                      ...draft,
                      education: draft.education.filter((_, i) => i !== idx),
                    })
                  }
                  className={removeButtonClass}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </button>
              </div>
              <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  aria-label={`Education ${idx + 1} institution`}
                  maxLength={200}
                  className={`${inputClass} sm:col-span-2`}
                  placeholder="Institution *"
                  value={edu.institution}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateEducation(idx, { institution: value });
                  }}
                />
                <input
                  type="text"
                  aria-label={`Education ${idx + 1} degree`}
                  maxLength={150}
                  className={inputClass}
                  placeholder="Degree (e.g. B.Sc.)"
                  value={edu.degree ?? ""}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateEducation(idx, { degree: value });
                  }}
                />
                <input
                  type="text"
                  aria-label={`Education ${idx + 1} field of study`}
                  maxLength={150}
                  className={inputClass}
                  placeholder="Field of study"
                  value={edu.fieldOfStudy ?? ""}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateEducation(idx, { fieldOfStudy: value });
                  }}
                />
                <input
                  type="text"
                  aria-label={`Education ${idx + 1} start date`}
                  maxLength={50}
                  className={inputClass}
                  placeholder="Start date"
                  value={edu.startDate ?? ""}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateEducation(idx, { startDate: value });
                  }}
                />
                <input
                  type="text"
                  aria-label={`Education ${idx + 1} end date`}
                  maxLength={50}
                  disabled={Boolean(edu.current)}
                  className={`${inputClass} disabled:opacity-60`}
                  placeholder={edu.current ? "Present" : "End date"}
                  value={edu.current ? "" : (edu.endDate ?? "")}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateEducation(idx, { endDate: value });
                  }}
                />
                <input
                  type="text"
                  aria-label={`Education ${idx + 1} result`}
                  maxLength={100}
                  className={inputClass}
                  placeholder="Result (e.g. CGPA 3.85 / 4.00)"
                  value={edu.result ?? ""}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateEducation(idx, { result: value });
                  }}
                />
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={Boolean(edu.current)}
                    className="size-4 accent-[#E85D04] dark:accent-[#F97316]"
                    onChange={(e) => {
                      const { checked } = e.target;
                      updateEducation(idx, { current: checked });
                    }}
                  />
                  Currently studying
                </label>
                <textarea
                  aria-label={`Education ${idx + 1} description`}
                  maxLength={1000}
                  className={`${textareaClass} sm:col-span-2`}
                  placeholder="Honors, thesis, or coursework (optional)"
                  value={edu.description ?? ""}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateEducation(idx, { description: value });
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={draft.education.length >= 30}
          onClick={() =>
            onChange({
              ...draft,
              education: [...draft.education, { institution: "" }],
            })
          }
          className={addButtonClass}
        >
          <Plus aria-hidden="true" className="size-3.5" />
          Add education
        </button>
      </AccordionCard>

      {/* 7. Achievements & Certifications */}
      <AccordionCard
        title="Achievements & Certifications"
        count={draft.achievements.length}
        isOpen={openSections.achievements}
        onToggle={() => toggleSection("achievements")}
      >
        <div className="space-y-2.5">
          {draft.achievements.map((ach, idx) => (
            <div key={idx} className={itemCardClass}>
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  aria-label={`Achievement ${idx + 1} title`}
                  maxLength={200}
                  className={inputClass}
                  placeholder="Title *"
                  value={ach.title}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateAchievement(idx, { title: value });
                  }}
                />
                <button
                  type="button"
                  aria-label={`Remove achievement ${idx + 1}`}
                  onClick={() =>
                    onChange({
                      ...draft,
                      achievements: draft.achievements.filter(
                        (_, i) => i !== idx,
                      ),
                    })
                  }
                  className={removeButtonClass}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </button>
              </div>
              <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  aria-label={`Achievement ${idx + 1} issuer`}
                  maxLength={150}
                  className={inputClass}
                  placeholder="Issuer / Organization"
                  value={ach.issuer ?? ""}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateAchievement(idx, { issuer: value });
                  }}
                />
                <input
                  type="text"
                  aria-label={`Achievement ${idx + 1} date`}
                  maxLength={50}
                  className={inputClass}
                  placeholder="Date (e.g. Nov 2025)"
                  value={ach.date ?? ""}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateAchievement(idx, { date: value });
                  }}
                />
                <div className="min-w-0 sm:col-span-2">
                  <input
                    type="text"
                    inputMode="url"
                    aria-label={`Achievement ${idx + 1} proof URL`}
                    maxLength={500}
                    className={inputClass}
                    placeholder="Google Drive / Certificate / Proof URL (https://...)"
                    value={ach.proofUrl ?? ""}
                    onChange={(e) => {
                      const { value } = e.target;
                      updateAchievement(idx, { proofUrl: value });
                    }}
                  />
                  {isInvalidOptionalUrl(ach.proofUrl) && (
                    <p
                      role="alert"
                      className="mt-1 text-xs text-red-700 dark:text-red-300"
                    >
                      Use a valid http:// or https:// URL.
                    </p>
                  )}
                </div>
                <textarea
                  aria-label={`Achievement ${idx + 1} description`}
                  maxLength={500}
                  className={`${textareaClass} sm:col-span-2`}
                  placeholder="Short description (optional)"
                  value={ach.description ?? ""}
                  onChange={(e) => {
                    const { value } = e.target;
                    updateAchievement(idx, { description: value });
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={draft.achievements.length >= 20}
          onClick={() =>
            onChange({
              ...draft,
              achievements: [...draft.achievements, { title: "" }],
            })
          }
          className={addButtonClass}
        >
          <Plus aria-hidden="true" className="size-3.5" />
          Add achievement
        </button>
      </AccordionCard>

      {/* 8. Languages */}
      <AccordionCard
        title="Languages"
        count={languagesList.length}
        isOpen={openSections.languages}
        onToggle={() => toggleSection("languages")}
      >
        <div className="space-y-2.5">
          {languagesList.map((item, idx) => (
            <div key={idx} className={itemCardClass}>
              <div className="flex items-start gap-2">
                <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    aria-label={`Language ${idx + 1} name`}
                    maxLength={60}
                    className={inputClass}
                    placeholder="Language (e.g. English) *"
                    value={item.language}
                    onChange={(e) => {
                      const { value } = e.target;
                      updateLanguage(idx, { language: value });
                    }}
                  />
                  <input
                    type="text"
                    aria-label={`Language ${idx + 1} proficiency`}
                    maxLength={80}
                    className={inputClass}
                    placeholder="Proficiency (e.g. Native, Fluent)"
                    value={item.proficiency ?? ""}
                    onChange={(e) => {
                      const { value } = e.target;
                      updateLanguage(idx, { proficiency: value });
                    }}
                  />
                </div>
                <button
                  type="button"
                  aria-label={`Remove language ${idx + 1}`}
                  onClick={() =>
                    onChange({
                      ...draft,
                      languages: languagesList.filter((_, i) => i !== idx),
                    })
                  }
                  className={removeButtonClass}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={languagesList.length >= 15}
          onClick={() =>
            onChange({
              ...draft,
              languages: [...languagesList, { language: "", proficiency: "" }],
            })
          }
          className={addButtonClass}
        >
          <Plus aria-hidden="true" className="size-3.5" />
          Add language
        </button>
      </AccordionCard>

      {/* 9. Additional Links */}
      <AccordionCard
        title="Additional Links"
        count={draft.extraLinks.length}
        isOpen={openSections.extraLinks}
        onToggle={() => toggleSection("extraLinks")}
      >
        <div className="space-y-2.5">
          {draft.extraLinks.map((link, idx) => (
            <div key={idx} className={itemCardClass}>
              <div className="flex items-start gap-2">
                <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    aria-label={`Additional link ${idx + 1} label`}
                    maxLength={60}
                    className={inputClass}
                    placeholder="Label (e.g. Codeforces)"
                    value={link.label}
                    onChange={(e) => {
                      const { value } = e.target;
                      updateExtraLink(idx, { label: value });
                    }}
                  />
                  <input
                    type="text"
                    inputMode="url"
                    aria-label={`Additional link ${idx + 1} URL`}
                    maxLength={500}
                    className={inputClass}
                    placeholder="https://..."
                    value={link.url}
                    onChange={(e) => {
                      const { value } = e.target;
                      updateExtraLink(idx, { url: value });
                    }}
                  />
                </div>
                <button
                  type="button"
                  aria-label={`Remove additional link ${idx + 1}`}
                  onClick={() =>
                    onChange({
                      ...draft,
                      extraLinks: draft.extraLinks.filter((_, i) => i !== idx),
                    })
                  }
                  className={removeButtonClass}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </button>
              </div>
              {isInvalidOptionalUrl(link.url) && (
                <p
                  role="alert"
                  className="text-xs text-red-700 dark:text-red-300"
                >
                  Use a valid http:// or https:// URL.
                </p>
              )}
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={draft.extraLinks.length >= 15}
          onClick={() =>
            onChange({
              ...draft,
              extraLinks: [...draft.extraLinks, { label: "", url: "" }],
            })
          }
          className={addButtonClass}
        >
          <Plus aria-hidden="true" className="size-3.5" />
          Add link
        </button>
      </AccordionCard>
    </div>
  );
}
