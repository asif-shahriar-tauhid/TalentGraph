import { deflateRawSync } from "node:zlib";
import type { CvDraft, CvHeaderLink } from "./cvBuilder.interface";
import { sanitizeCvDraft } from "./cvBuilder.mapper";
import { isSafeHttpUrl } from "./cvBuilder.validation";

const PAGE_WIDTH_TWIPS = 11906; // A4 width
const PAGE_HEIGHT_TWIPS = 16838; // A4 height
const PAGE_MARGIN_TWIPS = 720; // 0.5 in
const CONTENT_WIDTH_TWIPS = PAGE_WIDTH_TWIPS - PAGE_MARGIN_TWIPS * 2; // 10466

const COLORS = {
  primary: "0F172A",
  body: "1E293B",
  muted: "475569",
  divider: "CBD5E1",
  link: "1D4ED8",
} as const;

const ILLEGAL_XML_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Strips illegal XML 1.0 control characters and escapes special XML entities
 * so MS Word and Google Docs never flag corrupted OOXML.
 */
export const escapeXml = (value: string): string => {
  if (typeof value !== "string" || value.length === 0) return "";

  return value
    .replace(ILLEGAL_XML_CONTROL_RE, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
};

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

const computeCrc32 = (data: Buffer): number => {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

interface ZipEntry {
  name: string;
  content: string | Buffer;
}

const ZIP_VERSION = 20; // 2.0 (supports DEFLATE)
const ZIP_UTF8_FLAG = 0x0800;
const ZIP_METHOD_DEFLATE = 8;
const ZIP_DOS_TIME = 0; // 00:00:00
const ZIP_DOS_DATE = 0x5821; // 2024-01-01

const buildZipArchive = (entries: ZipEntry[]): Buffer => {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const fileNameBuf = Buffer.from(entry.name, "utf8");
    const uncompressed = Buffer.isBuffer(entry.content)
      ? entry.content
      : Buffer.from(entry.content, "utf8");
    const compressed = deflateRawSync(uncompressed, { level: 6 });
    const crc32 = computeCrc32(uncompressed);

    // Local File Header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // PK\x03\x04
    localHeader.writeUInt16LE(ZIP_VERSION, 4);
    localHeader.writeUInt16LE(ZIP_UTF8_FLAG, 6);
    localHeader.writeUInt16LE(ZIP_METHOD_DEFLATE, 8);
    localHeader.writeUInt16LE(ZIP_DOS_TIME, 10);
    localHeader.writeUInt16LE(ZIP_DOS_DATE, 12);
    localHeader.writeUInt32LE(crc32, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(fileNameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra field length

    localParts.push(localHeader, fileNameBuf, compressed);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // PK\x01\x02
    centralHeader.writeUInt16LE(ZIP_VERSION, 4); // version made by
    centralHeader.writeUInt16LE(ZIP_VERSION, 6); // version needed
    centralHeader.writeUInt16LE(ZIP_UTF8_FLAG, 8);
    centralHeader.writeUInt16LE(ZIP_METHOD_DEFLATE, 10);
    centralHeader.writeUInt16LE(ZIP_DOS_TIME, 12);
    centralHeader.writeUInt16LE(ZIP_DOS_DATE, 14);
    centralHeader.writeUInt32LE(crc32, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(fileNameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra field length
    centralHeader.writeUInt16LE(0, 32); // file comment length
    centralHeader.writeUInt16LE(0, 34); // disk number start
    centralHeader.writeUInt16LE(0, 36); // internal file attributes
    centralHeader.writeUInt32LE(0, 38); // external file attributes
    centralHeader.writeUInt32LE(offset, 42); // relative offset of local header

    centralParts.push(centralHeader, fileNameBuf);
    offset += localHeader.length + fileNameBuf.length + compressed.length;
  }

  const centralDirSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const centralDirOffset = offset;

  // End of Central Directory Record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // PK\x05\x06
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // disk with central dir
  eocd.writeUInt16LE(entries.length, 8); // entries on this disk
  eocd.writeUInt16LE(entries.length, 10); // total entries
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(centralDirOffset, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, ...centralParts, eocd]);
};

const normalizeText = (value: string | undefined): string => {
  if (typeof value !== "string" || value.length === 0) return "";
  return value
    .replace(ILLEGAL_XML_CONTROL_RE, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ {2,}/g, " ")
    .trim();
};

const formatDateRange = (
  startDate?: string,
  endDate?: string,
  current?: boolean,
): string => {
  const start = normalizeText(startDate);
  const end = current ? "Present" : normalizeText(endDate);
  if (start && end) return `${start} - ${end}`;
  if (start) return start;
  if (end) return end;
  return "";
};

interface RunOptions {
  bold?: boolean;
  italic?: boolean;
  color?: string;
  size?: number; // half-points
}

const renderRun = (text: string, opts: RunOptions = {}): string => {
  const props: string[] = [];
  if (opts.bold) props.push("<w:b/>");
  if (opts.italic) props.push("<w:i/>");
  if (opts.color) props.push(`<w:color w:val="${opts.color}"/>`);
  if (opts.size !== undefined) {
    props.push(`<w:sz w:val="${opts.size}"/><w:szCs w:val="${opts.size}"/>`);
  }

  const rPr = props.length > 0 ? `<w:rPr>${props.join("")}</w:rPr>` : "";
  return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
};

interface ExternalRelationship {
  id: string;
  url: string;
}

const createHyperlinkRegistry = () => {
  const urlToId = new Map<string, string>();
  const relationships: ExternalRelationship[] = [];
  let nextId = 2; // rId1 is reserved for styles.xml

  const register = (rawUrl: string): string | null => {
    const trimmed = rawUrl.trim();
    if (!isSafeHttpUrl(trimmed)) return null;

    const existing = urlToId.get(trimmed);
    if (existing) return existing;

    const id = `rId${nextId++}`;
    urlToId.set(trimmed, id);
    relationships.push({ id, url: trimmed });
    return id;
  };

  return { register, relationships };
};

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial" w:eastAsia="Calibri"/>
        <w:color w:val="${COLORS.body}"/>
        <w:sz w:val="19"/>
        <w:szCs w:val="19"/>
        <w:lang w:val="en-US"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:before="0" w:after="40" w:line="240" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
    <w:pPr>
      <w:spacing w:before="0" w:after="40" w:line="240" w:lineRule="auto"/>
    </w:pPr>
    <w:rPr>
      <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial" w:eastAsia="Calibri"/>
      <w:color w:val="${COLORS.body}"/>
      <w:sz w:val="19"/>
      <w:szCs w:val="19"/>
    </w:rPr>
  </w:style>
  <w:style w:type="character" w:styleId="Hyperlink">
    <w:name w:val="Hyperlink"/>
    <w:uiPriority w:val="99"/>
    <w:unhideWhenUsed/>
    <w:rPr>
      <w:color w:val="${COLORS.link}"/>
      <w:u w:val="single"/>
    </w:rPr>
  </w:style>
</w:styles>`;

const buildDocumentRelsXml = (relationships: ExternalRelationship[]): string => {
  const entries = [
    `  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
    ...relationships.map(
      (rel) =>
        `  <Relationship Id="${rel.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(rel.url)}" TargetMode="External"/>`,
    ),
  ];

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${entries.join("\n")}
</Relationships>`;
};

/**
 * Generates a strictly score-free, ATS-friendly, single-column A4 OOXML `.docx`
 * resume with zero third-party dependencies, zero photos, and zero layout tables.
 */
export const generateCvDocx = async (rawDraft: CvDraft): Promise<Buffer> => {
  const draft = sanitizeCvDraft(rawDraft);
  const fullName = normalizeText(draft.header.fullName) || "Candidate";
  const headline = normalizeText(draft.header.headline);

  const hyperlinks = createHyperlinkRegistry();
  const bodyParagraphs: string[] = [];

  const renderHyperlink = (label: string, url: string, size: number): string => {
    const relId = hyperlinks.register(url);
    if (!relId) return "";
    const safeLabel = normalizeText(label) || url.trim();
    return `<w:hyperlink r:id="${relId}" w:history="1"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/><w:color w:val="${COLORS.link}"/><w:u w:val="single"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escapeXml(safeLabel)}</w:t></w:r></w:hyperlink>`;
  };

  const renderSectionHeading = (title: string): void => {
    const headingText = normalizeText(title).toUpperCase();
    bodyParagraphs.push(
      `<w:p><w:pPr><w:keepNext/><w:spacing w:before="180" w:after="80"/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="3" w:color="${COLORS.divider}"/></w:pBdr></w:pPr>${renderRun(headingText, { bold: true, color: COLORS.primary, size: 21 })}</w:p>`,
    );
  };

  const renderTitleWithDate = (
    leftText: string,
    dateText: string,
    opts: { spaceBefore?: number; keepNext?: boolean; size?: number } = {},
  ): void => {
    const before = opts.spaceBefore ?? 0;
    const size = opts.size ?? 20;
    const keepNext = opts.keepNext ? "<w:keepNext/>" : "";
    const tabs = dateText
      ? `<w:tabs><w:tab w:val="right" w:pos="${CONTENT_WIDTH_TWIPS}"/></w:tabs>`
      : "";
    const dateRun = dateText
      ? `<w:r><w:tab/></w:r>${renderRun(dateText, { color: COLORS.muted, size: 18 })}`
      : "";

    bodyParagraphs.push(
      `<w:p><w:pPr>${keepNext}${tabs}<w:spacing w:before="${before}" w:after="20"/></w:pPr>${renderRun(leftText, { bold: true, color: COLORS.primary, size })}${dateRun}</w:p>`,
    );
  };

  const renderBullet = (rawText: string): void => {
    const text = normalizeText(rawText);
    if (!text) return;
    bodyParagraphs.push(
      `<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="360"/></w:tabs><w:ind w:left="360" w:hanging="180"/><w:spacing w:before="0" w:after="30" w:line="240" w:lineRule="auto"/></w:pPr>${renderRun("•", { color: COLORS.body, size: 19 })}<w:r><w:tab/></w:r>${renderRun(text, { color: COLORS.body, size: 19 })}</w:p>`,
    );
  };

  const renderInlineLinks = (
    links: CvHeaderLink[],
    size: number,
    opts: { bottomRule?: boolean; spaceAfter?: number } = {},
  ): boolean => {
    const safeLinks = links
      .filter((l) => isSafeHttpUrl(l.url))
      .map((l) => ({
        label: normalizeText(l.label) || l.url.trim(),
        url: l.url.trim(),
      }))
      .filter((l) => l.label.length > 0 && l.url.length > 0);

    if (safeLinks.length === 0) return false;

    const pieces: string[] = [];
    safeLinks.forEach((item, index) => {
      if (index > 0) {
        pieces.push(renderRun(" | ", { color: COLORS.muted, size }));
      }
      const hyperlinkXml = renderHyperlink(item.label, item.url, size);
      if (hyperlinkXml) pieces.push(hyperlinkXml);
    });

    const pBdr = opts.bottomRule
      ? `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="6" w:color="${COLORS.primary}"/></w:pBdr>`
      : "";
    const after = opts.spaceAfter ?? 40;
    bodyParagraphs.push(
      `<w:p><w:pPr><w:spacing w:before="0" w:after="${after}"/>${pBdr}</w:pPr>${pieces.join("")}</w:p>`,
    );
    return true;
  };

  // 1. Header
  const headerParagraphStartIndex = bodyParagraphs.length;
  const headerHasLinks = draft.header.links.some((l) => isSafeHttpUrl(l.url));
  const contactParts = [
    normalizeText(draft.header.email),
    normalizeText(draft.header.phone),
    normalizeText(draft.header.location),
  ].filter(Boolean);

  const nameIsLast = !headline && contactParts.length === 0 && !headerHasLinks;
  const headlineIsLast = Boolean(headline) && contactParts.length === 0 && !headerHasLinks;
  const contactIsLast = contactParts.length > 0 && !headerHasLinks;

  const headerRuleXml = `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="6" w:color="${COLORS.primary}"/></w:pBdr>`;

  bodyParagraphs.push(
    `<w:p><w:pPr><w:spacing w:before="0" w:after="${nameIsLast ? 80 : 30}"/>${nameIsLast ? headerRuleXml : ""}</w:pPr>${renderRun(fullName, { bold: true, color: COLORS.primary, size: 36 })}</w:p>`,
  );

  if (headline) {
    bodyParagraphs.push(
      `<w:p><w:pPr><w:spacing w:before="0" w:after="${headlineIsLast ? 80 : 40}"/>${headlineIsLast ? headerRuleXml : ""}</w:pPr>${renderRun(headline, { color: COLORS.muted, size: 21 })}</w:p>`,
    );
  }

  if (contactParts.length > 0) {
    bodyParagraphs.push(
      `<w:p><w:pPr><w:spacing w:before="0" w:after="${contactIsLast ? 80 : 30}"/>${contactIsLast ? headerRuleXml : ""}</w:pPr>${renderRun(contactParts.join(" | "), { color: COLORS.body, size: 18 })}</w:p>`,
    );
  }

  if (headerHasLinks) {
    const rendered = renderInlineLinks(draft.header.links, 18, {
      bottomRule: true,
      spaceAfter: 80,
    });
    if (!rendered && bodyParagraphs.length > headerParagraphStartIndex) {
      const lastIdx = bodyParagraphs.length - 1;
      bodyParagraphs[lastIdx] = bodyParagraphs[lastIdx].replace(
        "</w:pPr>",
        `${headerRuleXml}</w:pPr>`,
      );
    }
  }

  // 2. Professional Summary
  const summary = normalizeText(draft.summary);
  if (summary) {
    renderSectionHeading("Professional Summary");
    bodyParagraphs.push(
      `<w:p><w:pPr><w:spacing w:before="0" w:after="60" w:line="250" w:lineRule="auto"/></w:pPr>${renderRun(summary, { color: COLORS.body, size: 19 })}</w:p>`,
    );
  }

  // 3. Technical Skills (strictly score-free)
  const skillGroups = draft.skillGroups
    .map((group) => ({
      category: normalizeText(group.category) || "Technical Skills",
      skills: group.skills.map(normalizeText).filter(Boolean),
    }))
    .filter((group) => group.skills.length > 0);

  if (skillGroups.length > 0) {
    renderSectionHeading("Technical Skills");
    for (const group of skillGroups) {
      bodyParagraphs.push(
        `<w:p><w:pPr><w:spacing w:before="0" w:after="40" w:line="240" w:lineRule="auto"/></w:pPr>${renderRun(`${group.category}: `, { bold: true, color: COLORS.primary, size: 19 })}${renderRun(group.skills.join(", "), { color: COLORS.body, size: 19 })}</w:p>`,
      );
    }
  }

  // 4. Work Experience
  if (draft.experience.length > 0) {
    renderSectionHeading("Work Experience");
    draft.experience.forEach((exp, index) => {
      const role = normalizeText(exp.role);
      const company = normalizeText(exp.company);
      const location = normalizeText(exp.location);
      const title = location
        ? `${role} - ${company}, ${location}`
        : `${role} - ${company}`;
      const dateRange = formatDateRange(exp.startDate, exp.endDate, exp.current);

      renderTitleWithDate(title, dateRange, {
        spaceBefore: index > 0 ? 100 : 0,
        keepNext: exp.bullets.length > 0,
        size: 20,
      });

      for (const bullet of exp.bullets) {
        renderBullet(bullet);
      }
    });
  }

  // 5. Projects
  if (draft.projects.length > 0) {
    renderSectionHeading("Projects");
    draft.projects.forEach((project, index) => {
      const projectName = normalizeText(project.name) || "Project";
      const projectLinks: Array<{ label: string; url: string }> = [];
      if (project.repoUrl && isSafeHttpUrl(project.repoUrl)) {
        projectLinks.push({ label: "[GitHub]", url: project.repoUrl.trim() });
      }
      if (project.liveDemoUrl && isSafeHttpUrl(project.liveDemoUrl)) {
        projectLinks.push({ label: "[Live Demo]", url: project.liveDemoUrl.trim() });
      }

      const techStack = project.techStack.map(normalizeText).filter(Boolean);
      const hasFollowingContent = techStack.length > 0 || project.highlights.length > 0;

      const titleRuns: string[] = [
        renderRun(projectName, { bold: true, color: COLORS.primary, size: 20 }),
      ];
      for (const item of projectLinks) {
        const linkXml = renderHyperlink(item.label, item.url, 18);
        if (linkXml) {
          titleRuns.push(renderRun("  ", { color: COLORS.muted, size: 18 }));
          titleRuns.push(linkXml);
        }
      }

      bodyParagraphs.push(
        `<w:p><w:pPr>${hasFollowingContent ? "<w:keepNext/>" : ""}<w:spacing w:before="${index > 0 ? 100 : 0}" w:after="20"/></w:pPr>${titleRuns.join("")}</w:p>`,
      );

      if (techStack.length > 0) {
        bodyParagraphs.push(
          `<w:p><w:pPr>${project.highlights.length > 0 ? "<w:keepNext/>" : ""}<w:spacing w:before="0" w:after="30"/></w:pPr>${renderRun(`Tech Stack: ${techStack.join(", ")}`, { italic: true, color: COLORS.muted, size: 18 })}</w:p>`,
        );
      }

      for (const highlight of project.highlights) {
        renderBullet(highlight);
      }
    });
  }

  // 6. Education (supports multiple institutions and verbatim result strings)
  if (draft.education.length > 0) {
    renderSectionHeading("Education");
    draft.education.forEach((edu, index) => {
      const institution = normalizeText(edu.institution);
      const dateRange = formatDateRange(edu.startDate, edu.endDate, edu.current);
      const degreeParts = [
        normalizeText(edu.degree),
        normalizeText(edu.fieldOfStudy),
      ].filter(Boolean);
      const resultText = normalizeText(edu.result);
      const description = normalizeText(edu.description);

      renderTitleWithDate(institution, dateRange, {
        spaceBefore: index > 0 ? 100 : 0,
        keepNext: degreeParts.length > 0 || Boolean(resultText) || Boolean(description),
        size: 20,
      });

      if (degreeParts.length > 0) {
        bodyParagraphs.push(
          `<w:p><w:pPr><w:spacing w:before="0" w:after="20"/></w:pPr>${renderRun(degreeParts.join(" in "), { color: COLORS.body, size: 19 })}</w:p>`,
        );
      }

      if (resultText) {
        bodyParagraphs.push(
          `<w:p><w:pPr><w:spacing w:before="0" w:after="20"/></w:pPr>${renderRun("Result: ", { bold: true, color: COLORS.primary, size: 18 })}${renderRun(resultText, { color: COLORS.body, size: 18 })}</w:p>`,
        );
      }

      if (description) {
        bodyParagraphs.push(
          `<w:p><w:pPr><w:spacing w:before="0" w:after="30" w:line="240" w:lineRule="auto"/></w:pPr>${renderRun(description, { color: COLORS.muted, size: 18 })}</w:p>`,
        );
      }
    });
  }

  // 7. Achievements & Certifications
  if (draft.achievements.length > 0) {
    renderSectionHeading("Achievements & Certifications");
    draft.achievements.forEach((ach, index) => {
      const title = normalizeText(ach.title);
      const hasProof = Boolean(ach.proofUrl && isSafeHttpUrl(ach.proofUrl));
      const metaParts = [normalizeText(ach.issuer), normalizeText(ach.date)].filter(Boolean);
      const description = normalizeText(ach.description);

      const titleRuns: string[] = [
        renderRun(title, { bold: true, color: COLORS.primary, size: 20 }),
      ];
      if (hasProof && ach.proofUrl) {
        const proofXml = renderHyperlink("[View Proof]", ach.proofUrl, 18);
        if (proofXml) {
          titleRuns.push(renderRun("  ", { color: COLORS.muted, size: 18 }));
          titleRuns.push(proofXml);
        }
      }

      bodyParagraphs.push(
        `<w:p><w:pPr>${metaParts.length > 0 || description ? "<w:keepNext/>" : ""}<w:spacing w:before="${index > 0 ? 80 : 0}" w:after="20"/></w:pPr>${titleRuns.join("")}</w:p>`,
      );

      if (metaParts.length > 0) {
        bodyParagraphs.push(
          `<w:p><w:pPr><w:spacing w:before="0" w:after="20"/></w:pPr>${renderRun(metaParts.join(" | "), { color: COLORS.muted, size: 18 })}</w:p>`,
        );
      }

      if (description) {
        bodyParagraphs.push(
          `<w:p><w:pPr><w:spacing w:before="0" w:after="30" w:line="240" w:lineRule="auto"/></w:pPr>${renderRun(description, { color: COLORS.body, size: 18 })}</w:p>`,
        );
      }
    });
  }

  // 8. Additional Links
  if (draft.extraLinks.length > 0) {
    const safeExtraLinks = draft.extraLinks.filter((l) => isSafeHttpUrl(l.url));
    if (safeExtraLinks.length > 0) {
      renderSectionHeading("Additional Links");
      renderInlineLinks(safeExtraLinks, 18, { spaceAfter: 40 });
    }
  }

  const sectPr = `<w:sectPr><w:pgSz w:w="${PAGE_WIDTH_TWIPS}" w:h="${PAGE_HEIGHT_TWIPS}"/><w:pgMar w:top="${PAGE_MARGIN_TWIPS}" w:right="${PAGE_MARGIN_TWIPS}" w:bottom="${PAGE_MARGIN_TWIPS}" w:left="${PAGE_MARGIN_TWIPS}" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
${bodyParagraphs.join("\n")}
    ${sectPr}
  </w:body>
</w:document>`;

  const documentRelsXml = buildDocumentRelsXml(hyperlinks.relationships);

  return buildZipArchive([
    { name: "[Content_Types].xml", content: CONTENT_TYPES_XML },
    { name: "_rels/.rels", content: ROOT_RELS_XML },
    { name: "word/styles.xml", content: STYLES_XML },
    { name: "word/_rels/document.xml.rels", content: documentRelsXml },
    { name: "word/document.xml", content: documentXml },
  ]);
};
