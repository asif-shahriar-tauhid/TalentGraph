import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CandidateSkillGraphView } from "@/components/candidate/CandidateSkillGraphView";
import { CvBuilderView } from "@/components/candidate/cv-builder/CvBuilderView";
import type { JobSkillGapResponse } from "@/types";
import {
  createMockCandidateUser,
  createMockCvBootstrapData,
  createMockGithubSyncStatus,
  createMockPublicJobs,
  createMockSkillGraphData,
  createMutationMock,
  createQueryMock,
  wrapApiResponse,
} from "../helpers/portalFixtures";

const mockUser = createMockCandidateUser();

const hooks = vi.hoisted(() => ({
  useCandidateSkillGraph: vi.fn(),
  useCandidateSkillEvidence: vi.fn(),
  useGithubSyncStatus: vi.fn(),
  useSyncGithubRepos: vi.fn(),
  usePublicJobs: vi.fn(),
  useSkillGapsForJob: vi.fn(),
  useCvBuilderBootstrap: vi.fn(),
  useGenerateCvDraft: vi.fn(),
  useExportCvFile: vi.fn(),
  useSaveGeneratedCvToProfile: vi.fn(),
}));

vi.mock("@/providers/authProvider", () => ({
  useAuth: () => ({
    user: mockUser,
    role: mockUser.role,
    isAuthenticated: true,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    logout: vi.fn(),
    logoutPending: false,
  }),
}));

vi.mock("@/hooks", () => hooks);

