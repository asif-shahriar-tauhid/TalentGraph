import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleGuard } from "@/components/common/RoleGuard";
import {
  clearClientAuthCookie,
  getClientAuthToken,
  syncClientAuthCookie,
} from "@/lib/authUtils";
import { proxy } from "@/proxy";
import type { User, UserRole } from "@/types";
import {
  createMockCandidateUser,
  createMockRecruiterUser,
} from "../helpers/portalFixtures";
import { mockNavigation } from "../setup";

function makeJwt(payload: Record<string, unknown>): string {
  const encodeBase64Url = (value: string) =>
    btoa(
      encodeURIComponent(value).replace(/%([0-9A-F]{2})/g, (_match, p1: string) =>
        String.fromCharCode(parseInt(p1, 16)),
      ),
    )
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

  return `${encodeBase64Url('{"alg":"HS256","typ":"JWT"}')}.${encodeBase64Url(
    JSON.stringify(payload),
  )}.sig`;
}

function createRequest(pathWithQuery: string, accessToken?: string): NextRequest {
  const url = new URL(pathWithQuery, "http://localhost:3000");
  if (!accessToken) {
    return new NextRequest(url);
  }
  return new NextRequest(url, {
    headers: {
      cookie: `accessToken=${accessToken}`,
    },
  });
}

function getRedirectTarget(response: Response): URL {
  expect(response.status).toBe(307);
  const location = response.headers.get("location");
  expect(location).not.toBeNull();
  return new URL(location as string);
}

describe("proxy middleware login & role-guard edge cases", () => {
  const futureExp = () => Math.floor(Date.now() / 1000) + 3600;
  const pastExp = () => Math.floor(Date.now() / 1000) - 3600;

  describe("unauthenticated redirects", () => {
    it("redirects missing cookie on /candidate/dashboard to login with redirect param", () => {
      const response = proxy(createRequest("/candidate/dashboard"));
      const target = getRedirectTarget(response);

      expect(target.pathname).toBe("/login");
      expect(target.searchParams.get("redirect")).toBe("/candidate/dashboard");
    });

    it("preserves query string when redirecting /recruiter/jobs?status=open to login", () => {
      const response = proxy(createRequest("/recruiter/jobs?status=open"));
      const target = getRedirectTarget(response);

      expect(target.pathname).toBe("/login");
      expect(target.searchParams.get("redirect")).toBe(
        "/recruiter/jobs?status=open",
      );
    });

    it("redirects expired JWT on /candidate/profile to login", () => {
      const expiredToken = makeJwt({
        sub: "cand-expired",
        role: "CANDIDATE",
        exp: pastExp(),
      });
      const response = proxy(createRequest("/candidate/profile", expiredToken));
      const target = getRedirectTarget(response);

      expect(target.pathname).toBe("/login");
      expect(target.searchParams.get("redirect")).toBe("/candidate/profile");
    });

    it("redirects malformed JWT on /recruiter/dashboard to login", () => {
      const response = proxy(
        createRequest("/recruiter/dashboard", "not-a-valid-jwt"),
      );
      const target = getRedirectTarget(response);

      expect(target.pathname).toBe("/login");
      expect(target.searchParams.get("redirect")).toBe("/recruiter/dashboard");
    });

    it("allows unauthenticated visitors on /login without redirecting", () => {
      const response = proxy(createRequest("/login"));

      expect(response.headers.get("location")).toBeNull();
    });
  });

  describe("candidate-to-recruiter block", () => {
    it("redirects authenticated CANDIDATE away from recruiter routes", () => {
      const candidateToken = makeJwt({
        sub: "cand-1",
        role: "CANDIDATE",
        exp: futureExp(),
      });

      for (const path of ["/recruiter/dashboard", "/recruiter/jobs/123"]) {
        const response = proxy(createRequest(path, candidateToken));
        const target = getRedirectTarget(response);
        expect(target.pathname).toBe("/candidate");
      }
    });

    it("prevents authenticated CANDIDATE from bypassing role boundary via /login?redirect=", () => {
      const candidateToken = makeJwt({
        sub: "cand-1",
        role: "CANDIDATE",
        exp: futureExp(),
      });
      const response = proxy(
        createRequest("/login?redirect=%2Frecruiter%2Fjobs", candidateToken),
      );
      const target = getRedirectTarget(response);

      expect(target.pathname).toBe("/candidate");
    });
  });

  describe("reauth loop-breaker on auth pages", () => {
    it("allows /login with reauth=1 or reason=session_expired and clears stale accessToken cookie", () => {
      const recruiterToken = makeJwt({
        sub: "rec-stale",
        role: "RECRUITER",
        exp: futureExp(),
      });

      for (const path of [
        "/login?redirect=%2Frecruiter%2Fdashboard&reauth=1",
        "/login?redirect=%2Frecruiter%2Fdashboard&reason=session_expired",
      ]) {
        const response = proxy(createRequest(path, recruiterToken));
        expect(response.headers.get("location")).toBeNull();
        expect(response.headers.get("set-cookie")).toContain("accessToken=;");
      }
    });
  });

  describe("recruiter-to-candidate block", () => {
    it("redirects authenticated RECRUITER away from candidate routes", () => {
      const recruiterToken = makeJwt({
        sub: "rec-1",
        role: "RECRUITER",
        exp: futureExp(),
      });

      for (const path of ["/candidate/dashboard", "/candidate/cv-builder"]) {
        const response = proxy(createRequest(path, recruiterToken));
        const target = getRedirectTarget(response);
        expect(target.pathname).toBe("/recruiter");
      }
    });

    it("redirects authenticated SUB_RECRUITER away from /candidate/assessments", () => {
      const subRecruiterToken = makeJwt({
        sub: "sub-rec-1",
        role: "SUB_RECRUITER",
        exp: futureExp(),
      });
      const response = proxy(
        createRequest("/candidate/assessments", subRecruiterToken),
      );
      const target = getRedirectTarget(response);

      expect(target.pathname).toBe("/recruiter");
    });
  });

  describe("authorized pass-through sanity", () => {
    it("allows valid CANDIDATE, RECRUITER, and SUB_RECRUITER tokens on matching portals", () => {
      const candidateToken = makeJwt({
        sub: "cand-1",
        role: "CANDIDATE",
        exp: futureExp(),
      });
      const recruiterToken = makeJwt({
        sub: "rec-1",
        role: "RECRUITER",
        exp: futureExp(),
      });
      const subRecruiterToken = makeJwt({
        sub: "sub-rec-1",
        role: "SUB_RECRUITER",
        exp: futureExp(),
      });

      expect(
        proxy(createRequest("/candidate/dashboard", candidateToken)).headers.get(
          "location",
        ),
      ).toBeNull();
      expect(
        proxy(createRequest("/recruiter/jobs", recruiterToken)).headers.get(
          "location",
        ),
      ).toBeNull();
      expect(
        proxy(createRequest("/recruiter/jobs", subRecruiterToken)).headers.get(
          "location",
        ),
      ).toBeNull();
    });
  });
});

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

