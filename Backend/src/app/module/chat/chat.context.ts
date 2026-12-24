import type { SubscriptionTier } from "../../../generated/prisma/enums";
import { prisma as defaultPrisma } from "../../lib/prisma";
import { isJobOpen } from "../../shared/policies/jobPolicy";
import { getMonthlySyncLimit } from "../payment/payment.plans";
import type { ChatContextBuilder, ChatPrismaClient } from "./chat.interface";

export const MAX_CHAT_CONTEXT_CHARS = 6_000;

const UNTRUSTED_TAG_PATTERN = /<\/?\s*UNTRUSTED_CONTEXT_DATA\b[^>]*>/gi;
const CONTROL_CHAR_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const MAX_SKILLS = 8;
const MAX_EVIDENCE_PER_SKILL = 2;
const MAX_EVIDENCE_DESC_CHARS = 140;
const MAX_MATCH_EXPLANATION_CHARS = 160;
const MAX_REQUIREMENTS = 15;
const MAX_TOP_APPLICANTS = 5;
const MAX_PER_SKILL_BREAKDOWN = 10;
const MAX_COMPARISONS = 2;

const KNOWN_SUBSCRIPTION_TIERS = new Set<string>([
  "FREE",
  "PRO",
  "TEAM",
  "PREMIUM",
  "STARTER",
  "GROWTH",
  "PAY_PER_JOB",
]);

export const sanitizeUntrustedText = (text: string, maxLen: number): string => {
  if (typeof text !== "string" || maxLen <= 0) return "";
  const cleaned = text
    .replace(UNTRUSTED_TAG_PATTERN, " ")
    .replace(CONTROL_CHAR_PATTERN, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen).trimEnd();
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));

const round2 = (value: unknown): number | null => {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Number(value.toFixed(2));
};

const toIsoStringOrNull = (value: unknown): string | null => {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
  }
  return null;
};

const safeString = (value: unknown, maxLen: number): string =>
  typeof value === "string" ? sanitizeUntrustedText(value, maxLen) : "";

const safeOptionalString = (value: unknown, maxLen: number): string | null => {
  if (typeof value !== "string") return null;
  const cleaned = sanitizeUntrustedText(value, maxLen);
  return cleaned.length > 0 ? cleaned : null;
};

const safeSyncLimit = (tier: unknown): number => {
  const normalized =
    typeof tier === "string" && KNOWN_SUBSCRIPTION_TIERS.has(tier)
      ? (tier as SubscriptionTier)
      : "FREE";
  return getMonthlySyncLimit(normalized);
};

type CompactEvidence = {
  type: string;
  sourceUrl: string;
  extractedScore: number | null;
  description?: string;
};

type CompactDossier = {
  rubricScore?: number;
  gitMetricsTotal?: number;
  rubricBreakdown?: Record<string, number>;
  gitMetricsBreakdown?: Record<string, number>;
  multiRepoBonus?: number;
  repoCount?: number;
  verifiedEvidenceCount?: number;
  qualitySummary?: string;
  demonstratedConcepts?: string[];
  limitations?: string[];
};

type CompactSkill = {
  name: string;
  category: string;
  overallScore: number | null;
  rubricVersion: string | null;
  isFallbackScored: boolean;
  dossier?: CompactDossier;
  evidence?: CompactEvidence[];
};

type CompactRequirement = {
  skill: string;
  weight: number | null;
  minThreshold: number | null;
  isPreferred: boolean;
};

type CompactSkillGapItem = {
  skill: string;
  weight: number | null;
  minThreshold: number | null;
  isPreferred: boolean;
  candidateScore: number | "missing";
  meetsThreshold: boolean;
};

type CompactApplicant = {
  name: string;
  matchScore: number | null;
  status: string;
  matchExplanation?: string;
};

type CompactComparison = {
  candidateA: string;
  candidateB: string;
  winner: string;
  summary: string;
};

type CompactPerSkillItem = {
  skill: string;
  score: number | null;
  minThreshold: number | null;
  weight: number | null;
  isPreferred: boolean;
  metThreshold: boolean;
  status: string;
};

const extractNumericFields = (
  source: unknown,
  keys: readonly string[],
): Record<string, number> | undefined => {
  if (!isPlainObject(source)) return undefined;
  const result: Record<string, number> = {};
  let count = 0;
  for (const key of keys) {
    const val = round2(source[key]);
    if (val !== null) {
      result[key] = val;
      count += 1;
    }
  }
  return count > 0 ? result : undefined;
};

