import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RecruiterAssessmentsHubView from "@/components/recruiter/RecruiterAssessmentsHubView";
import type { RecruiterAttemptSummary } from "@/types";
import {
  createMockRecruiterUser,
  createMockTemplateAttempts,
  createMutationMock,
  createQueryMock,
  wrapApiResponse,
} from "../helpers/portalFixtures";

const mockUser = createMockRecruiterUser();

const hooks = vi.hoisted(() => ({
  useAssessmentTemplates: vi.fn(),
  useTemplateAttempts: vi.fn(),
  usePublishTemplateScores: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/recruiter/assessments",
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams("templateId=tpl-1"),
  useParams: () => ({}),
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

function buildAttempt(
  id: string,
  overrides: Partial<RecruiterAttemptSummary> = {},
): RecruiterAttemptSummary {
  return {
    attemptId: id,
    applicationId: `app-${id}`,
    applicationStatus: "UNDER_REVIEW",
    job: { id: "job-1", title: "Senior Frontend Engineer" },
    candidate: {
      candidateProfileId: `cand-${id}`,
      userId: `user-${id}`,
      name: `Candidate ${id}`,
      email: `${id}@talentgraph.test`,
      headline: "Frontend Engineer",
    },
    status: "COMPLETED",
    totalScore: 80,
    maxPossibleScore: 100,
    isScorePublished: false,
    reviewVerdict: "PENDING",
    startedAt: "2020-01-01T10:00:00.000Z",
    completedAt: "2020-01-01T10:25:00.000Z",
    counts: {
      answers: 10,
      snapshots: 4,
      audioSnapshots: 2,
      integrityFlags: 0,
    },
    ...overrides,
  };
}

describe("RecruiterAssessmentsHubView bulk marks publishing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hooks.useAssessmentTemplates.mockReturnValue(createQueryMock(wrapApiResponse([])));
    hooks.usePublishTemplateScores.mockReturnValue(createMutationMock());
  });

  it("disables Publish All Marks before template endsAt and shows helper notice", () => {
    const base = createMockTemplateAttempts();
    hooks.useTemplateAttempts.mockReturnValue(
      createQueryMock(
        wrapApiResponse({
          template: {
            ...base.template,
            endsAt: "2099-01-01T12:00:00.000Z",
          },
          attempts: [buildAttempt("1")],
        }),
      ),
    );

    render(<RecruiterAssessmentsHubView />);

    const publishBtn = screen.getByRole("button", { name: /Publish All Marks/i });
    expect(publishBtn).toBeDisabled();
    expect(
      screen.getByText(/Marks can be published after the assessment window ends/i),
    ).toBeInTheDocument();
  });

  it("enables Publish All Marks after endsAt, confirms inline, and invokes usePublishTemplateScores", async () => {
    const user = userEvent.setup();
    const publishMutation = createMutationMock();
    hooks.usePublishTemplateScores.mockReturnValue(publishMutation);

    const base = createMockTemplateAttempts();
    hooks.useTemplateAttempts.mockReturnValue(
      createQueryMock(
        wrapApiResponse({
          template: {
            ...base.template,
            endsAt: "2020-01-01T12:00:00.000Z",
          },
          attempts: [buildAttempt("1"), buildAttempt("2", { status: "REVIEWED" })],
        }),
      ),
    );

    render(<RecruiterAssessmentsHubView />);

    expect(screen.getByText("0 / 2 Published")).toBeInTheDocument();
    const publishBtn = screen.getByRole("button", { name: /Publish All Marks/i });
    expect(publishBtn).toBeEnabled();

    await user.click(publishBtn);
    expect(
      screen.getByText(/Publish marks for all 2 completed attempts\?/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Confirm$/i }));
    expect(publishMutation.mutate).toHaveBeenCalledTimes(1);
    expect(publishMutation.mutate).toHaveBeenCalledWith(
      { templateId: "tpl-1", payload: { publish: true } },
      expect.anything(),
    );
  });

  it("shows Hide All Marks when all completed attempts are already published", async () => {
    const user = userEvent.setup();
    const publishMutation = createMutationMock();
    hooks.usePublishTemplateScores.mockReturnValue(publishMutation);

    const base = createMockTemplateAttempts();
    hooks.useTemplateAttempts.mockReturnValue(
      createQueryMock(
        wrapApiResponse({
          template: {
            ...base.template,
            endsAt: "2020-01-01T12:00:00.000Z",
          },
          attempts: [
            buildAttempt("1", { isScorePublished: true }),
            buildAttempt("2", { status: "REVIEWED", isScorePublished: true }),
          ],
        }),
      ),
    );

    render(<RecruiterAssessmentsHubView />);

    expect(screen.getByText("2 / 2 Published")).toBeInTheDocument();
    const hideBtn = screen.getByRole("button", { name: /Hide All Marks/i });
    expect(hideBtn).toBeEnabled();

    await user.click(hideBtn);
    await user.click(screen.getByRole("button", { name: /^Confirm$/i }));
    expect(publishMutation.mutate).toHaveBeenCalledWith(
      { templateId: "tpl-1", payload: { publish: false } },
      expect.anything(),
    );
  });
});
