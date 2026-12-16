import httpStatus from "http-status";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
import {
  MIN_COHORT_REQUIRED,
  buildEvidenceBreakdown,
  buildGapRecommendation,
  computeAnonymizedPercentile,
} from "./skill.helpers";
import type {
  IJobSkillGapResponse,
  ISkillGapItem,
  ISkillSearchFilter,
} from "./skill.interface";
import { SkillValidation } from "./skill.validation";

const searchSkills = async (filters: ISkillSearchFilter) => {
  const parsed = SkillValidation.searchSkillsQueryZodSchema.safeParse(filters);
  if (!parsed.success) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      parsed.error.issues[0]?.message || "Invalid skill search query.",
    );
  }

  const term = (parsed.data.searchTerm || parsed.data.q || "").trim().toLowerCase();
  const category = parsed.data.category?.trim();
  const limit = parsed.data.limit ?? 20;

  const skills = await prisma.skill.findMany({
    where: category
      ? { category: { equals: category, mode: "insensitive" } }
      : undefined,
    orderBy: { name: "asc" },
  });

  if (!term) {
    return skills.slice(0, limit);
  }

  const matched = skills
    .map((skill) => {
      const lowerName = skill.name.toLowerCase();
      const aliasExact = skill.aliases.some((a) => a.toLowerCase() === term);
      const aliasPartial = skill.aliases.some((a) => a.toLowerCase().includes(term));

      let rank = 99;
      if (lowerName === term) rank = 0;
      else if (lowerName.startsWith(term)) rank = 1;
      else if (aliasExact) rank = 2;
      else if (lowerName.includes(term)) rank = 3;
      else if (aliasPartial) rank = 4;

      return { skill, rank };
    })
    .filter((entry) => entry.rank < 99)
    .sort((a, b) => a.rank - b.rank || a.skill.name.localeCompare(b.skill.name))
    .slice(0, limit)
    .map((entry) => entry.skill);

  return matched;
};

const getOrCreateCandidateProfile = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, isDeleted: true },
  });

  if (!user || user.isDeleted) {
    throw new AppError(httpStatus.NOT_FOUND, "Candidate not found.");
  }

  let profile = await prisma.candidateProfile.findUnique({
    where: { userId },
  });

  if (!profile) {
    profile = await prisma.candidateProfile.create({
      data: { userId: user.id, name: user.name },
    });
  }

  return profile;
};

const getCandidateSkillGraph = async (userId: string) => {
  const profile = await getOrCreateCandidateProfile(userId);

  const candidateSkills = await prisma.candidateSkill.findMany({
    where: { candidateId: profile.id },
    include: {
      skill: {
        select: { id: true, name: true, category: true, aliases: true },
      },
      evidence: {
        select: { id: true, type: true, extractedScore: true, createdAt: true },
      },
    },
    orderBy: { overallScore: "desc" },
  });

  const nodes = candidateSkills.map((cs) => {
    const evidenceBreakdown = buildEvidenceBreakdown(cs.evidence);
    const isVerified = evidenceBreakdown.total > 0;

    return {
      skillId: cs.skill.id,
      name: cs.skill.name,
      category: cs.skill.category,
      aliases: cs.skill.aliases,
      overallScore: isVerified ? cs.overallScore : 0,
      isVerified,
      evidenceCount: evidenceBreakdown.total,
      evidenceBreakdown,
      dossier: cs.dossier ?? null,
      scoredByModel: cs.scoredByModel ?? null,
      isFallbackScored: cs.isFallbackScored ?? false,
      rubricVersion: cs.rubricVersion ?? null,
      lastSyncedAt: cs.lastSyncedAt ?? null,
    };
  });

  return {
    candidateId: profile.id,
    totalSkills: nodes.length,
    verifiedSkillsCount: nodes.filter((n) => n.isVerified).length,
    nodes,
  };
};