describe("RoleGuard login & role-guard edge cases", () => {
  beforeEach(() => {
    clearClientAuthCookie();
    mockNavigation.reset();
    authState.user = undefined;
    authState.role = undefined;
    authState.isAuthenticated = false;
    authState.isLoading = false;
    authState.isError = false;
    authState.logout = vi.fn();
    authState.logoutPending = false;
  });

  afterEach(() => {
    clearClientAuthCookie();
    vi.useRealTimers();
  });

  describe("unauthenticated redirects", () => {
    it("blocks protected recruiter content and redirects unauthenticated visitors to login", () => {
      mockNavigation.setPathname("/recruiter/jobs");

      render(
        <RoleGuard allowedRoles={["RECRUITER", "SUB_RECRUITER"]}>
          <div>Recruiter protected jobs</div>
        </RoleGuard>,
      );

      expect(
        screen.getByText("Session required. Redirecting to login..."),
      ).toBeInTheDocument();
      expect(
        screen.queryByText("Recruiter protected jobs"),
      ).not.toBeInTheDocument();
      expect(mockNavigation.replace).toHaveBeenCalledWith(
        "/login?redirect=%2Frecruiter%2Fjobs",
      );
    });

    it("blocks children and redirects when auth state is partial (isAuthenticated true, user missing)", () => {
      mockNavigation.setPathname("/candidate/settings");
      authState.isAuthenticated = true;
      authState.user = undefined;
      authState.role = "CANDIDATE";

      render(
        <RoleGuard allowedRoles={["CANDIDATE"]}>
          <div>Candidate settings secret</div>
        </RoleGuard>,
      );

      expect(
        screen.getByText("Session required. Redirecting to login..."),
      ).toBeInTheDocument();
      expect(
        screen.queryByText("Candidate settings secret"),
      ).not.toBeInTheDocument();
      expect(mockNavigation.replace).toHaveBeenCalledWith(
        "/login?redirect=%2Fcandidate%2Fsettings",
      );
    });

    it("clears stale client cookie and passes reauth=1 when /auth/me errors or token cookie exists", () => {
      mockNavigation.setPathname("/recruiter/dashboard");
      authState.isError = true;
      syncClientAuthCookie("stale.token.value");

      render(
        <RoleGuard allowedRoles={["RECRUITER", "SUB_RECRUITER"]}>
          <div>Recruiter protected content</div>
        </RoleGuard>,
      );

      expect(getClientAuthToken()).toBeNull();
      expect(mockNavigation.replace).toHaveBeenCalledWith(
        "/login?redirect=%2Frecruiter%2Fdashboard&reauth=1",
      );
    });

    it("escalates to reauth=1 after 600ms if unauthenticated guard remains mounted (invisible HttpOnly cookie bounce)", () => {
      vi.useFakeTimers();
      mockNavigation.setPathname("/recruiter/dashboard");
      authState.isError = false;

      render(
        <RoleGuard allowedRoles={["RECRUITER", "SUB_RECRUITER"]}>
          <div>Recruiter protected content</div>
        </RoleGuard>,
      );

      expect(mockNavigation.replace).toHaveBeenCalledWith(
        "/login?redirect=%2Frecruiter%2Fdashboard",
      );

      mockNavigation.replace.mockClear();
      act(() => {
        vi.advanceTimersByTime(650);
      });

      expect(mockNavigation.replace).toHaveBeenCalledWith(
        "/login?redirect=%2Frecruiter%2Fdashboard&reauth=1",
      );
    });
  });

  describe("candidate-to-recruiter block", () => {
    it("blocks CANDIDATE from /recruiter/pipeline and auto-redirects to /candidate", () => {
      vi.useFakeTimers();
      mockNavigation.setPathname("/recruiter/pipeline");
      const candidate = createMockCandidateUser();
      authState.user = candidate;
      authState.role = candidate.role;
      authState.isAuthenticated = true;

      render(
        <RoleGuard allowedRoles={["RECRUITER", "SUB_RECRUITER"]}>
          <div>Recruiter pipeline data</div>
        </RoleGuard>,
      );

      expect(screen.getByText("Clearance Restricted")).toBeInTheDocument();
      expect(screen.getByText("CANDIDATE")).toBeInTheDocument();
      expect(
        screen.queryByText("Recruiter pipeline data"),
      ).not.toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1250);
      });
      expect(mockNavigation.replace).toHaveBeenCalledWith("/candidate");
    });
  });

  describe("recruiter-to-candidate block", () => {
    it("blocks RECRUITER from /candidate/dashboard, supports portal button, and auto-redirects to /recruiter", () => {
      vi.useFakeTimers();
      mockNavigation.setPathname("/candidate/dashboard");
      const recruiter = createMockRecruiterUser();
      authState.user = recruiter;
      authState.role = recruiter.role;
      authState.isAuthenticated = true;

      render(
        <RoleGuard allowedRoles={["CANDIDATE"]}>
          <div>Candidate dashboard data</div>
        </RoleGuard>,
      );

      expect(screen.getByText("Clearance Restricted")).toBeInTheDocument();
      expect(screen.getByText("RECRUITER")).toBeInTheDocument();
      expect(
        screen.queryByText("Candidate dashboard data"),
      ).not.toBeInTheDocument();

      fireEvent.click(
        screen.getByRole("button", { name: /go to your designated portal/i }),
      );
      expect(mockNavigation.replace).toHaveBeenCalledWith("/recruiter");

      mockNavigation.replace.mockClear();
      act(() => {
        vi.advanceTimersByTime(1250);
      });
      expect(mockNavigation.replace).toHaveBeenCalledWith("/recruiter");
    });

    it("blocks SUB_RECRUITER from /candidate/profile and auto-redirects to /recruiter", () => {
      vi.useFakeTimers();
      mockNavigation.setPathname("/candidate/profile");
      const subRecruiter = createMockRecruiterUser({ role: "SUB_RECRUITER" });
      authState.user = subRecruiter;
      authState.role = subRecruiter.role;
      authState.isAuthenticated = true;

      render(
        <RoleGuard allowedRoles={["CANDIDATE"]}>
          <div>Candidate profile data</div>
        </RoleGuard>,
      );

      expect(screen.getByText("Clearance Restricted")).toBeInTheDocument();
      expect(screen.getByText("SUB_RECRUITER")).toBeInTheDocument();
      expect(
        screen.queryByText("Candidate profile data"),
      ).not.toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1250);
      });
      expect(mockNavigation.replace).toHaveBeenCalledWith("/recruiter");
    });
  });
});
