import "../../../../test/setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inflateRawSync } from "node:zlib";
import { hasValidSignature } from "../../../lib/fileSignature";
import { escapeXml, generateCvDocx } from "../cvBuilder.docx";
import type { CvDraft } from "../cvBuilder.interface";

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

interface UnpackedZip {
  entries: Map<string, string>;
  entryCount: number;
  eocdOffset: number;
}

/**
 * Minimal offline ZIP reader that verifies EOCD, central directory entries,
 * local file headers, UTF-8 flag, uncompressed size, and CRC-32 for every entry.
 */
const unpackAndVerifyZip = (buffer: Buffer): UnpackedZip => {
  assert.equal(buffer.length >= 22, true, "ZIP buffer must be at least 22 bytes");
  assert.equal(buffer.readUInt32LE(0), 0x04034b50, "ZIP must start with PK\\x03\\x04");

  const minEocdOffset = Math.max(0, buffer.length - 22 - 0xffff);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minEocdOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  assert.notEqual(eocdOffset, -1, "Valid ZIP EOCD record (0x06054b50) not found");

  const diskEntries = buffer.readUInt16LE(eocdOffset + 8);
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);
  const commentLength = buffer.readUInt16LE(eocdOffset + 20);

  assert.equal(diskEntries, totalEntries, "Expected single-disk ZIP archive");
  assert.equal(
    eocdOffset + 22 + commentLength,
    buffer.length,
    "EOCD comment must end cleanly at EOF",
  );
  assert.equal(
    centralDirOffset + centralDirSize,
    eocdOffset,
    "Central directory must end exactly at EOCD",
  );

  const entries = new Map<string, string>();
  let cursor = centralDirOffset;

  for (let i = 0; i < totalEntries; i++) {
    assert.equal(
      buffer.readUInt32LE(cursor),
      0x02014b50,
      `Invalid central directory signature at entry ${i}`,
    );

    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const expectedCrc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const fileNameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const fileCommentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    assert.equal((flags & 0x0800) !== 0, true, "Expected UTF-8 bit flag 0x0800");

    const fileName = buffer
      .subarray(cursor + 46, cursor + 46 + fileNameLen)
      .toString("utf8");
    cursor += 46 + fileNameLen + extraLen + fileCommentLen;

    assert.equal(
      buffer.readUInt32LE(localHeaderOffset),
      0x04034b50,
      `Invalid local file header signature for ${fileName}`,
    );

    const localFlags = buffer.readUInt16LE(localHeaderOffset + 6);
    const localMethod = buffer.readUInt16LE(localHeaderOffset + 8);
    const localCrc = buffer.readUInt32LE(localHeaderOffset + 14);
    const localCompressedSize = buffer.readUInt32LE(localHeaderOffset + 18);
    const localUncompressedSize = buffer.readUInt32LE(localHeaderOffset + 22);
    const localFileNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);

    const localFileName = buffer
      .subarray(localHeaderOffset + 30, localHeaderOffset + 30 + localFileNameLen)
      .toString("utf8");

    assert.equal(localFileName, fileName, "Local and central header filenames must match");
    assert.equal(localFlags, flags, "Local and central header flags must match");
    assert.equal(localMethod, method, "Local and central header methods must match");
    assert.equal(localCrc, expectedCrc, `CRC mismatch in headers for ${fileName}`);
    assert.equal(
      localCompressedSize,
      compressedSize,
      `Compressed size mismatch for ${fileName}`,
    );
    assert.equal(
      localUncompressedSize,
      uncompressedSize,
      `Uncompressed size mismatch for ${fileName}`,
    );

    const dataStart = localHeaderOffset + 30 + localFileNameLen + localExtraLen;
    const compressedData = buffer.subarray(dataStart, dataStart + compressedSize);
    const payload =
      method === 8
        ? inflateRawSync(compressedData)
        : method === 0
          ? compressedData
          : (() => {
              throw new Error(`Unsupported ZIP method ${method} for ${fileName}`);
            })();

    assert.equal(payload.length, uncompressedSize, `Uncompressed length mismatch for ${fileName}`);
    assert.equal(computeCrc32(payload), expectedCrc, `CRC-32 verification failed for ${fileName}`);

    entries.set(fileName, payload.toString("utf8"));
  }

  assert.equal(cursor, eocdOffset, "Central directory cursor must reach EOCD");
  return { entries, entryCount: totalEntries, eocdOffset };
};

