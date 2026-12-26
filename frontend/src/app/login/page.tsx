"use client";

import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { getGithubAuthUrl, getGoogleAuthUrl } from "@/api/auth.api";
import { GithubIcon } from "@/asset/svg/GithubIcon";
import { GoogleIcon } from "@/asset/svg/GoogleIcon";
import { gooeyToast } from "@/components/ui/goey-toaster";
import { useLogin } from "@/hooks/auth.hooks";
import {
  getOAuthErrorMessage,
  resolvePostAuthUrl,
  resolveRecruiterOAuthState,
} from "@/lib/authUtils";
import { LoginZodSchema } from "@/validation";

const subscribeNoop = () => () => {};
const getUrlErrorSnapshot = () =>
  new URLSearchParams(window.location.search).get("error");
const getUrlRedirectSnapshot = () =>
  new URLSearchParams(window.location.search).get("redirect");
const getServerErrorSnapshot = () => null;

export default function LoginPage() {
  const router = useRouter();
  const { mutate: login, isPending: isLoginPending } = useLogin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isGithubLoading, setIsGithubLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [dismissedOAuthError, setDismissedOAuthError] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const urlErrorCode = useSyncExternalStore(
    subscribeNoop,
    getUrlErrorSnapshot,
    getServerErrorSnapshot,
  );
  const urlRedirect = useSyncExternalStore(
    subscribeNoop,
    getUrlRedirectSnapshot,
    getServerErrorSnapshot,
  );
  const [adminOpenOverride, setAdminOpenOverride] = useState<boolean | null>(
    null,
  );
  const isAdminOpen =
    adminOpenOverride ?? Boolean(urlRedirect?.trim().startsWith("/admin"));
  const oauthError = dismissedOAuthError
    ? null
    : getOAuthErrorMessage(urlErrorCode);

  const isPending = isLoginPending || isGithubLoading || isGoogleLoading;

  const getRedirectUrl = () => {
    if (typeof window === "undefined") return undefined;
    return new URLSearchParams(window.location.search).get("redirect") ?? undefined;
  };

  const handleGithubLogin = async () => {
    setDismissedOAuthError(true);
    try {
      setIsGithubLoading(true);
      const response = await getGithubAuthUrl(getRedirectUrl());
      const authorizationUrl = response?.data?.url;
      if (!authorizationUrl) {
        gooeyToast.error("Could not start GitHub sign in", {
          description: "The authorization service did not return a sign-in URL.",
        });
        return;
      }

      window.location.assign(authorizationUrl);
    } catch (error: unknown) {
      const message =
        typeof error === "object" &&
        error !== null &&
        "message" in error &&
        typeof error.message === "string"
          ? error.message
          : "Please try again.";
      gooeyToast.error("GitHub sign-in failed", { description: message });
    } finally {
      setIsGithubLoading(false);
    }
  };

  const handleRecruiterGoogleLogin = async () => {
    setDismissedOAuthError(true);
    try {
      setIsGoogleLoading(true);
      const response = await getGoogleAuthUrl(
        resolveRecruiterOAuthState(getRedirectUrl()),
      );
      const authorizationUrl = response?.data?.url;
      if (!authorizationUrl) {
        gooeyToast.error("Could not start Google sign in", {
          description: "The authorization service did not return a sign-in URL.",
        });
        setIsGoogleLoading(false);
        return;
      }

      window.location.assign(authorizationUrl);
    } catch (error: unknown) {
      const message =
        typeof error === "object" &&
        error !== null &&
        "message" in error &&
        typeof error.message === "string"
          ? error.message
          : "Please try again.";
      gooeyToast.error("Google sign-in failed", { description: message });
      setIsGoogleLoading(false);
    }
  };

  const handleAdminSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDismissedOAuthError(true);
    setEmailError("");
    setPasswordError("");

    const result = LoginZodSchema.safeParse({ email: email.trim(), password });
    if (!result.success) {
      for (const issue of result.error.issues) {
        if (issue.path[0] === "email") setEmailError(issue.message);
        if (issue.path[0] === "password") setPasswordError(issue.message);
      }
      return;
    }

    login(
      { email: result.data.email, password: result.data.password },
      {
        onSuccess: (response) => {
          router.replace(
            resolvePostAuthUrl({
              accessToken: response?.data?.accessToken,
              redirectUrl: getRedirectUrl(),
            }),
          );
          router.refresh();
        },
      },
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between overflow-x-clip bg-zinc-50 dark:bg-[#0D0D0F] px-3 py-4 text-zinc-950 dark:text-zinc-100 antialiased selection:bg-[#D4621A]/30 sm:px-6">
      <main className="flex flex-1 items-center justify-center py-6 sm:py-10">
        <div className="w-full max-w-lg min-w-0">
          <section
            aria-labelledby="login-title"
            className="mx-auto w-full max-w-lg min-w-0 rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xl dark:border-zinc-800 dark:bg-[#121215]/90 sm:p-8"
            id="auth-card"
          >
            <div className="mb-6 min-w-0">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#D4621A]">
                TalentGraph access
              </p>
              <h1
                className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-3xl"
                id="login-title"
              >
                Access Ground Truth
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Evidence-substantiated engineering profiles &amp; hiring
                intelligence.
              </p>
            </div>

            {oauthError && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-medium leading-relaxed text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
              >
                <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>{oauthError}</span>
              </div>
            )}

            <section
              aria-labelledby="candidate-access-title"
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0D0D0F] p-4 sm:p-5"
            >
              <h2
                className="mb-4 text-xs font-semibold uppercase tracking-wide text-zinc-800 dark:text-zinc-200 sm:text-sm"
                id="candidate-access-title"
              >
                CANDIDATE ACCESS (Developer / Engineer)
              </h2>
              <button
                className="flex min-h-12 w-full min-w-0 items-center justify-center gap-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-[#19191C] px-3 py-3 text-sm font-semibold text-zinc-950 dark:text-zinc-100 transition-colors hover:bg-zinc-200 dark:hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 disabled:cursor-not-allowed disabled:opacity-60 sm:gap-3 sm:px-4"
                disabled={isPending}
                onClick={handleGithubLogin}
                type="button"
              >
                {isGithubLoading ? (
                  <span
                    aria-hidden="true"
                    className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
                  />
                ) : (
                  <GithubIcon aria-hidden="true" className="size-4 shrink-0" />
                )}
                <span className="truncate">
                  {isGithubLoading ? "Connecting to GitHub…" : "Continue with GitHub"}
                </span>
              </button>

              <p className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-2.5 text-xs font-medium leading-relaxed text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400">
                <LockKeyhole
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
                <span>
                  Candidates authenticate strictly via GitHub OAuth. Read-only
                  least-privilege repository consent.
                </span>
              </p>
            </section>

            <div className="relative my-6 flex items-center justify-center">
              <div
                aria-hidden="true"
                className="absolute inset-x-0 border-t border-zinc-200 dark:border-zinc-800"
              />
              <span className="relative max-w-[90%] bg-white dark:bg-[#121215] px-3 text-center text-xs font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-400 sm:text-xs">
                OR RECRUITER WORKSPACE LOGIN
              </span>
            </div>

            <div className="mb-4 space-y-2.5">
              <button
                className="flex min-h-12 w-full min-w-0 items-center justify-center gap-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#19191C] px-3 py-3 text-sm font-semibold text-zinc-950 dark:text-zinc-100 transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 disabled:cursor-not-allowed disabled:opacity-60 sm:gap-3 sm:px-4"
                disabled={isPending}
                onClick={handleRecruiterGoogleLogin}
                type="button"
              >
                {isGoogleLoading ? (
                  <span
                    aria-hidden="true"
                    className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
                  />
                ) : (
                  <GoogleIcon aria-hidden="true" className="size-4 shrink-0" />
                )}
                <span className="truncate">
                  {isGoogleLoading
                    ? "Connecting to Google…"
                    : "Continue with Google (Recruiter)"}
                </span>
              </button>
              <p className="text-center text-xs text-zinc-600 dark:text-zinc-400">
                Google sign-in is reserved for recruiter workspaces on the web app.
              </p>
            </div>

            <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <button
                aria-controls="admin-login-panel"
                aria-expanded={isAdminOpen}
                className="flex min-h-10 w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-orange-400 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100"
                onClick={() => setAdminOpenOverride(!isAdminOpen)}
                type="button"
              >
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck
                    aria-hidden="true"
                    className="size-4 text-[#D4621A]"
                  />
                  <span>Sub-Recruiter &amp; Admin sign-in</span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={`size-4 transition-transform ${isAdminOpen ? "rotate-180" : ""}`}
                />
              </button>

              {isAdminOpen && (
                <form
                  className="mt-4 space-y-4 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-[#0D0D0F]/70"
                  id="admin-login-panel"
                  onSubmit={handleAdminSubmit}
                >
                  <div className="min-w-0">
                    <label
                      className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200"
                      htmlFor="adminEmail"
                    >
                      Work or Admin Email
                    </label>
                    <div className="relative">
                      <ShieldCheck
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-zinc-500"
                      />
                      <input
                        aria-describedby={
                          emailError ? "adminEmailError" : "adminEmailHelperText"
                        }
                        aria-invalid={Boolean(emailError)}
                        autoComplete="username"
                        className="h-11 w-full min-w-0 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0D0D0F] pl-10 pr-3 text-sm text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-500 focus:border-[#D4621A] focus:outline-none focus:ring-1 focus:ring-[#D4621A]"
                        id="adminEmail"
                        name="email"
                        onChange={(event) => {
                          setEmail(event.target.value);
                          setEmailError("");
                        }}
                        placeholder="subrecruiter@company.com"
                        required
                        type="email"
                        value={email}
                      />
                    </div>
                    {emailError ? (
                      <p
                        className="mt-1.5 text-xs text-red-700 dark:text-red-400"
                        id="adminEmailError"
                      >
                        {emailError}
                      </p>
                    ) : (
                      <p
                        className="mt-1.5 text-xs leading-relaxed text-zinc-500"
                        id="adminEmailHelperText"
                      >
                        For provisioned Sub-Recruiters and System Administrators.
                      </p>
                    )}
                  </div>

                  <div className="min-w-0">
                    <label
                      className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200"
                      htmlFor="adminPassword"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <KeyRound
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-zinc-500"
                      />
                      <input
                        aria-describedby={
                          passwordError ? "adminPasswordError" : undefined
                        }
                        aria-invalid={Boolean(passwordError)}
                        autoComplete="current-password"
                        className="h-11 w-full min-w-0 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0D0D0F] pl-10 pr-11 text-sm text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-500 focus:border-[#D4621A] focus:outline-none focus:ring-1 focus:ring-[#D4621A]"
                        id="adminPassword"
                        name="password"
                        onChange={(event) => {
                          setPassword(event.target.value);
                          setPasswordError("");
                        }}
                        placeholder="••••••••"
                        required
                        type={showPassword ? "text" : "password"}
                        value={password}
                      />
                      <button
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute inset-y-0 right-0 flex items-center px-3.5 text-zinc-500 transition-colors hover:text-zinc-950 dark:hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-orange-400"
                        onClick={() => setShowPassword((visible) => !visible)}
                        type="button"
                      >
                        {showPassword ? (
                          <EyeOff aria-hidden="true" className="size-[18px]" />
                        ) : (
                          <Eye aria-hidden="true" className="size-[18px]" />
                        )}
                      </button>
                    </div>
                    {passwordError && (
                      <p
                        className="mt-1.5 text-xs text-red-700 dark:text-red-400"
                        id="adminPasswordError"
                      >
                        {passwordError}
                      </p>
                    )}
                  </div>

                  <button
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#D4621A] px-4 py-3 text-sm font-semibold text-[#18181B] transition-colors hover:bg-[#b85215] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={isPending}
                    type="submit"
                  >
                    {isLoginPending ? (
                      <span
                        aria-hidden="true"
                        className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                      />
                    ) : null}
                    {isLoginPending ? "Signing in…" : "Sign In"}
                    {!isLoginPending && (
                      <ArrowRight aria-hidden="true" className="size-4" />
                    )}
                  </button>
                </form>
              )}
            </div>

            <div className="mt-6 border-t border-zinc-200 dark:border-zinc-800 pt-5 text-center">
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400 sm:text-sm">
                Don&apos;t have an account?{" "}
                <Link
                  className="inline-flex items-center gap-1 font-semibold text-orange-700 dark:text-orange-400 transition-colors hover:text-orange-700 dark:hover:text-orange-300 hover:underline"
                  href="/register"
                >
                  Create an account / Register
                  <ArrowUpRight aria-hidden="true" className="size-3.5" />
                </Link>
              </p>
            </div>
          </section>
        </div>
      </main>

      <footer className="w-full border-t border-zinc-200 dark:border-zinc-800 pt-4 text-center text-xs text-zinc-500">
        Evidence-based technical recruitment · TalentGraph
      </footer>
    </div>
  );
}