const extractCompactDossier = (raw: unknown): CompactDossier | undefined => {
  if (!isPlainObject(raw)) return undefined;
  const out: CompactDossier = {};
  let hasAny = false;

  const rubricScore = round2(raw.rubricScore);
  if (rubricScore !== null) {
    out.rubricScore = rubricScore;
    hasAny = true;
  }

  const gitBreakdownRaw = isPlainObject(raw.gitMetricsBreakdown) ? raw.gitMetricsBreakdown : null;
  if (gitBreakdownRaw) {
    const gitTotal = round2(gitBreakdownRaw.total);
    if (gitTotal !== null) {
      out.gitMetricsTotal = gitTotal;
      hasAny = true;
    }
    const gitSub = extractNumericFields(gitBreakdownRaw, [
      "authoredSubstance",
      "iterativeDepth",
      "verifiedConceptBreadth",
      "recency",
    ]);
    if (gitSub) {
      out.gitMetricsBreakdown = gitSub;
      hasAny = true;
    }
  }

  const rubricSub = extractNumericFields(raw.rubricBreakdown, [
    "codeQuality",
    "logicalProblemSolving",
    "topicDepth",
    "engineeringRigor",
    "architectureCreativity",
  ]);
  if (rubricSub) {
    out.rubricBreakdown = rubricSub;
    hasAny = true;
  }

  const multiRepoBonus = round2(raw.multiRepoBonus);
  if (multiRepoBonus !== null) {
    out.multiRepoBonus = multiRepoBonus;
    hasAny = true;
  }

  const repoCount = round2(raw.repoCount);
  if (repoCount !== null) {
    out.repoCount = repoCount;
    hasAny = true;
  }

  const verifiedEvidenceCount = round2(raw.verifiedEvidenceCount);
  if (verifiedEvidenceCount !== null) {
    out.verifiedEvidenceCount = verifiedEvidenceCount;
    hasAny = true;
  }

  const qualitySummary = safeOptionalString(raw.qualitySummary, 160);
  if (qualitySummary) {
    out.qualitySummary = qualitySummary;
    hasAny = true;
  }

  if (Array.isArray(raw.demonstratedConcepts)) {
    const concepts = raw.demonstratedConcepts
      .filter((item): item is string => typeof item === "string")
      .map((item) => sanitizeUntrustedText(item, 40))
      .filter(Boolean)
      .slice(0, 4);
    if (concepts.length > 0) {
      out.demonstratedConcepts = concepts;
      hasAny = true;
    }
  }

  if (Array.isArray(raw.limitations)) {
    const limitations = raw.limitations
      .filter((item): item is string => typeof item === "string")
      .map((item) => sanitizeUntrustedText(item, 80))
      .filter(Boolean)
      .slice(0, 3);
    if (limitations.length > 0) {
      out.limitations = limitations;
      hasAny = true;
    }
  }

  return hasAny ? out : undefined;
};

const extractCompactEvidence = (raw: unknown): CompactEvidence[] => {
  if (!Array.isArray(raw)) return [];
  const items: CompactEvidence[] = [];
  for (const entry of raw.slice(0, MAX_EVIDENCE_PER_SKILL)) {
    if (!isPlainObject(entry)) continue;
    const item: CompactEvidence = {
      type: safeString(entry.type, 40),
      sourceUrl: safeString(entry.sourceUrl, 240),
      extractedScore: round2(entry.extractedScore),
    };
    const description = safeOptionalString(entry.description, MAX_EVIDENCE_DESC_CHARS);
    if (description) {
      item.description = description;
    }
    items.push(item);
  }
  return items;
};

const extractCompactSkills = (raw: unknown): CompactSkill[] => {
  if (!Array.isArray(raw)) return [];
  const skills: CompactSkill[] = [];
  for (const entry of raw.slice(0, MAX_SKILLS)) {
    if (!isPlainObject(entry)) continue;
    const skillObj = isPlainObject(entry.skill) ? entry.skill : null;
    const name = skillObj ? safeString(skillObj.name, 60) : "";
    if (!name) continue;
    const compact: CompactSkill = {
      name,
      category: skillObj ? safeString(skillObj.category, 40) : "",
      overallScore: round2(entry.overallScore),
      rubricVersion: safeOptionalString(entry.rubricVersion, 20),
      isFallbackScored: Boolean(entry.isFallbackScored),
    };
    const dossier = extractCompactDossier(entry.dossier);
    if (dossier) {
      compact.dossier = dossier;
    }
    const evidence = extractCompactEvidence(entry.evidence);
    if (evidence.length > 0) {
      compact.evidence = evidence;
    }
    skills.push(compact);
  }
  return skills;
};