const unescapeXml = (value: string): string =>
  value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

const extractPlainText = (documentXml: string): string => {
  const matches = documentXml.matchAll(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g);
  const parts: string[] = [];
  for (const match of matches) {
    parts.push(unescapeXml(match[1] ?? ""));
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
};

const parseExternalRelationships = (relsXml: string): Map<string, string> => {
  const map = new Map<string, string>();
  const relRegex = /<Relationship\b([^>]+?)\/>/g;
  let match: RegExpExecArray | null;
  while ((match = relRegex.exec(relsXml)) !== null) {
    const attrs = match[1] ?? "";
    const id = attrs.match(/\bId="([^"]+)"/)?.[1];
    const type = attrs.match(/\bType="([^"]+)"/)?.[1];
    const target = attrs.match(/\bTarget="([^"]+)"/)?.[1];
    const mode = attrs.match(/\bTargetMode="([^"]+)"/)?.[1];
    if (
      id &&
      target &&
      mode === "External" &&
      type === "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink"
    ) {
      map.set(id, unescapeXml(target));
    }
  }
  return map;
};

const extractHyperlinkIds = (documentXml: string): string[] => {
  const ids: string[] = [];
  const regex = /<w:hyperlink\b[^>]*\br:id="([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(documentXml)) !== null) {
    if (match[1]) ids.push(match[1]);
  }
  return ids;
};

const assertValidUnescapedAmpersands = (xml: string, label: string): void => {
  const badAmp = /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/;
  assert.equal(badAmp.test(xml), false, `Found unescaped '&' in ${label}`);
  assert.equal(
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(xml),
    false,
    `Found illegal XML 1.0 control character in ${label}`,
  );
};

const REQUIRED_PARTS = [
  "[Content_Types].xml",
  "_rels/.rels",
  "word/styles.xml",
  "word/_rels/document.xml.rels",
  "word/document.xml",
] as const;

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const buildFullDraft = (): CvDraft => ({
  header: {
    fullName: "Asif Shahriar",
    headline: "Full-Stack Software Engineer — Distributed Systems",
    email: "asif@example.com",
    phone: "+880 1700-000000",
    location: "Dhaka, Bangladesh",
    links: [
      { label: "GitHub", url: "https://github.com/asifshahriar" },
      { label: "LinkedIn", url: "https://linkedin.com/in/asifshahriar" },
    ],
  },
  summary:
    "Engineer building reliable APIs and TypeScript web applications focused on clean architecture, observability, and maintainability.",
  skillGroups: [
    { category: "Languages", skills: ["TypeScript", "JavaScript", "SQL"] },
    { category: "Backend & Data", skills: ["Node.js", "Express", "PostgreSQL", "Prisma"] },
  ],
  experience: [
    {
      company: "Acme Systems",
      role: "Software Engineer",
      location: "Dhaka",
      startDate: "2024-01",
      current: true,
      bullets: [
        "Designed transactional webhook ingestion with idempotency keys and row-level locking.",
        "Built automated PDF/DOCX export pipelines for candidate resumes.",
      ],
    },
  ],
  projects: [
    {
      name: "talentgraph-api",
      description: "Evidence-backed hiring platform backend with strict validation and audit trails.",
      repoUrl: "https://github.com/asifshahriar/talentgraph-api",
      liveDemoUrl: "https://talentgraph.example.com",
      techStack: ["TypeScript", "Express", "PostgreSQL", "Prisma"],
      highlights: [
        "Implemented modular REST services with Zod validation and transactional persistence.",
        "Built deterministic fallback generation when external LLM providers are unavailable.",
      ],
    },
    {
      name: "notes-cli",
      repoUrl: "https://github.com/asifshahriar/notes-cli",
      techStack: ["TypeScript", "Node.js"],
      highlights: ["Built with TypeScript."],
    },
  ],
  education: [
    {
      institution: "Bangladesh University of Engineering and Technology",
      degree: "B.Sc.",
      fieldOfStudy: "Computer Science and Engineering",
      startDate: "2020-01",
      endDate: "2024-05",
      result: "CGPA 3.88 / 4.00",
      description: "Focused on distributed systems and database internals.",
    },
    {
      institution: "Notre Dame College",
      degree: "HSC",
      fieldOfStudy: "Science",
      startDate: "2017-07",
      endDate: "2019-06",
      result: "GPA 5.00 / 5.00",
    },
  ],
  achievements: [
    {
      title: "ICPC Regional Finalist",
      issuer: "ICPC Foundation",
      date: "2023",
      description: "Ranked among top university teams in the Dhaka regional contest.",
      proofUrl: "https://drive.google.com/file/d/icpc-certificate-2023/view",
    },
  ],
  languages: [
    { language: "Bangla", proficiency: "Native" },
    { language: "English", proficiency: "Professional Working Proficiency" },
  ],
  extraLinks: [{ label: "Portfolio", url: "https://asifshahriar.dev" }],
});