describe("Candidate SkillGraph and CV Builder", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    hooks.useCandidateSkillGraph.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockSkillGraphData())),
    );
    hooks.useCandidateSkillEvidence.mockReturnValue(
      createQueryMock(undefined),
    );
    hooks.useGithubSyncStatus.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockGithubSyncStatus())),
    );
    hooks.useSyncGithubRepos.mockReturnValue(createMutationMock());
    hooks.usePublicJobs.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockPublicJobs())),
    );
    hooks.useSkillGapsForJob.mockReturnValue(createQueryMock(undefined));

    hooks.useCvBuilderBootstrap.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockCvBootstrapData({ withDraft: true }))),
    );
    hooks.useGenerateCvDraft.mockReturnValue(createMutationMock());
    hooks.useExportCvFile.mockReturnValue(createMutationMock());
    hooks.useSaveGeneratedCvToProfile.mockReturnValue(createMutationMock());
  });

  describe("CandidateSkillGraphView", () => {
    it("renders competency radar, action controls, and verified skill nodes", () => {
      const { container } = render(<CandidateSkillGraphView />);

      expect(
        container.querySelector('[data-tour="candidate-skillgraph-radar"]'),
      ).toBeInTheDocument();
      expect(
        container.querySelector('[data-tour="candidate-skillgraph-actions"]'),
      ).toBeInTheDocument();
      expect(screen.getAllByText("TypeScript").length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText("React").length).toBeGreaterThanOrEqual(1);
    });

    it("shows empty state messaging when no skills are verified yet", () => {
      hooks.useCandidateSkillGraph.mockReturnValue(
        createQueryMock(
          wrapApiResponse(
            createMockSkillGraphData({
              totalSkills: 0,
              verifiedSkillsCount: 0,
              nodes: [],
            }),
          ),
        ),
      );

      render(<CandidateSkillGraphView />);
      expect(screen.getByText(/No verified skills yet/i)).toBeInTheDocument();
    });

    it("renders job skill gap cards without recommendation boxes", () => {
      const mockGapData: JobSkillGapResponse = {
        job: {
          id: "job-gap-1",
          title: "Senior Full-Stack Engineer",
          companyName: "Northstar Labs",
        },
        summary: {
          totalRequirements: 2,
          metRequirements: 1,
          missingEvidenceCount: 1,
          hasEnoughCohortData: true,
        },
        gaps: [
          {
            skillId: "skill-ts",
            skillName: "TypeScript",
            category: "Languages",
            weight: 30,
            minThreshold: 70,
            isPreferred: false,
            candidateScore: 84,
            isVerified: true,
            evidenceCount: 3,
            metThreshold: true,
            gap: 0,
            recommendation: "Continue contributing TypeScript PRs.",
            percentile: {
              skillId: "skill-ts",
              skillName: "TypeScript",
              percentile: 78,
              isAvailable: true,
              eligibleCohortSize: 25,
              minCohortRequired: 10,
            },
          },
          {
            skillId: "skill-docker",
            skillName: "Docker",
            category: "DevOps",
            weight: 20,
            minThreshold: 60,
            isPreferred: false,
            candidateScore: 0,
            isVerified: false,
            evidenceCount: 0,
            metThreshold: false,
            gap: 60,
            recommendation: "Add Dockerized projects to GitHub.",
            percentile: {
              skillId: "skill-docker",
              skillName: "Docker",
              percentile: null,
              isAvailable: false,
              eligibleCohortSize: 0,
              minCohortRequired: 10,
              badge: "Unverified",
            },
          },
        ],
      };

      hooks.useSkillGapsForJob.mockReturnValue(
        createQueryMock(wrapApiResponse(mockGapData)),
      );

      render(<CandidateSkillGraphView />);

      expect(
        screen.getByRole("heading", { name: "Job Skill Gap & Evidence Roadmap" }),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Target: Senior Full-Stack Engineer"),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Verified evidence status and anonymized cohort percentiles for the selected job opening.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/Grounded recommendations/i),
      ).not.toBeInTheDocument();

      expect(screen.getByText("TypeScript (30% weight)")).toBeInTheDocument();
      expect(screen.getByText("Docker (20% weight)")).toBeInTheDocument();
      expect(screen.getByText("Verified Evidence")).toBeInTheDocument();
      expect(screen.getByText("No Verified Evidence")).toBeInTheDocument();
      expect(screen.getByText("Verified Score: 84 / 100")).toBeInTheDocument();
      expect(screen.getByText("Verified Score: --")).toBeInTheDocument();
      expect(screen.getByText("Ahead of 78% of peers")).toBeInTheDocument();
      expect(screen.getByText("Unverified")).toBeInTheDocument();

      expect(screen.queryByText(/Recommendation:/i)).not.toBeInTheDocument();
      expect(
        screen.queryByText("Continue contributing TypeScript PRs."),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText("Add Dockerized projects to GitHub."),
      ).not.toBeInTheDocument();
    });
  });

  describe("CvBuilderView", () => {
    it("renders loading skeleton while bootstrap query is loading", () => {
      hooks.useCvBuilderBootstrap.mockReturnValue(
        createQueryMock(undefined, { isLoading: true }),
      );

      const { container } = render(<CvBuilderView />);
      expect(container.querySelector(".animate-pulse")).toBeInTheDocument();
    });

    it("renders error alert with Retry action when bootstrap fails", async () => {
      const user = userEvent.setup();
      const refetch = vi.fn();
      hooks.useCvBuilderBootstrap.mockReturnValue(
        createQueryMock(undefined, { isError: true, refetch }),
      );

      render(<CvBuilderView />);
      expect(screen.getByRole("alert")).toHaveTextContent(
        /Could not load CV Builder/i,
      );

      await user.click(screen.getByRole("button", { name: /retry/i }));
      expect(refetch).toHaveBeenCalledTimes(1);
    });

    it("disables Generated CV tab when no draft exists yet", () => {
      hooks.useCvBuilderBootstrap.mockReturnValue(
        createQueryMock(
          wrapApiResponse(createMockCvBootstrapData({ withDraft: false })),
        ),
      );

      render(<CvBuilderView />);
      expect(screen.getByRole("tab", { name: /2\. generated cv/i })).toBeDisabled();
      expect(
        screen.getByRole("button", { name: /generate ats cv/i }),
      ).toBeInTheDocument();
    });

    it("switches into Generated CV tab and triggers Download PDF and Save as My Profile CV", async () => {
      const user = userEvent.setup();
      const exportMutation = createMutationMock();
      const saveMutation = createMutationMock();
      hooks.useExportCvFile.mockReturnValue(exportMutation);
      hooks.useSaveGeneratedCvToProfile.mockReturnValue(saveMutation);

      render(<CvBuilderView />);

      expect(
        screen.getByRole("heading", { name: "ATS CV Builder" }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/2 \/ 3 AI generations left this month/i),
      ).toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: /2\. generated cv/i }));

      const pdfBtn = screen.getByRole("button", { name: /download pdf/i });
      const saveBtn = screen.getByRole("button", {
        name: /save as my profile cv/i,
      });
      expect(pdfBtn).toBeInTheDocument();
      expect(saveBtn).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /download docx/i }),
      ).toBeInTheDocument();

      await user.click(pdfBtn);
      expect(exportMutation.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ format: "pdf" }),
      );

      await user.click(saveBtn);
      expect(saveMutation.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ format: "pdf" }),
      );
    });
  });
});
