import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RecruiterBillingPage from "@/app/(dashboard)/recruiter/billing/page";
import ApplicantsRankingsView from "@/components/recruiter/ApplicantsRankingsView";
import HiringPipelineView from "@/components/recruiter/HiringPipelineView";
import RecruiterAssessmentsHubView from "@/components/recruiter/RecruiterAssessmentsHubView";
import RecruiterSettingsView from "@/components/recruiter/RecruiterSettingsView";
import { ThemeProvider } from "@/providers/themeProvider";
import {
  createMockAssessmentTemplates,
  createMockJobApplicantsResponse,
  createMockPayments,
  createMockRecruiterCompany,
  createMockRecruiterEntitlements,
  createMockRecruiterJobs,
  createMockRecruiterUser,
  createMockTemplateAttempts,
  createMutationMock,
  createQueryMock,
  wrapApiResponse,
} from "../helpers/portalFixtures";

const mockUser = createMockRecruiterUser();

const hooks = vi.hoisted(() => ({
  useRecruiterJobs: vi.fn(),
  useJobApplicants: vi.fn(),
  useUpdateApplicationStatus: vi.fn(),
  useDownloadJobApplicantCvsZip: vi.fn(),
  useCompareJobCandidates: vi.fn(),
  useAssessmentTemplates: vi.fn(),
  useTemplateAttempts: vi.fn(),
  usePublishTemplateScores: vi.fn(),
  useInitiatePayment: vi.fn(),
  useMyPayments: vi.fn(),
  useOpenPaymentInvoice: vi.fn(),
  usePaymentEntitlements: vi.fn(),
  useMyCompany: vi.fn(),
  useGetMyPersonalData: vi.fn(),
  useUpdateProfile: vi.fn(),
  useUploadProfileImage: vi.fn(),
  useDeleteProfileImage: vi.fn(),
  useChangePassword: vi.fn(),
  useDeleteMyAccount: vi.fn(),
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

describe("Recruiter review, pipeline, billing, and settings pages", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    hooks.useRecruiterJobs.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterJobs())),
    );
    hooks.useJobApplicants.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockJobApplicantsResponse())),
    );
    hooks.useUpdateApplicationStatus.mockReturnValue(createMutationMock());
    hooks.useDownloadJobApplicantCvsZip.mockReturnValue(createMutationMock());
    hooks.useCompareJobCandidates.mockReturnValue(createMutationMock());
    hooks.useAssessmentTemplates.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockAssessmentTemplates())),
    );
    hooks.useTemplateAttempts.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockTemplateAttempts())),
    );
    hooks.usePublishTemplateScores.mockReturnValue(createMutationMock());
    hooks.useInitiatePayment.mockReturnValue(createMutationMock());
    hooks.useMyPayments.mockReturnValue(
      createQueryMock(
        wrapApiResponse(createMockPayments(), "OK", {
          page: 1,
          limit: 10,
          total: 1,
          totalPages: 1,
        }),
      ),
    );
    hooks.useOpenPaymentInvoice.mockReturnValue(createMutationMock());
    hooks.usePaymentEntitlements.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterEntitlements())),
    );
    hooks.useMyCompany.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterCompany())),
    );
    hooks.useGetMyPersonalData.mockReturnValue(
      createQueryMock(wrapApiResponse(mockUser)),
    );
    hooks.useUpdateProfile.mockReturnValue(createMutationMock());
    hooks.useUploadProfileImage.mockReturnValue(createMutationMock());
    hooks.useDeleteProfileImage.mockReturnValue(createMutationMock());
    hooks.useChangePassword.mockReturnValue(createMutationMock());
    hooks.useDeleteMyAccount.mockReturnValue(createMutationMock());
  });

  describe("ApplicantsRankingsView", () => {
    it("renders applicants and triggers stage updates from the row selector", async () => {
      const user = userEvent.setup();
      const statusMutation = createMutationMock();
      hooks.useUpdateApplicationStatus.mockReturnValue(statusMutation);

      const { container } = render(<ApplicantsRankingsView />);

      expect(
        container.querySelector('[data-tour="recruiter-applicants-controls"]'),
      ).toBeInTheDocument();
      expect(screen.getByText("Fasiha Rahman")).toBeInTheDocument();
      expect(screen.getByText("Arif Hossain")).toBeInTheDocument();

      const stageSelect = container.querySelector<HTMLSelectElement>(
        '[data-tour="recruiter-applicant-stage-select"]',
      );
      expect(stageSelect).not.toBeNull();
      if (stageSelect) {
        await user.selectOptions(stageSelect, "SHORTLISTED");
        expect(statusMutation.mutate).toHaveBeenCalledTimes(1);
      }
    });

    it("shows empty message when no applicants match filters", () => {
      hooks.useJobApplicants.mockReturnValue(
        createQueryMock(
          wrapApiResponse({
            ...createMockJobApplicantsResponse(),
            applicants: [],
          }),
        ),
      );

      render(<ApplicantsRankingsView />);
      expect(
        screen.getByText("No applicants match your filters"),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /download all cvs \(zip\)/i }),
      ).toBeDisabled();
    });

    it("triggers bulk CV ZIP download with the jobId when clicked", async () => {
      const user = userEvent.setup();
      const zipMutation = createMutationMock();
      hooks.useDownloadJobApplicantCvsZip.mockReturnValue(zipMutation);

      render(<ApplicantsRankingsView jobId="job-1" />);

      const zipButton = screen.getByRole("button", {
        name: /download all cvs \(zip\)/i,
      });
      expect(zipButton).toBeEnabled();

      await user.click(zipButton);
      expect(zipMutation.mutate).toHaveBeenCalledTimes(1);
      expect(zipMutation.mutate).toHaveBeenCalledWith({
        jobId: "job-1",
        status: undefined,
        fallbackFileName: expect.any(String),
      });
    });

    it("shows loading state and disables bulk CV ZIP button while preparing", () => {
      hooks.useDownloadJobApplicantCvsZip.mockReturnValue(
        createMutationMock({ isPending: true }),
      );

      render(<ApplicantsRankingsView jobId="job-1" />);

      const preparingButton = screen.getByRole("button", {
        name: /preparing zip\.\.\./i,
      });
      expect(preparingButton).toBeDisabled();
    });
  });

  describe("RecruiterAssessmentsHubView", () => {
    it("renders assessment templates and open-attempts CTA", () => {
      const { container } = render(<RecruiterAssessmentsHubView />);

      expect(
        container.querySelector('[data-tour="recruiter-assessments-review"]'),
      ).toBeInTheDocument();
      expect(
        container.querySelector('[data-tour="recruiter-assessment-open-btn"]'),
      ).toBeInTheDocument();
      expect(
        screen.getByText("TypeScript Architecture Exam"),
      ).toBeInTheDocument();
    });

    it("renders empty-state CTA when no templates exist", () => {
      hooks.useAssessmentTemplates.mockReturnValue(
        createQueryMock(wrapApiResponse([])),
      );

      const { container } = render(<RecruiterAssessmentsHubView />);
      expect(
        container.querySelector(
          '[data-tour="recruiter-assessments-empty-cta"]',
        ),
      ).toBeInTheDocument();
    });
  });

  describe("HiringPipelineView", () => {
    it("renders all 4 stage columns and shortlists a candidate on click", async () => {
      const user = userEvent.setup();
      const statusMutation = createMutationMock();
      hooks.useUpdateApplicationStatus.mockReturnValue(statusMutation);

      const { container } = render(<HiringPipelineView />);

      expect(
        container.querySelector('[data-tour="recruiter-pipeline-stage-board"]'),
      ).toBeInTheDocument();
      expect(screen.getByText("Applied & Under Review")).toBeInTheDocument();
      expect(screen.getByText("Shortlisted")).toBeInTheDocument();
      expect(screen.getByText("Technical Interview")).toBeInTheDocument();
      expect(screen.getByText("Rejected")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: /shortlist/i }));
      expect(statusMutation.mutate).toHaveBeenCalledTimes(1);
    });
  });

  describe("RecruiterBillingPage", () => {
    it("renders billing plans, bKash checkout action, and invoice history", async () => {
      const user = userEvent.setup();
      const payMutation = createMutationMock();
      hooks.useInitiatePayment.mockReturnValue(payMutation);

      const { container } = render(<RecruiterBillingPage />);

      expect(
        container.querySelector('[data-tour="recruiter-billing-plans"]'),
      ).toBeInTheDocument();
      expect(screen.getByText("INV-2026-0001")).toBeInTheDocument();

      const bkashBtn = container.querySelector<HTMLButtonElement>(
        '[data-tour="recruiter-billing-bkash-btn"]',
      );
      expect(bkashBtn).not.toBeNull();
      if (bkashBtn) {
        await user.click(bkashBtn);
        expect(payMutation.mutate).toHaveBeenCalledTimes(1);
      }
    });
  });

  describe("RecruiterSettingsView", () => {
    it("renders settings panel, validates password mismatch, and saves profile edits", async () => {
      const user = userEvent.setup();
      const updateProfile = createMutationMock();
      hooks.useUpdateProfile.mockReturnValue(updateProfile);

      const { container } = render(
        <ThemeProvider>
          <RecruiterSettingsView />
        </ThemeProvider>,
      );

      expect(
        container.querySelector('[data-tour="recruiter-settings-panel"]'),
      ).toBeInTheDocument();

      const nameInput = screen.getByDisplayValue("Tariq Mahmud");
      await user.clear(nameInput);
      await user.type(nameInput, "Tariq M. Rahman");
      await user.click(screen.getByRole("button", { name: /save/i }));
      expect(updateProfile.mutate).toHaveBeenCalledWith(
        { name: "Tariq M. Rahman" },
        expect.anything(),
      );

      const pwdInputs = container.querySelectorAll<HTMLInputElement>(
        'input[type="password"]',
      );
      expect(pwdInputs.length).toBeGreaterThanOrEqual(3);
      await user.type(pwdInputs[0], "OldPass@1");
      await user.type(pwdInputs[1], "NewPass@2");
      await user.type(pwdInputs[2], "Mismatch@3");
      await user.click(
        screen.getByRole("button", { name: /update password/i }),
      );
      expect(
        screen.getByText(/do not match/i),
      ).toBeInTheDocument();
    });
  });
});
