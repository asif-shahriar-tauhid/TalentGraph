import PDFDocument from "pdfkit";
import type { CvDraft, CvHeaderLink } from "./cvBuilder.interface";
import { sanitizeCvDraft } from "./cvBuilder.mapper";
import { isSafeHttpUrl } from "./cvBuilder.validation";

const MARGIN = 42;
const BULLET_INDENT = 14;
const MAX_FILENAME_BASE_LENGTH = 80;

const COLORS = {
  primary: "#0F172A",
  body: "#1E293B",
  muted: "#475569",
  divider: "#CBD5E1",
  link: "#1D4ED8",
} as const;

/**
 * Normalizes Unicode punctuation to clean WinAnsi/ASCII equivalents for
 * PDFKit's built-in Helvetica fonts and strips unsupported glyphs/emojis/controls.
 */
export const sanitizePdfText = (value: string): string => {
  if (typeof value !== "string" || value.length === 0) return "";

  const normalized = value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
    .replace(/[\u2012-\u2015\u2212]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u2022\u2023\u25E6\u2043\u2219\u00B7]/g, "-")
    .replace(/\u2192/g, "->")
    .replace(/\u2190/g, "<-")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E\n]/g, "");

  return normalized
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trim())
    .join("\n")
    .trim();
};

const sanitizeFilenameBase = (raw: string): string => {
  const withoutExt = raw.trim().replace(/\.(pdf|docx)$/i, "");
  const ascii = sanitizePdfText(withoutExt)
    .replace(/\.\.+/g, "_")
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "");

  return ascii.slice(0, MAX_FILENAME_BASE_LENGTH).replace(/[_-]+$/g, "");
};

/**
 * Produces a safe ASCII download filename ending in `.pdf` or `.docx`
 * (e.g., `Asif_Shahriar_CV.pdf`). Reused by PDF/DOCX renderers and controllers.
 */
export const buildCvDownloadFilename = (
  fullName: string,
  extension: "pdf" | "docx",
  preferredName?: string,
): string => {
  if (typeof preferredName === "string" && preferredName.trim().length > 0) {
    const cleanedPreferred = sanitizeFilenameBase(preferredName);
    if (cleanedPreferred.length > 0) {
      return `${cleanedPreferred}.${extension}`;
    }
  }

  const cleanedName = sanitizeFilenameBase(fullName);
  if (cleanedName.length > 0) {
    const withSuffix = /_CV$/i.test(cleanedName)
      ? cleanedName
      : `${cleanedName.slice(0, MAX_FILENAME_BASE_LENGTH - 3).replace(/[_-]+$/g, "")}_CV`;
    const safeBase = withSuffix.replace(/^[_-]+|[_-]+$/g, "");
    if (safeBase.length > 0) {
      return `${safeBase}.${extension}`;
    }
  }

  return `Candidate_CV.${extension}`;
};

const formatDateRange = (
  startDate?: string,
  endDate?: string,
  current?: boolean,
): string => {
  const start = sanitizePdfText(startDate ?? "");
  const end = current ? "Present" : sanitizePdfText(endDate ?? "");
  if (start && end) return `${start} - ${end}`;
  if (start) return start;
  if (end) return end;
  return "";
};

/**
 * Renders a strictly score-free, ATS-friendly single-column A4 resume PDF.
 */