const extractCompactRequirements = (raw: unknown): CompactRequirement[] => {
  if (!Array.isArray(raw)) return [];
  const requirements: CompactRequirement[] = [];
  for (const req of raw.slice(0, MAX_REQUIREMENTS)) {
    if (!isPlainObject(req)) continue;
    const skillObj = isPlainObject(req.skill) ? req.skill : null;
    const skill = skillObj ? safeString(skillObj.name, 60) : "";
    if (!skill) continue;
    requirements.push({
      skill,
      weight: round2(req.weight),
      minThreshold: round2(req.minThreshold),
      isPreferred: Boolean(req.isPreferred),
    });
  }
  return requirements;
};

const extractCompactPerSkillBreakdown = (raw: unknown): CompactPerSkillItem[] => {
  if (!Array.isArray(raw)) return [];
  const items: CompactPerSkillItem[] = [];
  for (const entry of raw.slice(0, MAX_PER_SKILL_BREAKDOWN)) {
    if (!isPlainObject(entry)) continue;
    const skill = safeString(entry.skillName, 60);
    if (!skill) continue;
    items.push({
      skill,
      score: round2(entry.candidateScore),
      minThreshold: round2(entry.minThreshold),
      weight: round2(entry.weight),
      isPreferred: Boolean(entry.isPreferred),
      metThreshold: Boolean(entry.metThreshold),
      status: safeString(entry.status, 30),
    });
  }
  return items;
};

const summarizeIntegrityFlags = (
  raw: unknown,
): { integrityFlagCount: number; integrityFlagTypes: Record<string, number> } => {
  const integrityFlagTypes: Record<string, number> = {};
  if (!Array.isArray(raw)) {
    return { integrityFlagCount: 0, integrityFlagTypes };
  }
  for (const flag of raw) {
    if (!isPlainObject(flag)) continue;
    const typeKey = safeString(flag.type, 60) || "UNKNOWN";
    integrityFlagTypes[typeKey] = (integrityFlagTypes[typeKey] ?? 0) + 1;
  }
  return {
    integrityFlagCount: raw.length,
    integrityFlagTypes,
  };
};

const extractCompactComparisons = (raw: unknown): CompactComparison[] => {
  if (!Array.isArray(raw)) return [];
  const items: CompactComparison[] = [];
  for (const row of raw.slice(0, MAX_COMPARISONS)) {
    if (!isPlainObject(row)) continue;
    const candA = isPlainObject(row.candidateA) ? row.candidateA : null;
    const candB = isPlainObject(row.candidateB) ? row.candidateB : null;
    const verdict = isPlainObject(row.verdict) ? row.verdict : null;
    if (!verdict) continue;

    const idA = candA && typeof candA.id === "string" ? candA.id : "";
    const idB = candB && typeof candB.id === "string" ? candB.id : "";
    const nameA = candA ? safeString(candA.name, 80) : "Candidate A";
    const nameB = candB ? safeString(candB.name, 80) : "Candidate B";
    const winnerId = typeof verdict.winnerCandidateId === "string" ? verdict.winnerCandidateId : null;

    let winner = "TIE_OR_UNDECIDED";
    if (!verdict.isTie && winnerId) {
      if (winnerId === idA) winner = nameA;
      else if (winnerId === idB) winner = nameB;
    }

    items.push({
      candidateA: nameA,
      candidateB: nameB,
      winner,
      summary: safeString(verdict.summary, 180),
    });
  }
  return items;
};

const getLatestSyncIso = (repos: unknown): string | null => {
  if (!Array.isArray(repos)) return null;
  let latestMs = -1;
  let latestIso: string | null = null;
  for (const repo of repos) {
    if (!isPlainObject(repo)) continue;
    const iso = toIsoStringOrNull(repo.lastSyncedAt);
    if (!iso) continue;
    const ms = Date.parse(iso);
    if (ms > latestMs) {
      latestMs = ms;
      latestIso = iso;
    }
  }
  return latestIso;
};

const stripTagsFinal = (serialized: string): string =>
  serialized.replace(UNTRUSTED_TAG_PATTERN, " ");

const getSkillArrays = (payload: Record<string, unknown>): CompactSkill[][] => {
  const arrays: CompactSkill[][] = [];
  if (Array.isArray(payload.skills)) {
    arrays.push(payload.skills as CompactSkill[]);
  }
  if (isPlainObject(payload.candidate) && Array.isArray(payload.candidate.verifiedSkills)) {
    arrays.push(payload.candidate.verifiedSkills as CompactSkill[]);
  }
  return arrays;
};

