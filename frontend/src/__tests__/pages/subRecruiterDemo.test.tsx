import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RecruiterCompanyPage from "@/app/(dashboard)/recruiter/company/page";
import RecruiterLayout from "@/app/(dashboard)/recruiter/layout";
import {
  createMockRecruiterCompany,
  createMockRecruiterDashboard,
  createMockRecruiterUser,
  createMutationMock,
  createQueryMock,
  wrapApiResponse,
} from "../helpers/portalFixtures";

const authState = vi.hoisted(() => ({
  user: null as ReturnType<typeof createMockRecruiterUser> | null,
}));

const hooks = vi.hoisted(() => ({
  useMyCompany: vi.fn(),
  useRecruiterDashboard: vi.fn(),
  useCreateCompany: vi.fn(),
  useUpdateMyCompany: vi.fn(),
  useUploadCompanyLogo: vi.fn(),
  useSubmitCompanyVerification: vi.fn(),
  useGetMySubRecruiters: vi.fn(),
  useCreateSubRecruiter: vi.fn(),
  useRemoveSubRecruiter: vi.fn(),
}));

vi.mock("@/providers/authProvider", () => ({
  useAuth: () => ({
    user: authState.user,
    role: authState.user?.role ?? null,
    isAuthenticated: Boolean(authState.user),
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    logout: vi.fn(),
    logoutPending: false,
  }),
}));

vi.mock("@/components/layouts/dashboard", () => ({
  DashboardShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/hooks", () => hooks);

describe("Sub-recruiter demo improvements", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = createMockRecruiterUser();
    hooks.useMyCompany.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterCompany())),
    );
    hooks.useRecruiterDashboard.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterDashboard())),
    );
    hooks.useCreateCompany.mockReturnValue(createMutationMock());
    hooks.useUpdateMyCompany.mockReturnValue(createMutationMock());
    hooks.useUploadCompanyLogo.mockReturnValue(createMutationMock());
    hooks.useSubmitCompanyVerification.mockReturnValue(createMutationMock());
    hooks.useGetMySubRecruiters.mockReturnValue(
      createQueryMock(
        wrapApiResponse([
          {
            ...createMockRecruiterUser({
              id: "sub-1",
              name: "Jane Sub",
              email: "jane@northstar.example",
              role: "SUB_RECRUITER",
            }),
            needPasswordChange: true,
          },
        ]),
      ),
    );
    hooks.useCreateSubRecruiter.mockReturnValue(createMutationMock());
    hooks.useRemoveSubRecruiter.mockReturnValue(createMutationMock());
  });

  it("shows temporary password banner with settings link only when needPasswordChange is true", () => {
    authState.user = createMockRecruiterUser({
      role: "SUB_RECRUITER",
      needPasswordChange: true,
    });
    const { rerender } = render(
      <RecruiterLayout>
        <p>Workspace body</p>
      </RecruiterLayout>,
    );

    const link = screen.getByRole("link", { name: "Update password" });
    expect(link).toHaveAttribute("href", "/recruiter/settings");
    expect(screen.getByText(/Temporary password active/i)).toBeInTheDocument();

    authState.user = createMockRecruiterUser({
      role: "SUB_RECRUITER",
      needPasswordChange: false,
    });
    rerender(
      <RecruiterLayout>
        <p>Workspace body</p>
      </RecruiterLayout>,
    );

    expect(screen.queryByText(/Temporary password active/i)).not.toBeInTheDocument();
  });

  it("renders Password Change Pending pill and shows copyable credentials after provisioning", async () => {
    const user = userEvent.setup();
    hooks.useCreateSubRecruiter.mockReturnValue({
      mutate: (_payload: unknown, options?: { onSuccess?: () => void }) => {
        options?.onSuccess?.();
      },
      isPending: false,
    });

    render(<RecruiterCompanyPage />);

    expect(screen.getByText("Password Change Pending")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Provision Sub-Recruiter/i }));
    await user.type(screen.getByLabelText("Full Name"), "Tariq Hasan");
    await user.type(screen.getByLabelText("Email Address"), "tariq@acme.dev");
    await user.type(
      screen.getByLabelText(/Temporary Password/i),
      "TempPass123!",
    );
    await user.click(screen.getByRole("button", { name: /Create Sub-Recruiter/i }));

    expect(screen.getByText("Sub-Recruiter Provisioned")).toBeInTheDocument();
    expect(screen.getByText("tariq@acme.dev")).toBeInTheDocument();
    expect(screen.getByText("TempPass123!")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copy Credentials/i })).toBeInTheDocument();
  });
});
