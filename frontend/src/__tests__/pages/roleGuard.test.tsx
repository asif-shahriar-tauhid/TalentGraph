import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleGuard } from "@/components/common/RoleGuard";
import type { User, UserRole } from "@/types";
import {
  createMockCandidateUser,
  createMockRecruiterUser,
} from "../helpers/portalFixtures";
import { mockNavigation } from "../setup";

const authState = vi.hoisted(() => ({
  user: undefined as User | undefined,
  role: undefined as UserRole | undefined,
  isAuthenticated: false,
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
  logout: vi.fn(),
  logoutPending: false,
}));

vi.mock("@/providers/authProvider", () => ({
  useAuth: () => authState,
}));

describe("RoleGuard", () => {
  beforeEach(() => {
    mockNavigation.reset();
    mockNavigation.setPathname("/recruiter/dashboard");
    authState.user = undefined;
    authState.role = undefined;
    authState.isAuthenticated = false;
    authState.isLoading = false;
    authState.logout = vi.fn();
    authState.logoutPending = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders default verifying screen and custom fallback while auth loads", () => {
    authState.isLoading = true;

    const { rerender } = render(
      <RoleGuard allowedRoles={["CANDIDATE"]}>
        <div>Protected content</div>
      </RoleGuard>,
    );
    expect(screen.getByText("Verifying Clearance...")).toBeInTheDocument();
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();

    rerender(
      <RoleGuard
        allowedRoles={["CANDIDATE"]}
        fallback={<div>Custom auth loader</div>}
      >
        <div>Protected content</div>
      </RoleGuard>,
    );
    expect(screen.getByText("Custom auth loader")).toBeInTheDocument();
  });

  it("redirects unauthenticated visitors to login with the current path", () => {
    mockNavigation.setPathname("/candidate/profile");

    render(
      <RoleGuard allowedRoles={["CANDIDATE"]}>
        <div>Protected content</div>
      </RoleGuard>,
    );

    expect(
      screen.getByText("Session required. Redirecting to login..."),
    ).toBeInTheDocument();
    expect(mockNavigation.replace).toHaveBeenCalledWith(
      "/login?redirect=%2Fcandidate%2Fprofile",
    );
  });

  it("blocks mismatched roles with Clearance Restricted, supports manual actions, and auto-redirects", () => {
    vi.useFakeTimers();
    const cand = createMockCandidateUser();
    authState.user = cand;
    authState.role = cand.role;
    authState.isAuthenticated = true;

    render(
      <RoleGuard allowedRoles={["RECRUITER", "SUB_RECRUITER"]}>
        <div>Recruiter secret</div>
      </RoleGuard>,
    );

    expect(screen.getByText("Clearance Restricted")).toBeInTheDocument();
    expect(screen.getByText("CANDIDATE")).toBeInTheDocument();
    expect(screen.queryByText("Recruiter secret")).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /go to your designated portal/i }),
    );
    expect(mockNavigation.replace).toHaveBeenCalledWith("/candidate");

    fireEvent.click(
      screen.getByRole("button", { name: /sign in with different account/i }),
    );
    expect(authState.logout).toHaveBeenCalledTimes(1);

    mockNavigation.replace.mockClear();
    act(() => {
      vi.advanceTimersByTime(1250);
    });
    expect(mockNavigation.replace).toHaveBeenCalledWith("/candidate");
  });

  it("renders protected children for authorized candidate and sub-recruiter roles", () => {
    const cand = createMockCandidateUser();
    authState.user = cand;
    authState.role = cand.role;
    authState.isAuthenticated = true;

    const { rerender } = render(
      <RoleGuard allowedRoles={["CANDIDATE"]}>
        <div>Candidate workspace ready</div>
      </RoleGuard>,
    );
    expect(screen.getByText("Candidate workspace ready")).toBeInTheDocument();

    const subRec = createMockRecruiterUser({ role: "SUB_RECRUITER" });
    authState.user = subRec;
    authState.role = subRec.role;

    rerender(
      <RoleGuard allowedRoles={["RECRUITER", "SUB_RECRUITER"]}>
        <div>Recruiter workspace ready</div>
      </RoleGuard>,
    );
    expect(screen.getByText("Recruiter workspace ready")).toBeInTheDocument();
  });
});