const serializeContextWithinBudget = (payload: Record<string, unknown>): string => {
  const trySerialize = (obj: Record<string, unknown>): string | null => {
    const raw = stripTagsFinal(JSON.stringify(obj));
    return raw.length <= MAX_CHAT_CONTEXT_CHARS ? raw : null;
  };

  const initial = trySerialize(payload);
  if (initial !== null) return initial;

  const working = JSON.parse(JSON.stringify(payload)) as Record<string, unknown>;

  // Stage 1: Drop cached job comparisons.
  if (isPlainObject(working.job) && "comparisons" in working.job) {
    delete working.job.comparisons;
    const s = trySerialize(working);
    if (s !== null) return s;
  }

  // Stage 2: Strip prose fields from skill dossiers, retaining numeric breakdowns.
  for (const skills of getSkillArrays(working)) {
    for (const skill of skills) {
      if (skill.dossier) {
        delete skill.dossier.qualitySummary;
        delete skill.dossier.limitations;
        delete skill.dossier.demonstratedConcepts;
      }
    }
  }
  let attempt = trySerialize(working);
  if (attempt !== null) return attempt;

  // Stage 3: Shorten evidence descriptions and applicant match explanations.
  for (const skills of getSkillArrays(working)) {
    for (const skill of skills) {
      for (const ev of skill.evidence ?? []) {
        if (typeof ev.description === "string") {
          ev.description = sanitizeUntrustedText(ev.description, 60);
        }
      }
    }
  }
  if (isPlainObject(working.job) && Array.isArray(working.job.topApplicants)) {
    for (const app of working.job.topApplicants as CompactApplicant[]) {
      if (typeof app.matchExplanation === "string") {
        app.matchExplanation = sanitizeUntrustedText(app.matchExplanation, 80);
      }
    }
  }
  attempt = trySerialize(working);
  if (attempt !== null) return attempt;

  // Stage 4: Keep at most 1 evidence item per skill.
  for (const skills of getSkillArrays(working)) {
    for (const skill of skills) {
      if (Array.isArray(skill.evidence) && skill.evidence.length > 1) {
        skill.evidence = skill.evidence.slice(0, 1);
      }
    }
  }
  attempt = trySerialize(working);
  if (attempt !== null) return attempt;

  // Stage 5: Drop dossier objects from skills (keep scores + prooflines).
  for (const skills of getSkillArrays(working)) {
    for (const skill of skills) {
      delete skill.dossier;
    }
  }
  attempt = trySerialize(working);
  if (attempt !== null) return attempt;

  // Stage 6: Trim list lengths (skills -> 5, topApplicants -> 3, requirements/gaps/breakdowns -> 8).
  if (Array.isArray(working.skills)) {
    working.skills = working.skills.slice(0, 5);
  }
  if (isPlainObject(working.candidate) && Array.isArray(working.candidate.verifiedSkills)) {
    working.candidate.verifiedSkills = working.candidate.verifiedSkills.slice(0, 5);
  }
  if (isPlainObject(working.job)) {
    if (Array.isArray(working.job.topApplicants)) {
      working.job.topApplicants = working.job.topApplicants.slice(0, 3);
    }
    if (Array.isArray(working.job.requirements)) {
      working.job.requirements = working.job.requirements.slice(0, 8);
    }
    if (Array.isArray(working.job.jobSkillGap)) {
      working.job.jobSkillGap = working.job.jobSkillGap.slice(0, 8);
    }
  }
  if (
    isPlainObject(working.candidate) &&
    isPlainObject(working.candidate.application) &&
    Array.isArray(working.candidate.application.perSkillBreakdown)
  ) {
    working.candidate.application.perSkillBreakdown =
      working.candidate.application.perSkillBreakdown.slice(0, 8);
  }
  attempt = trySerialize(working);
  if (attempt !== null) return attempt;

  // Stage 7: Trim skills to top 3 and drop evidence descriptions.
  if (Array.isArray(working.skills)) {
    working.skills = working.skills.slice(0, 3);
  }
  if (isPlainObject(working.candidate) && Array.isArray(working.candidate.verifiedSkills)) {
    working.candidate.verifiedSkills = working.candidate.verifiedSkills.slice(0, 3);
  }
  for (const skills of getSkillArrays(working)) {
    for (const skill of skills) {
      for (const ev of skill.evidence ?? []) {
        delete ev.description;
      }
    }
  }
  attempt = trySerialize(working);
  if (attempt !== null) return attempt;

  // Stage 8: Drop evidence arrays completely.
  for (const skills of getSkillArrays(working)) {
    for (const skill of skills) {
      delete skill.evidence;
    }
  }
  working.truncated = true;
  attempt = trySerialize(working);
  if (attempt !== null) return attempt;

  // Guaranteed final fallback strictly within MAX_CHAT_CONTEXT_CHARS.
  const role = typeof working.role === "string" ? safeString(working.role, 20) : "UNKNOWN";
  return JSON.stringify({
    role,
    truncated: true,
    note: "Context truncated to fit size budget.",
  });
};