describe("cvBuilder.docx", () => {
  it("escapeXml strips illegal XML 1.0 control characters and escapes all 5 XML entities", () => {
    const raw = "A & B < C > D \"E\" 'F'\u0000\u0007\u0008\u000B\u000C\u001F\u007F\t\nG";
    assert.equal(
      escapeXml(raw),
      "A &amp; B &lt; C &gt; D &quot;E&quot; &apos;F&apos;\t\nG",
    );
    assert.equal(escapeXml(""), "");
  });

  it("generates a valid OOXML DOCX archive for a full realistic CvDraft with clickable external hyperlinks", async () => {
    const docx = await generateCvDocx(buildFullDraft());
    assert.equal(Buffer.isBuffer(docx), true);
    assert.equal(hasValidSignature(docx, DOCX_MIME), true);

    const unpacked = unpackAndVerifyZip(docx);
    assert.equal(unpacked.entryCount, REQUIRED_PARTS.length);
    for (const part of REQUIRED_PARTS) {
      assert.equal(unpacked.entries.has(part), true, `Missing required OOXML part: ${part}`);
    }

    const stylesXml = unpacked.entries.get("word/styles.xml")!;
    const relsXml = unpacked.entries.get("word/_rels/document.xml.rels")!;
    const documentXml = unpacked.entries.get("word/document.xml")!;

    for (const part of REQUIRED_PARTS) {
      assertValidUnescapedAmpersands(unpacked.entries.get(part)!, part);
    }

    // Styles & layout assertions
    assert.equal(stylesXml.includes('w:styleId="Normal"'), true);
    assert.equal(stylesXml.includes('w:styleId="Hyperlink"'), true);
    assert.equal(documentXml.includes('<w:pgSz w:w="11906" w:h="16838"/>'), true);
    assert.equal(documentXml.includes('w:top="720" w:right="720" w:bottom="720" w:left="720"'), true);
    assert.equal(documentXml.includes("<w:keepNext/>"), true);
    assert.equal(documentXml.includes('<w:ind w:left="360" w:hanging="180"/>'), true);
    assert.equal(documentXml.includes("<w:tbl"), false, "Must not use layout tables");
    assert.equal(documentXml.includes("<w:drawing"), false, "Must not embed photos");

    // Relationships & clickable hyperlinks
    assert.equal(
      relsXml.includes(
        'Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"',
      ),
      true,
    );
    const externalRels = parseExternalRelationships(relsXml);
    const hyperlinkIds = extractHyperlinkIds(documentXml);
    assert.equal(hyperlinkIds.length >= 7, true, "Expected header, project, proof, and extra hyperlinks");

    for (const id of hyperlinkIds) {
      assert.equal(externalRels.has(id), true, `Hyperlink ${id} missing external relationship`);
    }

    const resolvedUrls = new Set(externalRels.values());
    assert.equal(resolvedUrls.has("https://github.com/asifshahriar"), true);
    assert.equal(resolvedUrls.has("https://linkedin.com/in/asifshahriar"), true);
    assert.equal(resolvedUrls.has("https://github.com/asifshahriar/talentgraph-api"), true);
    assert.equal(resolvedUrls.has("https://talentgraph.example.com"), true);
    assert.equal(resolvedUrls.has("https://github.com/asifshahriar/notes-cli"), true);
    assert.equal(
      resolvedUrls.has("https://drive.google.com/file/d/icpc-certificate-2023/view"),
      true,
    );
    assert.equal(resolvedUrls.has("https://asifshahriar.dev"), true);

    // Content & section ordering
    const text = extractPlainText(documentXml);
    const expectedOrder = [
      "ASIF SHAHRIAR",
      "PROFESSIONAL SUMMARY",
      "SKILLS",
      "WORK EXPERIENCE",
      "PROJECTS",
      "talentgraph-api",
      "Live Demo",
      "GitHub",
      "Evidence-backed hiring platform backend with strict validation and audit trails.",
      "notes-cli",
      "EDUCATION",
      "Bangladesh University of Engineering and Technology",
      "CGPA 3.88 / 4.00",
      "Notre Dame College",
      "GPA 5.00 / 5.00",
      "ACHIEVEMENTS & CERTIFICATIONS",
      "ICPC Regional Finalist",
      "View Proof",
      "LANGUAGES",
      "Bangla: Native | English: Professional Working Proficiency",
      "ADDITIONAL LINKS",
      "Portfolio",
    ];

    let lastIndex = -1;
    for (const marker of expectedOrder) {
      const idx = text.indexOf(marker, Math.max(0, lastIndex));
      assert.notEqual(idx, -1, `Expected "${marker}" in rendered DOCX text`);
      lastIndex = idx;
    }
  });

  it("properly escapes XML entities and strips control characters in content and URL query strings", async () => {
    const specialDraft: CvDraft = {
      header: {
        fullName: "R&D <Engineer> \"Quoted\" 'Name'\u0007",
        email: "dev@example.com",
        links: [{ label: "Site & Blog", url: "https://example.com/blog?tag=ts&sort=desc" }],
      },
      summary: "Built A & B <services> with \"strict\" 'validation'\u0000\u001F.",
      skillGroups: [{ category: "Core & Tools", skills: ["C++", "Node.js"] }],
      experience: [
        {
          company: "AT&T <Labs> \"Core\" 'Unit'\u000B",
          role: "R&D Engineer",
          startDate: "2023-01",
          current: true,
          bullets: ["Shipped APIs for partners & vendors with <10ms latency."],
        },
      ],
      projects: [
        {
          name: "alpha&beta <cli> \"v2\" 'pro'",
          repoUrl: "https://github.com/org/repo?ref=main&view=code",
          liveDemoUrl: "https://example.com/demo?a=1&b=2&mode=live",
          techStack: ["TypeScript"],
          highlights: ["Handled <xml> & \"quotes\" safely."],
        },
      ],
      education: [],
      achievements: [],
      extraLinks: [],
    };

    const docx = await generateCvDocx(specialDraft);
    assert.equal(hasValidSignature(docx, DOCX_MIME), true);

    const unpacked = unpackAndVerifyZip(docx);
    const relsXml = unpacked.entries.get("word/_rels/document.xml.rels")!;
    const documentXml = unpacked.entries.get("word/document.xml")!;

    assertValidUnescapedAmpersands(relsXml, "word/_rels/document.xml.rels");
    assertValidUnescapedAmpersands(documentXml, "word/document.xml");

    assert.equal(
      relsXml.includes('Target="https://example.com/demo?a=1&amp;b=2&amp;mode=live"'),
      true,
    );
    assert.equal(
      relsXml.includes('Target="https://github.com/org/repo?ref=main&amp;view=code"'),
      true,
    );
    assert.equal(documentXml.includes("AT&amp;T &lt;Labs&gt; &quot;Core&quot; &apos;Unit&apos;"), true);
    assert.equal(
      documentXml.includes("alpha&amp;beta &lt;cli&gt; &quot;v2&quot; &apos;pro&apos;"),
      true,
    );
  });

  it("defensively strips TalentGraph scores and unsafe URLs while keeping academic result intact", async () => {
    const leakyDraft: CvDraft = {
      header: {
        fullName: "Ada Lovelace",
        headline: "Backend Engineer (TalentGraph score: 91/100)",
        email: "ada@example.com",
        links: [{ label: "Bad Link", url: "javascript:alert(1)" }],
      },
      summary: "Strong API developer (88%) with rubric score: 69/75.",
      skillGroups: [{ category: "Frontend", skills: ["React (88%)", "TypeScript"] }],
      experience: [],
      projects: [
        {
          name: "core-api",
          repoUrl: "https://github.com/ada/core-api",
          liveDemoUrl: "javascript:void(0)",
          techStack: ["React (88%)"],
          highlights: ["Delivered REST API (TalentGraph score: 91/100)."],
        },
      ],
      education: [
        {
          institution: "BUET",
          degree: "B.Sc.",
          fieldOfStudy: "CSE",
          result: "CGPA 3.88 / 4.00",
        },
      ],
      achievements: [
        {
          title: "Top Performer",
          proofUrl: "data:text/html,<script>alert(1)</script>",
        },
      ],
      extraLinks: [{ label: "Unsafe", url: "javascript:alert(2)" }],
    };

    const docx = await generateCvDocx(leakyDraft);
    assert.equal(hasValidSignature(docx, DOCX_MIME), true);

    const unpacked = unpackAndVerifyZip(docx);
    const relsXml = unpacked.entries.get("word/_rels/document.xml.rels")!;
    const documentXml = unpacked.entries.get("word/document.xml")!;
    const text = extractPlainText(documentXml);

    assert.equal(text.includes("React"), true);
    assert.equal(text.includes("CGPA 3.88 / 4.00"), true);
    assert.equal(text.includes("88%"), false);
    assert.equal(text.includes("91/100"), false);
    assert.equal(text.toLowerCase().includes("talentgraph score"), false);
    assert.equal(text.toLowerCase().includes("rubric score"), false);
    assert.equal(relsXml.toLowerCase().includes("javascript:"), false);
    assert.equal(relsXml.toLowerCase().includes("data:text/html"), false);
    assert.equal(documentXml.toLowerCase().includes("javascript:"), false);
  });

  it("omits empty optional sections for a minimal draft", async () => {
    const minimalDraft: CvDraft = {
      header: {
        fullName: "Grace Hopper",
        email: "grace@example.com",
        links: [],
      },
      summary: "",
      skillGroups: [],
      experience: [],
      projects: [],
      education: [
        {
          institution: "Yale University",
          degree: "Ph.D.",
          fieldOfStudy: "Mathematics",
        },
      ],
      achievements: [],
      extraLinks: [],
    };

    const docx = await generateCvDocx(minimalDraft);
    assert.equal(hasValidSignature(docx, DOCX_MIME), true);

    const unpacked = unpackAndVerifyZip(docx);
    const documentXml = unpacked.entries.get("word/document.xml")!;
    const text = extractPlainText(documentXml);

    assert.equal(text.includes("GRACE HOPPER"), true);
    assert.equal(text.includes("Yale University"), true);
    assert.equal(text.includes("PROFESSIONAL SUMMARY"), false);
    assert.equal(text.includes("SKILLS"), false);
    assert.equal(text.includes("WORK EXPERIENCE"), false);
    assert.equal(text.includes("PROJECTS"), false);
    assert.equal(text.includes("ACHIEVEMENTS"), false);
    assert.equal(text.includes("LANGUAGES"), false);
    assert.equal(text.includes("ADDITIONAL LINKS"), false);
    assert.equal(extractHyperlinkIds(documentXml).length, 0);
  });

  it("generates a valid DOCX archive for a large draft (10 projects, 4 education, 3 experience)", async () => {
    const largeDraft: CvDraft = {
      header: {
        fullName: "Linus Torvalds",
        headline: "Principal Systems Architect",
        email: "linus@example.com",
        location: "Portland, OR",
        links: [{ label: "GitHub", url: "https://github.com/torvalds" }],
      },
      summary:
        "Experienced systems engineer delivering scalable infrastructure, distributed services, and resilient developer tooling across multiple production platforms.",
      skillGroups: [
        { category: "Languages", skills: ["C", "TypeScript", "Go", "Rust", "SQL"] },
        { category: "Infrastructure", skills: ["Linux", "Docker", "Kubernetes", "PostgreSQL", "Redis"] },
      ],
      experience: Array.from({ length: 3 }, (_, idx) => ({
        company: `Engineering Corp ${idx + 1}`,
        role: `Senior Engineer ${idx + 1}`,
        location: "Remote",
        startDate: `202${idx}-01`,
        endDate: `202${idx + 1}-01`,
        bullets: [
          "Architected high-throughput message processing services handling concurrent workloads.",
          "Led database query tuning and indexing reviews to maintain predictable latency.",
          "Mentored backend engineers on defensive validation and automated testing.",
        ],
      })),
      projects: Array.from({ length: 10 }, (_, idx) => ({
        name: `distributed-project-${idx + 1}`,
        repoUrl: `https://github.com/torvalds/distributed-project-${idx + 1}`,
        liveDemoUrl: `https://project-${idx + 1}.example.com`,
        techStack: ["TypeScript", "Node.js", "PostgreSQL", "Redis"],
        highlights: [
          `Designed modular service boundary and transactional state management for project ${idx + 1}.`,
          "Implemented structured error handling, schema validation, and deterministic fallbacks.",
          "Documented deployment configuration and reproducible offline unit test harnesses.",
        ],
      })),
      education: Array.from({ length: 4 }, (_, idx) => ({
        institution: `University Institute ${idx + 1}`,
        degree: "Degree Program",
        fieldOfStudy: "Computer Science",
        startDate: `201${idx}-01`,
        endDate: `201${idx + 3}-12`,
        result: `CGPA 3.${80 + idx} / 4.00`,
      })),
      achievements: [
        {
          title: "Open Source Systems Award",
          issuer: "Tech Foundation",
          date: "2024",
          proofUrl: "https://drive.google.com/file/d/award-proof/view",
        },
      ],
      extraLinks: [{ label: "Docs", url: "https://example.com/docs" }],
    };

    const docx = await generateCvDocx(largeDraft);
    assert.equal(hasValidSignature(docx, DOCX_MIME), true);

    const unpacked = unpackAndVerifyZip(docx);
    const relsXml = unpacked.entries.get("word/_rels/document.xml.rels")!;
    const documentXml = unpacked.entries.get("word/document.xml")!;
    const text = extractPlainText(documentXml);

    assertValidUnescapedAmpersands(relsXml, "word/_rels/document.xml.rels");
    assertValidUnescapedAmpersands(documentXml, "word/document.xml");

    const externalRels = parseExternalRelationships(relsXml);
    const hyperlinkIds = extractHyperlinkIds(documentXml);
    assert.equal(hyperlinkIds.length, 23); // 1 header + 20 project + 1 achievement + 1 extra
    for (const id of hyperlinkIds) {
      assert.equal(externalRels.has(id), true, `Missing external relationship for ${id}`);
    }

    assert.equal(text.includes("distributed-project-10"), true);
    assert.equal(text.includes("University Institute 4"), true);
    assert.equal(text.includes("Engineering Corp 3"), true);
    assert.equal(text.includes("CGPA 3.83 / 4.00"), true);
  });
});