const getCandidateSkillEvidence = async (userId: string, skillId: string) => {
  const profile = await getOrCreateCandidateProfile(userId);

  const skill = await prisma.skill.findUnique({
    where: { id: skillId },
    select: { id: true, name: true, category: true, aliases: true },
  });

  if (!skill) {
    throw new AppError(httpStatus.NOT_FOUND, "Skill not found.");
  }

  const candidateSkill = await prisma.candidateSkill.findUnique({
    where: {
      candidateId_skillId: {
        candidateId: profile.id,
        skillId: skill.id,
      },
    },
    include: {
      evidence: {
        orderBy: { createdAt: "desc" },
      },
    },
  });

  const evidence = candidateSkill?.evidence ?? [];
  const evidenceBreakdown = buildEvidenceBreakdown(evidence);
  const isVerified = evidenceBreakdown.total > 0;

  return {
    skill,
    overallScore: isVerified ? (candidateSkill?.overallScore ?? 0) : 0,
    isVerified,
    evidenceCount: evidenceBreakdown.total,
    evidenceBreakdown,
    dossier: candidateSkill?.dossier ?? null,
    scoredByModel: candidateSkill?.scoredByModel ?? null,
    isFallbackScored: candidateSkill?.isFallbackScored ?? false,
    rubricVersion: candidateSkill?.rubricVersion ?? null,
    lastSyncedAt: candidateSkill?.lastSyncedAt ?? null,
    evidence: evidence.map((ev) => ({
      id: ev.id,
      type: ev.type,
      sourceUrl: ev.sourceUrl,
      description: ev.description,
      extractedScore: ev.extractedScore,
      metadata: ev.metadata,
      createdAt: ev.createdAt,
    })),
  };
};

const getSkillGapsForJob = async (
  userId: string,
  jobId: string,
): Promise<IJobSkillGapResponse> => {
  const profile = await getOrCreateCandidateProfile(userId);

  const job = await prisma.job.findFirst({
    where: {
      id: jobId,
      status: "ACTIVE",
      company: { verificationStatus: "VERIFIED" },
    },
    include: {
      company: { select: { name: true } },
      requirements: {
        include: {
          skill: {
            select: { id: true, name: true, category: true },
          },
        },
        orderBy: [{ isPreferred: "asc" }, { weight: "desc" }],
      },
    },
  });

  if (!job) {
    throw new AppError(httpStatus.NOT_FOUND, "Active job opening not found.");
  }

  const skillIds = job.requirements.map((r) => r.skillId);

  const [candidateSkills, cohortRecords] =
    skillIds.length > 0
      ? await Promise.all([
          prisma.candidateSkill.findMany({
            where: { candidateId: profile.id, skillId: { in: skillIds } },
            include: { evidence: { select: { id: true } } },
          }),
          // Only verified candidate skill scores form the anonymized cohort; no identities fetched.
          prisma.candidateSkill.findMany({
            where: { skillId: { in: skillIds }, evidence: { some: {} } },
            select: { skillId: true, overallScore: true },
          }),
        ])
      : [[], []];

  const candidateBySkill = new Map(candidateSkills.map((cs) => [cs.skillId, cs]));
  const cohortBySkill = new Map<string, number[]>();
  for (const row of cohortRecords) {
    const list = cohortBySkill.get(row.skillId) ?? [];
    list.push(row.overallScore);
    cohortBySkill.set(row.skillId, list);
  }

  const gaps: ISkillGapItem[] = job.requirements.map((req) => {
    const cs = candidateBySkill.get(req.skillId);
    const evidenceCount = cs?.evidence.length ?? 0;
    const isVerified = evidenceCount > 0;
    const candidateScore = isVerified ? cs!.overallScore : 0;
    const gap = Number(Math.max(0, req.minThreshold - candidateScore).toFixed(2));
    const metThreshold = isVerified && candidateScore >= req.minThreshold;
    const cohortScores = cohortBySkill.get(req.skillId) ?? [];

    return {
      skillId: req.skillId,
      skillName: req.skill.name,
      category: req.skill.category,
      weight: req.weight,
      minThreshold: req.minThreshold,
      isPreferred: req.isPreferred,
      candidateScore,
      isVerified,
      evidenceCount,
      metThreshold,
      gap,
      recommendation: buildGapRecommendation(
        req.skill.name,
        candidateScore,
        req.minThreshold,
        evidenceCount,
        req.isPreferred,
      ),
      percentile: computeAnonymizedPercentile(
        req.skillId,
        req.skill.name,
        candidateScore,
        cohortScores,
        MIN_COHORT_REQUIRED,
        isVerified,
      ),
    };
  });

  return {
    job: {
      id: job.id,
      title: job.title,
      companyName: job.company.name,
    },
    summary: {
      totalRequirements: gaps.length,
      metRequirements: gaps.filter((g) => g.metThreshold).length,
      missingEvidenceCount: gaps.filter((g) => !g.isVerified).length,
      hasEnoughCohortData:
        gaps.length > 0 && gaps.some((g) => g.percentile.isAvailable),
    },
    gaps,
  };
};

export const SkillService = {
  searchSkills,
  getCandidateSkillGraph,
  getCandidateSkillEvidence,
  getSkillGapsForJob,
};