const fetchPublicOpenJob = async (
  prismaClient: ChatPrismaClient,
  jobId: string,
  includeSkillId: boolean,
): Promise<Record<string, unknown> | null> => {
  if (!prismaClient.job?.findFirst) return null;

  const job = await prismaClient.job.findFirst({
    where: {
      id: jobId,
      status: "ACTIVE",
      company: { verificationStatus: "VERIFIED" },
    },
    select: {
      title: true,
      workArrangement: true,
      location: true,
      jobType: true,
      experienceLevel: true,
      closesAt: true,
      company: { select: { name: true } },
      requirements: {
        select: {
          ...(includeSkillId ? { skillId: true } : {}),
          weight: true,
          minThreshold: true,
          isPreferred: true,
          skill: { select: { name: true } },
        },
        orderBy: [{ isPreferred: "asc" }, { weight: "desc" }],
        take: MAX_REQUIREMENTS,
      },
    },
  });

  if (!job) return null;
  if (!isJobOpen({ status: "ACTIVE", closesAt: (job.closesAt as Date | string | null | undefined) ?? null }, new Date())) {
    return null;
  }

  return job;
};

const buildGuestContext = async (
  prismaClient: ChatPrismaClient,
  jobId?: string,
): Promise<Record<string, unknown> | null> => {
  if (!jobId) return null;
  const job = await fetchPublicOpenJob(prismaClient, jobId, false);
  if (!job) return null;

  const companyObj = isPlainObject(job.company) ? job.company : null;
  return {
    role: "GUEST",
    job: {
      title: safeString(job.title, 120),
      company: companyObj ? safeString(companyObj.name, 100) : "",
      workArrangement: safeOptionalString(job.workArrangement, 30),
      location: safeOptionalString(job.location, 100),
      jobType: safeOptionalString(job.jobType, 30),
      experienceLevel: safeOptionalString(job.experienceLevel, 30),
      requiredSkills: extractCompactRequirements(job.requirements),
    },
  };
};