export const generateCvPdf = (rawDraft: CvDraft): Promise<Buffer> => {
  const draft = sanitizeCvDraft(rawDraft);
  const fullName = sanitizePdfText(draft.header.fullName) || "Candidate";
  const headline = sanitizePdfText(draft.header.headline ?? "");

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: MARGIN,
      autoFirstPage: true,
      compress: false,
      pdfVersion: "1.4",
      info: {
        Title: `${fullName} - CV`,
        Author: fullName,
        Subject: "ATS Technical Resume",
        Creator: "TalentGraph CV Builder",
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const contentWidth = () => doc.page.width - MARGIN * 2;
    const bottomLimit = () => doc.page.height - MARGIN;

    const ensureSpace = (minHeight: number) => {
      if (doc.y + minHeight > bottomLimit()) {
        doc.addPage();
        doc.x = MARGIN;
      }
    };

    const renderSectionHeader = (title: string, minFollowingHeight = 46) => {
      ensureSpace(26 + minFollowingHeight);
      if (doc.y > MARGIN + 2) {
        doc.moveDown(0.75);
      }

      const startY = doc.y;
      doc
        .font("Helvetica-Bold")
        .fontSize(10.5)
        .fillColor(COLORS.primary)
        .text(sanitizePdfText(title).toUpperCase(), MARGIN, startY, {
          width: contentWidth(),
        });

      const lineY = doc.y + 2;
      doc
        .save()
        .strokeColor(COLORS.divider)
        .lineWidth(0.75)
        .moveTo(MARGIN, lineY)
        .lineTo(MARGIN + contentWidth(), lineY)
        .stroke()
        .restore();

      doc.y = lineY + 7;
      doc.x = MARGIN;
    };

    const renderBullet = (rawText: string) => {
      const text = sanitizePdfText(rawText);
      if (!text) return;

      const textWidth = contentWidth() - BULLET_INDENT;
      doc.font("Helvetica").fontSize(9.5);
      const measuredHeight = doc.heightOfString(text, {
        width: textWidth,
        lineGap: 1.5,
      });

      ensureSpace(measuredHeight + 4);
      const y = doc.y;

      doc
        .font("Helvetica")
        .fontSize(9.5)
        .fillColor(COLORS.body)
        .text("-", MARGIN + 3, y, {
          width: 8,
          lineBreak: false,
        });

      doc
        .font("Helvetica")
        .fontSize(9.5)
        .fillColor(COLORS.body)
        .text(text, MARGIN + BULLET_INDENT, y, {
          width: textWidth,
          lineGap: 1.5,
        });

      doc.y += 2;
      doc.x = MARGIN;
    };

    const renderInlineLinks = (links: CvHeaderLink[], fontSize: number) => {
      const safeLinks = links
        .filter((l) => isSafeHttpUrl(l.url))
        .map((l) => ({
          label: sanitizePdfText(l.label) || sanitizePdfText(l.url),
          url: l.url.trim(),
        }))
        .filter((l) => l.label.length > 0 && l.url.length > 0);

      if (safeLinks.length === 0) return;

      doc.font("Helvetica").fontSize(fontSize);
      doc.x = MARGIN;

      safeLinks.forEach((item, index) => {
        const isLast = index === safeLinks.length - 1;
        doc.fillColor(COLORS.link).text(item.label, {
          link: item.url,
          underline: true,
          continued: !isLast,
          width: contentWidth(),
        });

        if (!isLast) {
          doc.fillColor(COLORS.muted).text(" | ", {
            underline: false,
            continued: true,
          });
        }
      });

      doc.x = MARGIN;
    };

    const renderTitleWithDate = (
      leftText: string,
      dateText: string,
      fontSize = 10,
    ) => {
      const y = doc.y;
      const totalWidth = contentWidth();
      const safeLeft = sanitizePdfText(leftText);
      const safeDate = sanitizePdfText(dateText);

      if (!safeDate) {
        doc
          .font("Helvetica-Bold")
          .fontSize(fontSize)
          .fillColor(COLORS.primary)
          .text(safeLeft, MARGIN, y, { width: totalWidth });
        doc.x = MARGIN;
        return;
      }

      doc.font("Helvetica").fontSize(9);
      const dateWidth = Math.min(totalWidth * 0.38, doc.widthOfString(safeDate) + 4);
      const leftWidth = Math.max(80, totalWidth - dateWidth - 12);

      doc
        .font("Helvetica-Bold")
        .fontSize(fontSize)
        .fillColor(COLORS.primary)
        .text(safeLeft, MARGIN, y, { width: leftWidth });
      const leftEndY = doc.y;

      doc
        .font("Helvetica")
        .fontSize(9)
        .fillColor(COLORS.muted)
        .text(safeDate, MARGIN + leftWidth + 12, y + 0.5, {
          width: dateWidth,
          align: "right",
        });
      const dateEndY = doc.y;

      doc.y = Math.max(leftEndY, dateEndY);
      doc.x = MARGIN;
    };

    // 1. Header
    doc
      .font("Helvetica-Bold")
      .fontSize(18)
      .fillColor(COLORS.primary)
      .text(fullName, MARGIN, MARGIN, { width: contentWidth() });

    if (headline) {
      doc.moveDown(0.15);
      doc
        .font("Helvetica")
        .fontSize(10.5)
        .fillColor(COLORS.muted)
        .text(headline, MARGIN, doc.y, { width: contentWidth() });
    }

    const contactParts = [
      sanitizePdfText(draft.header.email),
      sanitizePdfText(draft.header.phone ?? ""),
      sanitizePdfText(draft.header.location ?? ""),
    ].filter(Boolean);

    if (contactParts.length > 0) {
      doc.moveDown(0.25);
      doc
        .font("Helvetica")
        .fontSize(9)
        .fillColor(COLORS.body)
        .text(contactParts.join(" | "), MARGIN, doc.y, {
          width: contentWidth(),
        });
    }

    if (draft.header.links.length > 0) {
      doc.moveDown(0.15);
      renderInlineLinks(draft.header.links, 9);
    }

    doc.moveDown(0.45);
    doc
      .save()
      .strokeColor(COLORS.primary)
      .lineWidth(1)
      .moveTo(MARGIN, doc.y)
      .lineTo(MARGIN + contentWidth(), doc.y)
      .stroke()
      .restore();
    doc.y += 4;
    doc.x = MARGIN;

    // 2. Professional Summary
    const summary = sanitizePdfText(draft.summary);
    if (summary) {
      renderSectionHeader("Professional Summary", 34);
      doc
        .font("Helvetica")
        .fontSize(9.5)
        .fillColor(COLORS.body)
        .text(summary, MARGIN, doc.y, {
          width: contentWidth(),
          lineGap: 2,
        });
      doc.x = MARGIN;
    }

    // 3. Technical Skills (strictly score-free)
    const skillGroups = draft.skillGroups
      .map((group) => ({
        category: sanitizePdfText(group.category) || "Technical Skills",
        skills: group.skills.map(sanitizePdfText).filter(Boolean),
      }))
      .filter((group) => group.skills.length > 0);

    if (skillGroups.length > 0) {
      renderSectionHeader("Technical Skills", 28);
      for (const group of skillGroups) {
        const lineText = `${group.category}: ${group.skills.join(", ")}`;
        doc.font("Helvetica").fontSize(9.5);
        const height = doc.heightOfString(lineText, {
          width: contentWidth(),
          lineGap: 1.5,
        });
        ensureSpace(height + 4);

        doc
          .font("Helvetica-Bold")
          .fontSize(9.5)
          .fillColor(COLORS.primary)
          .text(`${group.category}: `, MARGIN, doc.y, {
            width: contentWidth(),
            continued: true,
            lineGap: 1.5,
          });
        doc
          .font("Helvetica")
          .fontSize(9.5)
          .fillColor(COLORS.body)
          .text(group.skills.join(", "), {
            continued: false,
            lineGap: 1.5,
          });
        doc.y += 2;
        doc.x = MARGIN;
      }
    }

    // 4. Work Experience
    if (draft.experience.length > 0) {
      renderSectionHeader("Work Experience", 50);
      draft.experience.forEach((exp, index) => {
        ensureSpace(48);
        if (index > 0) {
          doc.moveDown(0.5);
        }

        const role = sanitizePdfText(exp.role);
        const company = sanitizePdfText(exp.company);
        const location = sanitizePdfText(exp.location ?? "");
        const title = location
          ? `${role} - ${company}, ${location}`
          : `${role} - ${company}`;
        const dateRange = formatDateRange(exp.startDate, exp.endDate, exp.current);

        renderTitleWithDate(title, dateRange, 10);
        if (exp.bullets.length > 0) {
          doc.y += 2;
          for (const bullet of exp.bullets) {
            renderBullet(bullet);
          }
        }
      });
    }

    // 5. Projects
    if (draft.projects.length > 0) {
      renderSectionHeader("Projects", 50);
      draft.projects.forEach((project, index) => {
        ensureSpace(48);
        if (index > 0) {
          doc.moveDown(0.55);
        }

        const projectName = sanitizePdfText(project.name) || "Project";
        const projectLinks: Array<{ label: string; url: string }> = [];
        if (project.repoUrl && isSafeHttpUrl(project.repoUrl)) {
          projectLinks.push({ label: "[GitHub]", url: project.repoUrl.trim() });
        }
        if (project.liveDemoUrl && isSafeHttpUrl(project.liveDemoUrl)) {
          projectLinks.push({ label: "[Live Demo]", url: project.liveDemoUrl.trim() });
        }

        doc.x = MARGIN;
        doc
          .font("Helvetica-Bold")
          .fontSize(10)
          .fillColor(COLORS.primary)
          .text(projectName, MARGIN, doc.y, {
            width: contentWidth(),
            continued: projectLinks.length > 0,
          });

        projectLinks.forEach((item, linkIdx) => {
          const isLast = linkIdx === projectLinks.length - 1;
          doc
            .font("Helvetica")
            .fontSize(9)
            .fillColor(COLORS.muted)
            .text("  ", { continued: true, underline: false });
          doc
            .font("Helvetica")
            .fontSize(9)
            .fillColor(COLORS.link)
            .text(item.label, {
              link: item.url,
              underline: true,
              continued: !isLast,
            });
        });

        doc.x = MARGIN;
        const techStack = project.techStack.map(sanitizePdfText).filter(Boolean);
        if (techStack.length > 0) {
          doc.y += 1;
          doc
            .font("Helvetica-Oblique")
            .fontSize(8.8)
            .fillColor(COLORS.muted)
            .text(`Tech Stack: ${techStack.join(", ")}`, MARGIN, doc.y, {
              width: contentWidth(),
            });
          doc.x = MARGIN;
        }

        if (project.highlights.length > 0) {
          doc.y += 2;
          for (const highlight of project.highlights) {
            renderBullet(highlight);
          }
        }
      });
    }

    // 6. Education (supports multiple institutions and verbatim result strings)
    if (draft.education.length > 0) {
      renderSectionHeader("Education", 44);
      draft.education.forEach((edu, index) => {
        ensureSpace(42);
        if (index > 0) {
          doc.moveDown(0.5);
        }

        const institution = sanitizePdfText(edu.institution);
        const dateRange = formatDateRange(edu.startDate, edu.endDate, edu.current);
        renderTitleWithDate(institution, dateRange, 10);

        const degreeParts = [
          sanitizePdfText(edu.degree ?? ""),
          sanitizePdfText(edu.fieldOfStudy ?? ""),
        ].filter(Boolean);
        if (degreeParts.length > 0) {
          doc
            .font("Helvetica")
            .fontSize(9.5)
            .fillColor(COLORS.body)
            .text(degreeParts.join(" in "), MARGIN, doc.y, {
              width: contentWidth(),
            });
          doc.x = MARGIN;
        }

        const resultText = sanitizePdfText(edu.result ?? "");
        if (resultText) {
          doc
            .font("Helvetica-Bold")
            .fontSize(9.2)
            .fillColor(COLORS.primary)
            .text("Result: ", MARGIN, doc.y, {
              width: contentWidth(),
              continued: true,
            });
          doc
            .font("Helvetica")
            .fontSize(9.2)
            .fillColor(COLORS.body)
            .text(resultText, { continued: false });
          doc.x = MARGIN;
        }

        const description = sanitizePdfText(edu.description ?? "");
        if (description) {
          doc.y += 1;
          doc
            .font("Helvetica")
            .fontSize(9)
            .fillColor(COLORS.muted)
            .text(description, MARGIN, doc.y, {
              width: contentWidth(),
              lineGap: 1.5,
            });
          doc.x = MARGIN;
        }
      });
    }

    // 7. Achievements & Certifications
    if (draft.achievements.length > 0) {
      renderSectionHeader("Achievements & Certifications", 36);
      draft.achievements.forEach((ach, index) => {
        ensureSpace(34);
        if (index > 0) {
          doc.moveDown(0.45);
        }

        const title = sanitizePdfText(ach.title);
        const hasProof = Boolean(ach.proofUrl && isSafeHttpUrl(ach.proofUrl));

        doc
          .font("Helvetica-Bold")
          .fontSize(9.8)
          .fillColor(COLORS.primary)
          .text(title, MARGIN, doc.y, {
            width: contentWidth(),
            continued: hasProof,
          });

        if (hasProof && ach.proofUrl) {
          doc
            .font("Helvetica")
            .fontSize(9)
            .fillColor(COLORS.muted)
            .text("  ", { continued: true, underline: false });
          doc
            .font("Helvetica")
            .fontSize(9)
            .fillColor(COLORS.link)
            .text("[View Proof]", {
              link: ach.proofUrl.trim(),
              underline: true,
              continued: false,
            });
        }
        doc.x = MARGIN;

        const metaParts = [
          sanitizePdfText(ach.issuer ?? ""),
          sanitizePdfText(ach.date ?? ""),
        ].filter(Boolean);
        if (metaParts.length > 0) {
          doc
            .font("Helvetica")
            .fontSize(9)
            .fillColor(COLORS.muted)
            .text(metaParts.join(" | "), MARGIN, doc.y, {
              width: contentWidth(),
            });
          doc.x = MARGIN;
        }

        const description = sanitizePdfText(ach.description ?? "");
        if (description) {
          doc.y += 1;
          doc
            .font("Helvetica")
            .fontSize(9.2)
            .fillColor(COLORS.body)
            .text(description, MARGIN, doc.y, {
              width: contentWidth(),
              lineGap: 1.5,
            });
          doc.x = MARGIN;
        }
      });
    }

    // 8. Additional Links
    if (draft.extraLinks.length > 0) {
      const safeExtraLinks = draft.extraLinks.filter((l) => isSafeHttpUrl(l.url));
      if (safeExtraLinks.length > 0) {
        renderSectionHeader("Additional Links", 24);
        renderInlineLinks(safeExtraLinks, 9.2);
      }
    }

    doc.end();
  });
};
