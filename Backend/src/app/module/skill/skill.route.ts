import { Router } from "express";
import { auth } from "../../middleware/checkAuth";
import { SkillController } from "./skill.controller";

const publicSkillRouter = Router();
publicSkillRouter.get("/", SkillController.searchSkills);

const candidateSkillRouter = Router();
candidateSkillRouter.get(
  "/skillgraph",
  auth("CANDIDATE"),
  SkillController.getCandidateSkillGraph,
);
candidateSkillRouter.get(
  "/skillgraph/skills/:skillId",
  auth("CANDIDATE"),
  SkillController.getCandidateSkillEvidence,
);
candidateSkillRouter.get(
  "/skills/gaps/:jobId",
  auth("CANDIDATE"),
  SkillController.getSkillGapsForJob,
);

export const SkillRoutes = publicSkillRouter;
export const CandidateSkillRoutes = candidateSkillRouter;