const buildCandidateContext = async (
  prismaClient: ChatPrismaClient,
  userId: string,
  jobId?: string,
): Promise<Record<string, unknown> | null> => {
  if (!prismaClient.candidateProfile?.findUnique) return null;

  const profile = await prismaClient.candidateProfile.findUnique({
    where: { userId },
    select: {
      id: true,
      subscriptionTier: true,
      githubSyncCount: true,
      githubRepos: {
        where: { isSelected: true },
        select: { lastSyncedAt: true },
      },
      skills: {
        orderBy: { overallScore: "desc" },
        take: MAX_SKILLS,
        select: {
          skillId: true,
          overallScore: true,
          rubricVersion: true,
          isFallbackScored: true,
          dossier: true,
          skill: { select: { name: true, category: true } },
          evidence: {
            orderBy: { extractedScore: "desc" },
            take: MAX_EVIDENCE_PER_SKILL,
            select: {
              type: true,
              sourceUrl: true,
              extractedScore: true,
              description: true,
            },
          },
        },
      },
    },
  });

  if (!profile) return null;

  const selectedRepos = Array.isArray(profile.githubRepos) ? profile.githubRepos : [];
  const rawSkills = Array.isArray(profile.skills) ? profile.skills : [];
  const subscriptionTier =
    typeof profile.subscriptionTier === "string" ? safeString(profile.subscriptionTier, 30) : "FREE";

  const payload: Record<string, unknown> = {
    role: "CANDIDATE",
    subscriptionTier,
    githubSyncCount: typeof profile.githubSyncCount === "number" ? profile.githubSyncCount : 0,
    monthlySyncLimit: safeSyncLimit(subscriptionTier),
    selectedRepoCount: selectedRepos.length,
    latestRepoSyncAt: getLatestSyncIso(selectedRepos),
    skills: extractCompactSkills(rawSkills),
  };

  if (jobId) {
    const job = await fetchPublicOpenJob(prismaClient, jobId, true);
    if (job && Array.isArray(job.requirements)) {
      const scoreBySkillId = new Map<string, number>();
      const scoreBySkillName = new Map<string, number>();

      for (const s of rawSkills) {
        if (!isPlainObject(s)) continue;
        const score = round2(s.overallScore);
        if (score === null) continue;
        if (typeof s.skillId === "string" && s.skillId) {
          scoreBySkillId.set(s.skillId, score);
        }
        const skillObj = isPlainObject(s.skill) ? s.skill : null;
        if (skillObj && typeof skillObj.name === "string" && skillObj.name) {
          scoreBySkillName.set(skillObj.name.toLowerCase(), score);
        }
      }

      const missingSkillIds: string[] = [];
      if (rawSkills.length >= MAX_SKILLS) {
        for (const req of job.requirements) {
          if (!isPlainObject(req)) continue;
          const reqSkillId = typeof req.skillId === "string" ? req.skillId : "";
          const reqSkillName =
            isPlainObject(req.skill) && typeof req.skill.name === "string"
              ? req.skill.name.toLowerCase()
              : "";
          if (
            reqSkillId &&
            !scoreBySkillId.has(reqSkillId) &&
            (!reqSkillName || !scoreBySkillName.has(reqSkillName))
          ) {
            missingSkillIds.push(reqSkillId);
          }
        }
      }

      if (
        missingSkillIds.length > 0 &&
        typeof profile.id === "string" &&
        prismaClient.candidateSkill?.findMany
      ) {
        const extraSkills = await prismaClient.candidateSkill.findMany({
          where: { candidateId: profile.id, skillId: { in: missingSkillIds } },
          select: {
            skillId: true,
            overallScore: true,
            skill: { select: { name: true } },
          },
        });
        for (const s of extraSkills) {
          const score = round2(s.overallScore);
          if (score === null) continue;
          if (typeof s.skillId === "string" && s.skillId) {
            scoreBySkillId.set(s.skillId, score);
          }
          const skillObj = isPlainObject(s.skill) ? s.skill : null;
          if (skillObj && typeof skillObj.name === "string" && skillObj.name) {
            scoreBySkillName.set(skillObj.name.toLowerCase(), score);
          }
        }
      }

      const jobSkillGap: CompactSkillGapItem[] = [];
      for (const req of job.requirements.slice(0, MAX_REQUIREMENTS)) {
        if (!isPlainObject(req)) continue;
        const skillObj = isPlainObject(req.skill) ? req.skill : null;
        const skillName = skillObj ? safeString(skillObj.name, 60) : "";
        if (!skillName) continue;
        const reqSkillId = typeof req.skillId === "string" ? req.skillId : "";
        const matchedScore =
          (reqSkillId ? scoreBySkillId.get(reqSkillId) : undefined) ??
          scoreBySkillName.get(skillName.toLowerCase());
        const minThreshold = round2(req.minThreshold);

        jobSkillGap.push({
          skill: skillName,
          weight: round2(req.weight),
          minThreshold,
          isPreferred: Boolean(req.isPreferred),
          candidateScore: matchedScore !== undefined ? matchedScore : "missing",
          meetsThreshold:
            matchedScore !== undefined && minThreshold !== null
              ? matchedScore >= minThreshold
              : false,
        });
      }

      const companyObj = isPlainObject(job.company) ? job.company : null;
      payload.job = {
        title: safeString(job.title, 120),
        company: companyObj ? safeString(companyObj.name, 100) : "",
        jobSkillGap,
      };
    }
  }

  return payload;
};

