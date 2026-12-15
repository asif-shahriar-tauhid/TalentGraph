import type { Request, Response } from "express";
import httpStatus from "http-status";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { SkillService } from "./skill.service";

const searchSkills = catchAsync(async (req: Request, res: Response) => {
  const result = await SkillService.searchSkills(req.query);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Skills retrieved successfully.",
    data: result,
  });
});

const getCandidateSkillGraph = catchAsync(async (req: Request, res: Response) => {
  const result = await SkillService.getCandidateSkillGraph(req.user!.userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Candidate SkillGraph retrieved successfully.",
    data: result,
  });
});

const getCandidateSkillEvidence = catchAsync(async (req: Request, res: Response) => {
  const result = await SkillService.getCandidateSkillEvidence(
    req.user!.userId,
    req.params.skillId as string,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Skill evidence retrieved successfully.",
    data: result,
  });
});

const getSkillGapsForJob = catchAsync(async (req: Request, res: Response) => {
  const result = await SkillService.getSkillGapsForJob(
    req.user!.userId,
    req.params.jobId as string,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Job skill gap analysis completed successfully.",
    data: result,
  });
});

export const SkillController = {
  searchSkills,
  getCandidateSkillGraph,
  getCandidateSkillEvidence,
  getSkillGapsForJob,
};
