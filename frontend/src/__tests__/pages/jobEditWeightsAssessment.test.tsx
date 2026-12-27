import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import JobEditWeightsView from "@/components/recruiter/JobEditWeightsView";
import {
  createMockAssessmentTemplates,
  createMockRecruiterCompany,
  createMockRecruiterEntitlements,
  createMockRecruiterJobs,
  createMockRecruiterUser,
  createMutationMock,
  createQueryMock,
  wrapApiResponse,
} from "../helpers/portalFixtures";

const mockUser = createMockRecruiterUser();

const hooks = vi.hoisted(() => ({
  useMyCompany: vi.fn(),
  usePaymentEntitlements: vi.fn(),
  useRecruiterJobById: vi.fn(),
  useSearchSkills: vi.fn(),
  useUpdateJob: vi.fn(),
  useSetJobRequirements: vi.fn(),
  useAssessmentTemplates: vi.fn(),
  useUpdateJobAssessment: vi.fn(),
  useCreateAssessmentTemplate: vi.fn(),
  useAiQuizLimits: vi.fn(),
  useGenerateAiAssessmentQuestions: vi.fn(),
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

describe("JobEditWeightsView assessment section", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    hooks.useMyCompany.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterCompany())),
    );
    hooks.usePaymentEntitlements.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterEntitlements())),
    );
    hooks.useRecruiterJobById.mockReturnValue(
      createQueryMock(
        wrapApiResponse({
          ...createMockRecruiterJobs()[0],
          assessmentId: null,
          assessment: null,
          assessmentAttemptCount: 0,
        }),
      ),
    );
    hooks.useSearchSkills.mockReturnValue(createQueryMock(wrapApiResponse([])));
    hooks.useUpdateJob.mockReturnValue(createMutationMock());
    hooks.useSetJobRequirements.mockReturnValue(createMutationMock());
    hooks.useAssessmentTemplates.mockReturnValue(
      createQueryMock(
        wrapApiResponse([
          {
            ...createMockAssessmentTemplates()[0],
            startsAt: "2099-01-01T10:00:00.000Z",
            endsAt: "2099-01-01T12:00:00.000Z",
          },
        ]),
      ),
    );
    hooks.useUpdateJobAssessment.mockReturnValue(createMutationMock());
    hooks.useCreateAssessmentTemplate.mockReturnValue(createMutationMock());
    hooks.useAiQuizLimits.mockReturnValue(
      createQueryMock(
        wrapApiResponse({
          subscriptionTier: "FREE",
          isPaidTier: false,
          maxQuestions: 10,
          freeTierMaxQuestions: 10,
          paidTierMaxQuestions: 20,
          defaultMarksPerQuestion: 1,
          defaultTimeLimitSecs: 60,
        }),
      ),
    );
    hooks.useGenerateAiAssessmentQuestions.mockReturnValue(createMutationMock());
  });

  it("renders the Assessment section and opens JobAssessmentManagerModal", async () => {
    const user = userEvent.setup();

    render(<JobEditWeightsView jobId="job-1" />);

    expect(
      screen.getByRole("heading", { name: /^assessment$/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("No assessment attached")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /attach assessment/i }),
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      screen.getByText("TypeScript Architecture Exam"),
    ).toBeInTheDocument();
  });

  it("renders attached assessment details and lock notice when attempts exist", async () => {
    const user = userEvent.setup();
    hooks.useRecruiterJobById.mockReturnValue(
      createQueryMock(
        wrapApiResponse({
          ...createMockRecruiterJobs()[0],
          assessmentId: "tpl-1",
          assessmentAttemptCount: 3,
          assessment: {
            id: "tpl-1",
            title: "TypeScript Architecture Exam",
            description: "Proctored technical screening.",
            overallDurationSecs: 1800,
            startsAt: "2099-01-01T10:00:00.000Z",
            endsAt: "2099-01-01T12:00:00.000Z",
            questionCount: 10,
          },
        }),
      ),
    );

    render(<JobEditWeightsView jobId="job-1" />);

    expect(
      screen.getByText("TypeScript Architecture Exam"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Assessment locked — candidates have already started taking this exam/i,
      ),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /manage assessment/i }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /detach assessment/i }),
    ).toBeDisabled();
  });
});