const buildRecruiterContext = async (
  prismaClient: ChatPrismaClient,
  userId: string,
  _currentPath: string | undefined,
  context: { jobId?: string; candidateId?: string; assessmentId?: string } | undefined,
): Promise<Record<string, unknown> | null> => {
  if (!prismaClient.recruiterProfile?.findUnique) return null;

  const recruiter = await prismaClient.recruiterProfile.findUnique({
    where: { userId },
    select: {
      id: true,
      companyId: true,
      company: {
        select: {
          name: true,
          verificationStatus: true,
          subscriptionTier: true,
        },
      },
    },
  });

  if (!recruiter || typeof recruiter.companyId !== "string" || !recruiter.companyId) {
    return null;
  }

  const companyId = recruiter.companyId;
  const companyObj = isPlainObject(recruiter.company) ? recruiter.company : null;

  const activeJobCount = prismaClient.job?.count
    ? await prismaClient.job.count({
        where: { companyId, status: "ACTIVE" },
      })
    : 0;

  const payload: Record<string, unknown> = {
    role: "RECRUITER",
    company: {
      name: companyObj ? safeString(companyObj.name, 100) : "",
      verificationStatus: companyObj ? safeString(companyObj.verificationStatus, 30) : "",
      subscriptionTier: companyObj ? safeString(companyObj.subscriptionTier, 30) : "FREE",
      activeJobCount,
    },
  };

  if (context?.jobId && prismaClient.job?.findFirst) {
    const ownedJob = await prismaClient.job.findFirst({
      where: { id: context.jobId, companyId },
      select: {
        id: true,
        title: true,
        status: true,
        requirements: {
          select: {
            weight: true,
            minThreshold: true,
            isPreferred: true,
            skill: { select: { name: true } },
          },
          orderBy: [{ isPreferred: "asc" }, { weight: "desc" }],
          take: MAX_REQUIREMENTS,
        },
        _count: { select: { applications: true } },
        applications: {
          orderBy: { matchScore: "desc" },
          take: MAX_TOP_APPLICANTS,
          select: {
            matchScore: true,
            status: true,
            matchExplanation: true,
            candidate: { select: { name: true } },
          },
        },
      },
    });

    if (ownedJob) {
      const countObj = isPlainObject(ownedJob._count) ? ownedJob._count : null;
      const apps = Array.isArray(ownedJob.applications) ? ownedJob.applications : [];
      const topApplicants: CompactApplicant[] = [];

      for (const app of apps.slice(0, MAX_TOP_APPLICANTS)) {
        if (!isPlainObject(app)) continue;
        const candObj = isPlainObject(app.candidate) ? app.candidate : null;
        const entry: CompactApplicant = {
          name: candObj ? safeString(candObj.name, 80) : "",
          matchScore: round2(app.matchScore),
          status: safeString(app.status, 30),
        };
        const explanation = safeOptionalString(app.matchExplanation, MAX_MATCH_EXPLANATION_CHARS);
        if (explanation) {
          entry.matchExplanation = explanation;
        }
        topApplicants.push(entry);
      }

      const jobPayload: Record<string, unknown> = {
        title: safeString(ownedJob.title, 120),
        status: safeString(ownedJob.status, 30),
        requirements: extractCompactRequirements(ownedJob.requirements),
        totalApplicants: typeof countObj?.applications === "number" ? countObj.applications : topApplicants.length,
        topApplicants,
      };

      const ownedJobId = typeof ownedJob.id === "string" ? ownedJob.id : context.jobId;
      if (prismaClient.candidateComparison?.findMany) {
        const rawComparisons = await prismaClient.candidateComparison.findMany({
          where: {
            jobId: ownedJobId,
            job: { companyId },
          },
          orderBy: { updatedAt: "desc" },
          take: MAX_COMPARISONS,
          select: {
            candidateA: { select: { id: true, name: true } },
            candidateB: { select: { id: true, name: true } },
            verdict: true,
          },
        });
        const comparisons = extractCompactComparisons(rawComparisons);
        if (comparisons.length > 0) {
          jobPayload.comparisons = comparisons;
        }
      }

      payload.job = jobPayload;
    }
  }

  if (context?.candidateId && prismaClient.application?.findFirst) {
    const appWhere: Record<string, unknown> = {
      candidateId: context.candidateId,
      job: { companyId },
      ...(context.jobId ? { jobId: context.jobId } : {}),
    };

    const application = await prismaClient.application.findFirst({
      where: appWhere,
      orderBy: { updatedAt: "desc" },
      select: {
        matchScore: true,
        status: true,
        perSkillBreakdown: true,
        job: { select: { title: true } },
        candidate: {
          select: {
            name: true,
            headline: true,
            skills: {
              where: { evidence: { some: {} } },
              orderBy: { overallScore: "desc" },
              take: MAX_SKILLS,
              select: {
                overallScore: true,
                rubricVersion: true,
                isFallbackScored: true,
                dossier: true,
                skill: { select: { name: true, category: true } },
                evidence: {
                  orderBy: { extractedScore: "desc" },
                  take: MAX_EVIDENCE_PER_SKILL,
                  select: {
                    type: true,
                    sourceUrl: true,
                    extractedScore: true,
                    description: true,
                  },
                },
              },
            },
          },
        },
        assessmentAttempt: {
          select: {
            status: true,
            totalScore: true,
            reviewVerdict: true,
            integrityFlags: {
              select: { type: true },
              take: 50,
            },
          },
        },
      },
    });

    if (application && isPlainObject(application.candidate)) {
      const cand = application.candidate;
      const appJob = isPlainObject(application.job) ? application.job : null;
      const attempt = isPlainObject(application.assessmentAttempt)
        ? application.assessmentAttempt
        : null;

      const candidatePayload: Record<string, unknown> = {
        name: safeString(cand.name, 80),
        headline: safeString(cand.headline, 160),
        application: {
          jobTitle: appJob ? safeString(appJob.title, 120) : "",
          matchScore: round2(application.matchScore),
          status: safeString(application.status, 30),
          perSkillBreakdown: extractCompactPerSkillBreakdown(application.perSkillBreakdown),
        },
        verifiedSkills: extractCompactSkills(cand.skills),
      };

      if (attempt) {
        const flagSummary = summarizeIntegrityFlags(attempt.integrityFlags);
        candidatePayload.assessmentAttempt = {
          status: safeString(attempt.status, 30),
          totalScore: round2(attempt.totalScore),
          reviewVerdict: safeString(attempt.reviewVerdict, 30),
          ...flagSummary,
        };
      }

      payload.candidate = candidatePayload;
    }
  }

  if (context?.assessmentId) {
    const attempt = await prismaClient.assessmentAttempt.findFirst({
      where: {
        id: context.assessmentId,
        application: {
          job: { companyId },
        },
      },
      select: {
        id: true,
        status: true,
        totalScore: true,
        isScorePublished: true,
        reviewVerdict: true,
        reviewReason: true,
        application: {
          select: {
            status: true,
            candidate: { select: { name: true } },
            job: { select: { title: true } },
          },
        },
        integrityFlags: {
          select: { type: true },
          take: 50,
        },
      },
    });

    if (attempt) {
      const appObj = isPlainObject(attempt.application) ? attempt.application : null;
      const candObj = appObj && isPlainObject(appObj.candidate) ? appObj.candidate : null;
      const jobObj = appObj && isPlainObject(appObj.job) ? appObj.job : null;
      const flagSummary = summarizeIntegrityFlags(attempt.integrityFlags);

      payload.assessment = {
        kind: "ATTEMPT",
        status: safeString(attempt.status, 30),
        totalScore: round2(attempt.totalScore),
        isScorePublished: Boolean(attempt.isScorePublished),
        reviewVerdict: safeString(attempt.reviewVerdict, 30),
        reviewReason: safeOptionalString(attempt.reviewReason, 160),
        candidateName: candObj ? safeString(candObj.name, 80) : "",
        jobTitle: jobObj ? safeString(jobObj.title, 120) : "",
        applicationStatus: appObj ? safeString(appObj.status, 30) : "",
        ...flagSummary,
      };
    } else if (prismaClient.assessmentTemplate?.findFirst) {
      const template = await prismaClient.assessmentTemplate.findFirst({
        where: {
          id: context.assessmentId,
          companyId,
        },
        select: {
          id: true,
          title: true,
          overallDurationSecs: true,
          startsAt: true,
          endsAt: true,
          _count: {
            select: {
              questions: true,
              jobs: true,
            },
          },
        },
      });

      if (template) {
        const countObj = isPlainObject(template._count) ? template._count : null;
        payload.assessment = {
          kind: "TEMPLATE",
          title: safeString(template.title, 120),
          overallDurationSecs:
            typeof template.overallDurationSecs === "number"
              ? template.overallDurationSecs
              : null,
          questionCount: typeof countObj?.questions === "number" ? countObj.questions : 0,
          attachedJobCount: typeof countObj?.jobs === "number" ? countObj.jobs : 0,
        };
      }
    }
  }

  return payload;
};

export const buildRoleScopedChatContext: ChatContextBuilder = async ({
  prisma,
  user,
  currentPath,
  context,
}) => {
  const prismaClient: ChatPrismaClient =
    prisma ?? (defaultPrisma as unknown as ChatPrismaClient);

  try {
    let payload: Record<string, unknown> | null = null;

    if (!user) {
      payload = await buildGuestContext(prismaClient, context?.jobId);
    } else if (user.role === "CANDIDATE") {
      payload = await buildCandidateContext(prismaClient, user.userId, context?.jobId);
    } else if (user.role === "RECRUITER" || user.role === "SUB_RECRUITER") {
      payload = await buildRecruiterContext(prismaClient, user.userId, currentPath, context);
    } else if (user.role === "SYSTEM_ADMIN" || user.role === "ADMIN") {
      payload = { role: "ADMIN" };
    } else {
      payload = await buildGuestContext(prismaClient, context?.jobId);
    }

    if (!payload) return null;
    return serializeContextWithinBudget(payload);
  } catch (err) {
    console.warn(
      "[ChatContext] Failed to build live DB context:",
      err instanceof Error ? err.message : err,
    );
    return null;
  }
};
