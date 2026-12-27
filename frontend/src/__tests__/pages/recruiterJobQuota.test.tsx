import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RecruiterJobsPage from "@/app/(dashboard)/recruiter/jobs/page";
import JobPreviewView from "@/components/recruiter/JobPreviewView";
import JobWizardView from "@/components/recruiter/JobWizardView";
import {
  clearJobWizardDraft,
  saveJobWizardDraft,
} from "@/components/recruiter/jobWizardDraft";
import {
  formatJobQuotaErrorMessage,
  getCompanyQuotaState,
  isJobQuotaExceededError,
} from "@/lib/jobQuota";
import {
  createMockRecruiterCompany,
  createMockRecruiterEntitlements,
  createMockRecruiterJobs,
  createMockRecruiterUser,
  createMutationMock,
  createQueryMock,
  wrapApiResponse,
} from "../helpers/portalFixtures";

const mockUser = createMockRecruiterUser();
const mockPush = vi.fn();

const hooks = vi.hoisted(() => ({
  useMyCompany: vi.fn(),
  usePaymentEntitlements: vi.fn(),
  useCreateJob: vi.fn(),
  useUpdateJob: vi.fn(),
  useDeleteOrArchiveJob: vi.fn(),
  useRecruiterJobs: vi.fn(),
  useSearchSkills: vi.fn(),
  useAssessmentTemplateById: vi.fn(),
  useAssessmentTemplates: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/recruiter/jobs/new",
  useSearchParams: () => new URLSearchParams(),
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

const QUOTA_ERROR_MESSAGE =
  "Job posting quota exhausted: your STARTER plan allows up to 2 concurrent active jobs (2/2 active). Archive an existing job or upgrade your plan in Billing & Plans to publish more openings.";

describe("Recruiter job posting quota helpers & UI flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearJobWizardDraft();

    hooks.useMyCompany.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterCompany())),
    );
    hooks.usePaymentEntitlements.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterEntitlements())),
    );
    hooks.useCreateJob.mockReturnValue(createMutationMock());
    hooks.useUpdateJob.mockReturnValue(createMutationMock());
    hooks.useDeleteOrArchiveJob.mockReturnValue(createMutationMock());
    hooks.useRecruiterJobs.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterJobs())),
    );
    hooks.useSearchSkills.mockReturnValue(createQueryMock(wrapApiResponse([])));
    hooks.useAssessmentTemplateById.mockReturnValue(createQueryMock(undefined));
    hooks.useAssessmentTemplates.mockReturnValue(
      createQueryMock(wrapApiResponse([])),
    );
  });

  describe("jobQuota utilities", () => {
    it("identifies quota errors without misclassifying company verification 403s", () => {
      expect(
        isJobQuotaExceededError({
          status: 403,
          data: { message: QUOTA_ERROR_MESSAGE },
        }),
      ).toBe(true);
      expect(
        isJobQuotaExceededError({
          response: {
            status: 403,
            data: { errorCode: "JOB_QUOTA_EXCEEDED", message: "Limit hit" },
          },
        }),
      ).toBe(true);
      expect(
        isJobQuotaExceededError({
          status: 402,
          data: { message: "Upgrade your plan to continue." },
        }),
      ).toBe(true);
      expect(
        isJobQuotaExceededError({
          status: 429,
          data: { message: "Monthly quota reached." },
        }),
      ).toBe(true);
      expect(
        isJobQuotaExceededError({
          status: 403,
          data: {
            message:
              "Your company must be verified by an administrator before publishing active job openings.",
          },
        }),
      ).toBe(false);
      expect(
        isJobQuotaExceededError({
          status: 400,
          data: { message: "Job title must be at least 3 characters." },
        }),
      ).toBe(false);

      expect(
        formatJobQuotaErrorMessage({
          status: 403,
          data: { message: QUOTA_ERROR_MESSAGE },
        }),
      ).toBe(QUOTA_ERROR_MESSAGE);
      expect(formatJobQuotaErrorMessage({})).toContain("Billing & Plans");
    });

    it("computes exhausted state accurately across STARTER, stacked credit, PAY_PER_JOB, and FREE tiers", () => {
      const starterExhausted = getCompanyQuotaState(
        createMockRecruiterEntitlements({
          tier: "STARTER",
          jobSlots: {
            activeJobsCount: 2,
            softLimit: 2,
            payPerJobCreditsRemaining: 0,
            isSoftLimitOnly: true,
          },
        }),
      );
      expect(starterExhausted.isExhausted).toBe(true);
      expect(starterExhausted.summaryMessage).toContain("2 of 2");

      const starterWithStackedCredit = getCompanyQuotaState(
        createMockRecruiterEntitlements({
          tier: "STARTER",
          jobSlots: {
            activeJobsCount: 2,
            softLimit: 2,
            payPerJobCreditsRemaining: 1,
            isSoftLimitOnly: true,
          },
        }),
      );
      expect(starterWithStackedCredit.isExhausted).toBe(false);

      const ppjEmpty = getCompanyQuotaState(
        createMockRecruiterEntitlements({
          tier: "PAY_PER_JOB",
          jobSlots: {
            activeJobsCount: 1,
            softLimit: 1,
            payPerJobCreditsRemaining: 0,
            isSoftLimitOnly: false,
          },
        }),
      );
      expect(ppjEmpty.isExhausted).toBe(true);
      expect(ppjEmpty.summaryMessage).toContain("0 Pay Per Job credits");

      const freeUnlimited = getCompanyQuotaState(
        createMockRecruiterEntitlements({
          tier: "FREE",
          jobSlots: {
            activeJobsCount: 5,
            softLimit: null,
            payPerJobCreditsRemaining: 0,
            isSoftLimitOnly: true,
          },
        }),
      );
      expect(freeUnlimited.isExhausted).toBe(false);
    });
  });

  it("JobWizardView shows inline quota alert with Billing & Plans link and preserves draft on error", async () => {
    const user = userEvent.setup();
    saveJobWizardDraft({
      title: "Principal Backend Engineer",
      description:
        "Design resilient distributed APIs, workers, and deterministic scoring services.",
      workArrangement: "REMOTE",
      location: "Dhaka",
      jobType: "FULL_TIME",
      experienceLevel: "SENIOR",
      responsibilities: [],
      eligibilityNotes: "",
      closesAt: "",
      skills: [
        {
          skillId: "skill-ts",
          name: "TypeScript",
          isPreferred: false,
          weight: 100,
          minimum: 0,
        },
      ],
      assessmentId: null,
      assessmentTitle: null,
      assessmentStartsAt: null,
      assessmentEndsAt: null,
      assessmentDurationSecs: null,
      assessmentQuestionCount: null,
    });

    const mutate = vi.fn(
      (
        _payload: unknown,
        options?: { onError?: (error: unknown) => void },
      ) => {
        options?.onError?.({
          status: 403,
          data: { message: QUOTA_ERROR_MESSAGE },
        });
      },
    );
    hooks.useCreateJob.mockReturnValue(createMutationMock({ mutate }));

    render(<JobWizardView />);

    const saveDraftBtn = screen.getByRole("button", { name: /Save Draft/i });
    await user.click(saveDraftBtn);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Job posting quota reached");
    expect(alert).toHaveTextContent(QUOTA_ERROR_MESSAGE);
    expect(
      within(alert).getByRole("link", { name: /Upgrade in Billing & Plans/i }),
    ).toHaveAttribute("href", "/recruiter/billing");

    expect(
      screen.getByDisplayValue("Principal Backend Engineer"),
    ).toBeInTheDocument();
    expect(saveDraftBtn).not.toBeDisabled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("JobWizardView shows proactive warning when quota is exhausted without disabling Save Draft", () => {
    hooks.usePaymentEntitlements.mockReturnValue(
      createQueryMock(
        wrapApiResponse(
          createMockRecruiterEntitlements({
            tier: "STARTER",
            jobSlots: {
              activeJobsCount: 2,
              softLimit: 2,
              payPerJobCreditsRemaining: 0,
              isSoftLimitOnly: true,
            },
          }),
        ),
      ),
    );

    render(<JobWizardView />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Active job quota reached");
    expect(
      within(alert).getByRole("link", { name: /Upgrade in Billing & Plans/i }),
    ).toHaveAttribute("href", "/recruiter/billing");
    expect(
      screen.getByRole("button", { name: /Save Draft/i }),
    ).not.toBeDisabled();
  });

  it("JobPreviewView shows inline quota alert and keeps draft intact when Publish Role fails with 403 quota", async () => {
    const user = userEvent.setup();
    saveJobWizardDraft({
      title: "Staff Platform Architect",
      description:
        "Lead platform reliability, CI/CD governance, and API architecture across teams.",
      workArrangement: "HYBRID",
      location: "Dhaka",
      jobType: "FULL_TIME",
      experienceLevel: "STAFF",
      responsibilities: ["Own service SLOs"],
      eligibilityNotes: "",
      closesAt: "",
      skills: [
        {
          skillId: "skill-node",
          name: "Node.js",
          isPreferred: false,
          weight: 100,
          minimum: 0,
        },
      ],
      assessmentId: null,
      assessmentTitle: null,
      assessmentStartsAt: null,
      assessmentEndsAt: null,
      assessmentDurationSecs: null,
      assessmentQuestionCount: null,
    });

    const mutate = vi.fn(
      (
        _payload: unknown,
        options?: { onError?: (error: unknown) => void },
      ) => {
        options?.onError?.({
          status: 403,
          data: { message: QUOTA_ERROR_MESSAGE },
        });
      },
    );
    hooks.useCreateJob.mockReturnValue(createMutationMock({ mutate }));

    render(<JobPreviewView />);

    await user.click(screen.getByRole("button", { name: /Publish Role/i }));

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(QUOTA_ERROR_MESSAGE);
    expect(
      within(alert).getByRole("link", { name: /Upgrade in Billing & Plans/i }),
    ).toHaveAttribute("href", "/recruiter/billing");
    expect(screen.getByText("Staff Platform Architect")).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("RecruiterJobsPage shows inline quota alert when publishing a draft job fails with 403 quota", async () => {
    const user = userEvent.setup();
    const mutate = vi.fn(
      (
        _vars: unknown,
        options?: { onError?: (error: unknown) => void },
      ) => {
        options?.onError?.({
          status: 403,
          data: { message: QUOTA_ERROR_MESSAGE },
        });
      },
    );
    hooks.useUpdateJob.mockReturnValue(createMutationMock({ mutate }));

    render(<RecruiterJobsPage />);

    await user.click(screen.getByRole("button", { name: /^Publish$/i }));

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(QUOTA_ERROR_MESSAGE);
    expect(
      within(alert).getByRole("link", { name: /Upgrade in Billing & Plans/i }),
    ).toHaveAttribute("href", "/recruiter/billing");
  });
});
