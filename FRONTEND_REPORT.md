# TalentGraph Frontend — Complete Architecture, Codebase Inventory & Phase 1 Hardening Report

**Prepared for:** Team Lead  
**Repository Scope:** `d:\TalentGraph\frontend` (**100% of the Web Frontend** — 119 source files, 41 Next.js App Router routes)  
**Portals Covered:** Public & Authentication, Candidate Portal (full inventory; untouched reference), Recruiter Portal, Admin Portal, and Shared Platform Infrastructure  
**Guardrail Compliance:** `AGENTS.md`, `frontend/AGENTS.md`, `frontend/DESIGN.md`, `TalentGraph_STITCH_SOURCE_OF_TRUTH_v1.3.md`  
**Candidate Portal Isolation:** **0** Candidate files modified during Phase 1 Recruiter/Admin/Public unification and responsive hardening

---

## 1. Executive Summary

The TalentGraph web frontend is a **Next.js 16.4.6 (App Router) + React 19.3 + TypeScript 5 + Tailwind CSS v4** application powering four distinct surfaces under a single unified design system:
1. **Public & Authentication Surface** (`/`, `/pricing`, `/login`, `/register`, `/signup`, `/forgot-password`, `/reset-password`, `/account-verify`, `/unauthorized`)
2. **Candidate Portal** (`/candidate/*` — 11 routes, 9 rich view components, wired to live Auth/Profile/CV/GitHub/User hooks)
3. **Recruiter Portal** (`/recruiter/*` — 20 routes, 10 rich view components + session draft store, unified with Candidate 1:1)
4. **Admin Governance Portal** (`/admin/*` — 8 routes, unified onto `DashboardShell` + `RoleGuard` with live User Directory API hooks)

### Key Milestones Delivered
- **Full-Codebase Frontend Audit & Architecture Map:** Complete inventory of all 41 routes, 119 `src/` files, API services (`src/api/`), TanStack Query hooks (`src/hooks/`), HTTP/JWT/Cookie utilities (`src/lib/`), React Context providers (`src/providers/`), Next.js middleware (`src/proxy.ts`), Zod v4 schemas (`src/validation/`), and UI primitives (`src/components/ui/`).
- **Phase 1 Recruiter, Admin & Public Hardening:** Unified Recruiter and Admin onto the shared `DashboardShell` + `DashboardSidebar` rail/drawer model (removing legacy `AdminSidebar.tsx` and restoring `RoleGuard` on Admin), removed `GlobalHeader` from all dashboard routes with zero vertical offset gap (`min-h-dvh`), defined missing Tailwind v4 `@theme` tokens while isolating Candidate CSS 1:1, standardized all icons onto `lucide-react`, added `/admin/settings`, and eliminated all mock personas, fake counts, and light/dark contrast defects.
- **Automated Multi-Breakpoint Verification (Headless Chrome CDP):** Executed **148 live headless Chrome checks** across **37 route cases × 4 viewports (`360px`, `768px`, `1024px`, `1280px`)**, catching and resolving 10 real pixel-level overlap/clipping/crushed-column bugs until achieving **37/37 PASS (148/148 clean)** alongside passing `npm run lint` (0 errors, 0 warnings) and `npm run build` (41/41 routes, TypeScript clean).

---

## 2. Technology Stack, Configuration & Directory Topology

### 2.1 Core Dependencies (`frontend/package.json`)
| Category | Package / Version | Role |
| :--- | :--- | :--- |
| **Framework & Runtime** | `next@16.4.6`, `react@19.3.1`, `react-dom@19.3.1`, `typescript@5` | App Router SSR/SSG, React 19, strict TypeScript |
| **Styling & Design System** | `tailwindcss@4.3.5`, `@tailwindcss/postcss@4.3.5`, `@tailwindcss/turbopack@4`, `clsx`, `tailwind-merge`, `class-variance-authority` | Tailwind v4 `@theme` design tokens, variant primitives |
| **UI Primitives & Icons** | `@base-ui/react@1.0.0-alpha.0`, `lucide-react@1.82.0`, `goey-toast@0.6.0`, `qrcode.react@4.2.0` | Accessible primitives, unified iconography, toast notifications, mobile assessment QR bridge |
| **Data, Forms & Validation** | `@tanstack/react-query@5.108.4`, `@tanstack/react-form@1.33.6`, `ofetch@1.4.1`, `zod@4.6.7` | Server-state caching/mutations, typed form validation, HTTP client with silent JWT refresh |
| **Linting** | `eslint@10`, `eslint-config-next@16.4.6` | Strict Next.js & React lint enforcement |

### 2.2 Build & Runtime Configuration (`frontend/next.config.ts`)
- **Dev Server Stability (`AGENTS.md`):** `"dev": "next dev --webpack"` is configured in `package.json` to avoid Windows Turbopack CSS memory crashes (`0xc0000409`). Production builds use `next build` (Turbopack).
- **Image Optimization:** WebP + AVIF enabled; remote patterns whitelisted for `res.cloudinary.com` (avatars/uploads) and `avatars.githubusercontent.com` (GitHub OAuth avatars).
- **API Proxy Rewrite:** Rewrites `/api/v1/:path*` to `BACKEND_INTERNAL_URL || NEXT_PUBLIC_API_BASE_URL || http://localhost:5000/api/v1` for same-origin cookie compatibility in production deployments.

### 2.3 Actual `frontend/src/` Directory Map (119 Files)
> **Folder Convention Note:** Rather than separate `src/services/` or `src/context/` directories, this codebase organizes HTTP services under `src/api/` and React Context providers under `src/providers/`.

```text
frontend/src/
├── api/                          # Typed HTTP service modules (4 files: auth, candidate, user, index)
├── app/                          # Next.js App Router (41 active routes + root layouts/error boundaries)
│   ├── (dashboard)/
│   │   ├── admin/                # 8 pages + AdminLayout (DashboardShell + RoleGuard)
│   │   ├── candidate/            # 11 pages + CandidateLayout (DashboardShell + candidateRail)
│   │   └── recruiter/            # 20 pages + RecruiterLayout (DashboardShell)
│   ├── (public)/
│   │   ├── (authentication)/     # account-verify, forgot-password, register, reset-password
│   │   └── (marketing)/          # landing page (/) + MarketingLayout (Footer)
│   ├── login/, pricing/, signup/, unauthorized/
│   └── layout.tsx, globals.css, loading.tsx, error.tsx, global-error.tsx, not-found.tsx
├── asset/svg/                    # Brand & OAuth SVGs (Logo.tsx, GithubIcon.tsx)
├── components/
│   ├── candidate/                # 9 Candidate portal view modules (untouched reference)
│   ├── recruiter/                # 10 Recruiter portal view modules + jobWizardDraft.ts
│   ├── layouts/dashboard/        # Unified DashboardShell, DashboardSidebar, dashboard.types.ts
│   ├── layouts/public/           # AuthLayout.tsx, Footer.tsx
│   ├── layout/                   # GlobalHeader.tsx (public/auth-only sticky header)
│   ├── common/                   # RoleGuard.tsx, ThemeToggle.tsx, UserAvatar.tsx
│   ├── form/                     # 5 TanStack Form auth forms (login, register, verify, forgot, reset)
│   ├── ui/                       # 7 primitives (badge, button, field, goey-toaster, input, spinner, textarea)
│   └── Hero.tsx, Features.tsx, CallToAction.tsx
├── hooks/                        # TanStack Query hooks (auth.hooks, candidate.hooks, user.hooks, index)
├── lib/                          # apiClient.ts, authUtils.ts, utils.ts
├── providers/                    # AuthProvider, QueryProvider, ThemeProvider, root Providers wrapper
├── types/                        # auth.types, candidate.types, dashboard.types, user.types, index
├── validation/                   # auth.validation.ts (Zod v4 schemas)
└── proxy.ts                      # Next.js 16 Edge/Middleware route protection & role redirection
```

---

## 3. Shared Auth, API Client, Providers, Hooks & Infrastructure Inventory

### 3.1 Middleware & Route Protection (`src/proxy.ts` & `src/components/common/RoleGuard.tsx`)
- **Server-Side Gate (`src/proxy.ts`):** Matches `/candidate/:path*`, `/recruiter/:path*`, `/admin/:path*`, `/login`, `/register`, `/forgot-password`, `/reset-password`, and `/account-verify`.
  - Decodes `accessToken` cookie JWT payload via `decodeJwtPayload()` (checking `exp` and `role`).
  - Redirects already-authenticated users visiting auth pages straight to their role dashboard (`resolvePostAuthUrl()`).
  - Enforces strict role prefix isolation (`CANDIDATE` → `/candidate`, `RECRUITER`/`SUB_RECRUITER` → `/recruiter`, `SYSTEM_ADMIN`/`ADMIN` → `/admin`); unauthenticated visits redirect to `/login?redirect=...`.
  - Allows unauthenticated local development preview (`NODE_ENV === "development"` on `localhost`/`127.0.0.1` when no `accessToken` cookie is set) to accelerate UI development.
- **Client-Side Gate (`src/components/common/RoleGuard.tsx`):** Wraps all three dashboard portals via `DashboardShell`. Reads `useAuth()`, renders a branded `"Verifying Clearance..."` spinner while loading, redirects unauthenticated sessions to `/login?redirect=...`, and renders a `"Clearance Restricted"` card with automatic 1.2s redirect to the user's designated portal on role mismatch.

### 3.2 HTTP Client & Auth Utilities (`src/lib/`)
| File | Key Exports & Responsibilities |
| :--- | :--- |
| **`src/lib/apiClient.ts`** | `ofetch`-based `apiClient` (`credentials: "include"`). Resolves relative `/api/v1` in production (to use Next.js rewrites) and `NEXT_PUBLIC_API_BASE_URL` or `http://localhost:5000/api/v1` locally. Injects `Authorization: Bearer <token>` from `getClientAuthToken()`. Implements **singleton silent token refresh (`refreshPromise`)** on `401` (excluding `/auth/login`, `/auth/register`, `/auth/refresh-token`, `/auth/verify-email`): calls `POST /auth/refresh-token`, syncs the new `accessToken` cookie, and retries the original request transparently; clears cookie on refresh failure. |
| **`src/lib/authUtils.ts`** | `decodeJwtPayload()` (UTF-8 safe base64url decoder), `syncClientAuthCookie()` (`SameSite=Lax`, conditional `Secure` over HTTPS, 24h TTL), `clearClientAuthCookie()`, `getClientAuthToken()`, `getRoleDashboardUrl()`, and `resolvePostAuthUrl()` (prevents open redirects & enforces role portal boundaries). |
| **`src/lib/utils.ts`** | `cn(...inputs)` class merging helper (`clsx` + `tailwind-merge`). |

### 3.3 React Context Providers (`src/providers/`)
Root wrapper `src/providers/index.tsx` nests `ThemeProvider (defaultTheme="dark")` → `QueryProvider` → `AuthProvider`:
- **`ThemeProvider` (`src/providers/themeProvider.tsx`):** Supports `"dark" | "light" | "system"` persisted in `localStorage("app-theme")`, synchronized across tabs via `useSyncExternalStore` + `storage` events and OS `prefers-color-scheme` listeners. Toggles both `.dark` and `.light` classes plus `colorScheme` on `<html>`, paired with an anti-FOUC inline `<script>` in `src/app/layout.tsx`.
- **`QueryProvider` (`src/providers/queryProvider.tsx`):** SSR-safe singleton `@tanstack/react-query` client with `staleTime: 60_000` (60s).
- **`AuthProvider` (`src/providers/authProvider.tsx`):** Exposes `{ user, role, isAuthenticated, isLoading, isError, refetch, logout, logoutPending }` backed by `useGetME()` and `useLogout()`.

### 3.4 API Service Modules (`src/api/`) & TanStack Query Hooks (`src/hooks/`)
| Service Module | Endpoints Covered | Companion Hooks (`src/hooks/`) |
| :--- | :--- | :--- |
| **`auth.api.ts`** | `POST /auth/login`, `POST /auth/register`, `POST /auth/verify-email`, `GET /auth/me`, `POST /auth/logout`, `POST /auth/refresh-token`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/change-password`, `GET /auth/github/url`, `POST /auth/github`, `POST /auth/github/connect`, `DELETE /auth/github/disconnect` | `auth.hooks.ts`: `useGetME`, `useLogin`, `useRegister`, `useVerifyEmail`, `useGithubAuth`, `useConnectGithub`, `useDisconnectGithub`, `useLogout`, `useForgotPassword`, `useResetPassword`, `useChangePassword` |
| **`candidate.api.ts`** | `GET /candidate/profile`, `PATCH /candidate/profile`, `POST /candidate/cv/upload` (`multipart/form-data`), `GET /candidate/cv/status`, `GET /candidate/cv/parsed`, `GET /candidate/github/repos`, `POST /candidate/github/repos/select`, `POST /candidate/github/sync`, `GET /candidate/github/sync/status` | `candidate.hooks.ts`: `useCandidateProfile`, `useUpdateCandidateProfile`, `useUploadCandidateCV`, `useCandidateCVStatus`, `useCandidateParsedCV`, `useGithubPublicRepos`, `useSelectGithubRepos`, `useSyncGithubRepos`, `useGithubSyncStatus` |
| **`user.api.ts`** | `PATCH /users/profile-image`, `DELETE /users/profile-image`, `PATCH /users/profile`, `GET /users/me/data`, `DELETE /users/me`, `POST/GET/DELETE /users/sub-recruiters`, `GET /users`, `GET /users/:id`, `PATCH /users/:id/status`, `PATCH /users/:id/assessment-ban`, `DELETE /users/:id`, `PATCH /users/:id/restore` | `user.hooks.ts`: `useUploadProfileImage`, `useDeleteProfileImage`, `useUpdateProfile`, `useGetMyPersonalData`, `useDeleteMyAccount`, `useGetMySubRecruiters`, `useCreateSubRecruiter`, `useRemoveSubRecruiter`, `useGetAllUsers`, `useGetUserById`, `useUpdateUserStatus`, `useUpdateAssessmentBan`, `useSoftDeleteUserByAdmin`, `useRestoreUserByAdmin` |

### 3.5 Validation, Types, Root Error Boundaries & Shared UI Components
- **Zod v4 Schemas (`src/validation/auth.validation.ts`):** `passwordSchema` (min 8 chars + uppercase + lowercase + digit + special char), `LoginZodSchema`, `RegisterZodSchema`, `VerifyEmailZodSchema` (6-digit OTP), `ForgotPasswordZodSchema`, `ResetPasswordZodSchema`, `ChangePasswordZodSchema`.
- **Domain Types (`src/types/`):**
  - `auth.types.ts`: `UserRole` (`CANDIDATE | RECRUITER | SUB_RECRUITER | ADMIN | SYSTEM_ADMIN`), `SubscriptionTier`, `CompanyVerificationStatus`, `User`, `JWTPayload`, auth payloads.
  - `candidate.types.ts`: `CandidateProfileResponse`, `CVUploadResponse`, `CVStatusResponse`, `CVParsedResponse`, `GitHubRepoItem`, `SyncQuota`, `VerifiedSkillSummary`, `GitHubSyncStatusResponse`.
  - `user.types.ts`: `UpdateProfilePayload`, `UpdateUserStatusPayload`, `UpdateAssessmentBanPayload`, `CreateSubRecruiterPayload`, `PersonalDataExport`, `NotificationItem`.
  - `dashboard.types.ts`: `ApiResponse<T>`, `NavItem`, `NavGroup`, `DashboardShellProps`.
- **Root App Router Boundaries (`src/app/`):** `layout.tsx`, `globals.css`, `loading.tsx`, `error.tsx`, `global-error.tsx`, `not-found.tsx`.
- **Shared UI & Forms (`src/components/`):**
  - `ui/`: `badge.tsx`, `button.tsx`, `field.tsx`, `goey-toaster.tsx`, `input.tsx`, `spinner.tsx`, `textarea.tsx`.
  - `common/`: `RoleGuard.tsx`, `ThemeToggle.tsx`, `UserAvatar.tsx`.
  - `form/`: `login-form.tsx`, `register-form.tsx`, `verify-email-form.tsx`, `forgot-password-form.tsx`, `reset-password-form.tsx`.
  - `layouts/public/`: `AuthLayout.tsx`, `Footer.tsx`.
  - `layouts/dashboard/`: `DashboardShell.tsx`, `DashboardSidebar.tsx`, `dashboard.types.ts`.
  - `layout/`: `GlobalHeader.tsx`.

---

## 4. Complete Route Inventory (All 41 App Router Routes)

### 4.1 Public & Authentication Routes (9 Routes)
| Route | File Path | Purpose & Key Wiring |
| :--- | :--- | :--- |
| **`/`** | `app/(public)/(marketing)/page.tsx` | Marketing landing page (`Hero`, `Features` 4-step provenance walkthrough + audience cards + screening charter, `CallToAction`, `Footer`). |
| **`/pricing`** | `app/pricing/page.tsx` | Canonical BDT pricing plans (`Candidate Free ৳0`, `Candidate Premium ৳299/mo`, `Recruiter Starter ৳2,000/mo`, `Recruiter Growth ৳5,000/mo`, `Pay Per Job ৳2,500`). |
| **`/login`** | `app/login/page.tsx` | Dual-mode authentication: Candidate GitHub OAuth (`getGithubAuthUrl`) + Recruiter/Admin workspace email/password login (`useLogin`, `LoginZodSchema`). |
| **`/register`** | `app/(public)/(authentication)/register/page.tsx` | Re-exports `SignupPage` (`/signup`) as the canonical registration entry point. |
| **`/signup`** | `app/signup/page.tsx` | Dual-tab registration (Candidate GitHub OAuth + Recruiter onboarding via `useRegister` & `RegisterZodSchema`) with Proofline Engine sidebar and staging simulation state controls. |
| **`/account-verify`** | `app/(public)/(authentication)/account-verify/page.tsx` | 6-digit OTP email verification (`VerifyEmailForm` + `useVerifyEmail`). |
| **`/forgot-password`** | `app/(public)/(authentication)/forgot-password/page.tsx` | Recovery OTP dispatch (`ForgotPasswordForm` + `useForgotPassword`). |
| **`/reset-password`** | `app/(public)/(authentication)/reset-password/page.tsx` | OTP-verified password reset (`ResetPasswordForm` + `useResetPassword`). |
| **`/unauthorized`** | `app/unauthorized/page.tsx` | Access Restricted fallback view with return home action. |

---

### 4.2 Candidate Portal — Complete Inventory (11 Routes, 9 View Components)
> **Status:** All Candidate files (`src/app/(dashboard)/candidate/**` and `src/components/candidate/**`) served as the 1:1 architectural and visual reference for Phase 1 and remained **100% untouched** (0 lines modified).

**Layout Shell (`app/(dashboard)/candidate/layout.tsx`):** Wraps all Candidate routes in `DashboardShell` (`userRole="CANDIDATE"`, `alwaysVisibleSidebar`, `candidateRail`) with the `AST v2.4 Grounded` monthly quota pill (`useGithubSyncStatus`, 3 syncs/month) and 3 navigation groups (*My Portfolio*, *Opportunities*, *Account*).

| Route | Page Wrapper | Primary View Component & Size | Features & Live API Hooks Wired |
| :--- | :--- | :--- | :--- |
| **`/candidate`** | `candidate/page.tsx` | Redirects to `/candidate/dashboard` | Server redirect (`next/navigation`). |
| **`/candidate/dashboard`** | `candidate/dashboard/page.tsx` | `CandidateDashboardView.tsx` (576 lines) | Workspace overview: personal readiness KPIs, pending mobile proctored assessment card, Applications summary, Grounded SkillGraph Summary, and Mobile Assessment Station QR bridge. **Live hooks:** `useAuth`, `useCandidateProfile`, `useCandidateCVStatus`, `useGithubSyncStatus`, `useSyncGithubRepos`. |
| **`/candidate/profile`** | `candidate/profile/page.tsx` | `CandidateProfileView.tsx` (1,255 lines) | Personal Credentials editor, Active CV & Document Ingestion (PDF/DOCX), Immutable Snapshot Ledger, Connected GitHub Repository selection, Academic Background editor, Normalized Skills & Proofline Anchors. *(Interactive UI ready; API mutations available in `candidate.hooks.ts` for full wire-up.)* |
| **`/candidate/skillgraph`** | `candidate/skillgraph/page.tsx` | `CandidateSkillGraphView.tsx` (925 lines) | Normalized Competency Radar visualization, Compare for a Job panel, Evidence Matrix & AST Prooflines table, Evidence-Grounded Skill Improvement Roadmap, and on-demand sync trigger. **Live hooks:** `useAuth`, `useGithubSyncStatus`, `useSyncGithubRepos`. |
| **`/candidate/jobs`** | `candidate/jobs/page.tsx` | Standalone server page (43 lines) | Explore Verified Jobs discovery shell with honest empty state until backend job discovery endpoint is connected; links to `/candidate/applications`. |
| **`/candidate/jobs/[jobId]`** | `candidate/jobs/[jobId]/page.tsx` | `JobDetailsApplicationView.tsx` (1,110 lines) | Role overview, Proctored Assessment Requirement banner, Grounded Evidence-Fit Analysis, Role Specifications & Responsibilities, Grounding Repositories selector, and Candidate Quick-Apply drawer. |
| **`/candidate/applications`** | `candidate/applications/page.tsx` | `CandidateApplicationsView.tsx` (926 lines) | Application status pipeline tracker, Proofline Dossier Integrity verification panel, and Bound Dossier Snapshot viewer. |
| **`/candidate/assessments`** | `candidate/assessments/page.tsx` | `CandidateAssessmentsView.tsx` (680 lines) | Active mobile assessment invitations, Audited Assessment Transcripts, Mobile Station Bridge (`qrcode.react` `QRCodeSVG` pairing), Platform Proctoring Charter (fixed 5 front-camera snapshots, human review only), and Practice & Calibration section. |
| **`/candidate/notifications`** | `candidate/notifications/page.tsx` | `CandidateNotificationsView.tsx` (564 lines) | Grouped notification feed (*Today*, *Earlier this week*), Delivery Channels preferences, Privacy & Integrity Charter, and Sync & Pipeline Status side panel. |
| **`/candidate/settings`** | `candidate/settings/page.tsx` | `CandidateSettingsView.tsx` (1,631 lines) | Account identity & password security, GitHub connection & revocation modal, Appearance & Environment (`useTheme`), Notification Rules, Attestation Health, GDPR Personal Data Export, and Account Deletion flow. **Live hooks:** `useAuth`, `useTheme`, `useCandidateProfile`, `useChangePassword`, `useDeleteMyAccount`, `useDisconnectGithub`, `useGetMyPersonalData`, `useGithubPublicRepos`, `useGithubSyncStatus`. |
| **`/candidate/subscription`** | `candidate/subscription/page.tsx` | `CandidateSubscriptionView.tsx` (729 lines) | Merit-First Integrity Guarantee banner, Candidate Free (`৳0`) vs. Candidate Premium (`৳299/mo`) comparison, Monthly Quota & Entitlement Ledger, Transaction & Invoicing History, and Platform Boundary & Webhook Reconciliation notice. |

---

### 4.3 Recruiter Portal — Complete Inventory (20 Routes, 10 View Components)
**Layout Shell (`app/(dashboard)/recruiter/layout.tsx`):** Wraps all Recruiter routes in `DashboardShell` (`userRole="RECRUITER"`, permits `RECRUITER` & `SUB_RECRUITER`, `alwaysVisibleSidebar`, company verification pill via `useAuth()`) with 3 navigation groups (*Hiring desk*, *Candidate review*, *Organization*).

| Route | Page / Primary Component | Functional Scope |
| :--- | :--- | :--- |
| **`/recruiter`** | `recruiter/page.tsx` | Redirects cleanly to `/recruiter/dashboard` (replaced legacy mock page). |
| **`/recruiter/dashboard`** | `recruiter/dashboard/page.tsx` | Recruitment Operations KPIs, unverified-company banner (`useAuth()`), applicant velocity chart, Active Job Openings table, recent hiring events. |
| **`/recruiter/company`** | `recruiter/company/page.tsx` | Company Profile & Accreditation, verification documents workflow, and team/sub-recruiter management. |
| **`/recruiter/jobs`** | `recruiter/jobs/page.tsx` | Job Postings & Deterministic Quotas ledger, status tabs, department/level/sort filters, skill weight breakdown, and quick-create modal. |
| **`/recruiter/jobs/new`** | `JobWizardView.tsx` (+ `jobWizardDraft.ts`) | 5-step Job Creation Wizard: Basics & Role Scope, Requirements & Taxonomy, Deterministic Skill Weight Matrix (`sum === 100%`), Mobile Assessment Protocol (5 fixed snapshots), and draft persistence. |
| **`/recruiter/jobs/new/preview`** | `JobPreviewView.tsx` | Step 5 Publish Gate: 6-point pre-flight compliance verification checklist and final job publication preview. |
| **`/recruiter/jobs/[jobId]/edit`** | `JobEditWeightsView.tsx` | Requisition Weight Editor: interactive weight & minimum-score sliders summing to `100.0%` + configuration history panel. |
| **`/recruiter/applicants`** & **`/recruiter/jobs/[jobId]/applicants`** | `ApplicantsRankingsView.tsx` | Deterministic Applicant Rankings table, search/filter toolbar, CSV export, and drill-down into candidate dossiers & comparison. |
| **`/recruiter/candidates/[candidateId]`** & **`/recruiter/jobs/[jobId]/candidates/[candidateId]`** | `CandidateEvaluationView.tsx` | Candidate Evaluation & Evidence Explorer: composite match score, AST commit proofline viewer, skill evidence table, and recruiter action panel. |
| **`/recruiter/jobs/[jobId]/candidates/compare`** | `CandidateComparisonView.tsx` | Dual-Audit side-by-side Deterministic Candidate Comparison matrix (`min-w-[760px]` scrollable comparison table) + CSV export. |
| **`/recruiter/assessments`** & **`/recruiter/assessments/[assessmentId]/review`** | `AssessmentReviewView.tsx` | Assessment Review & Snapshot Audit: timed mobile sandbox metrics, 5 front-camera snapshot trail for manual human review, and integrity verdict workflow. |
| **`/recruiter/pipeline`** & **`/recruiter/jobs/[jobId]/pipeline`** | `HiringPipelineView.tsx` | 4-stage Hiring Pipeline (*Under Review → Shortlisted → Technical Stage → Final Decision & Offer*), advancement dossier, panelist assignment, and interview protocol scheduling. |
| **`/recruiter/pipeline/offer`** & **`/recruiter/jobs/[jobId]/pipeline/offer`** | `FormalOfferView.tsx` | Stage 4 Formal Offer Protocol: Verified Artifact Trail, Technical Interview Consensus Scorecard, BDT Compensation & Signing Bonus configuration, and offer dispatch controls. |
| **`/recruiter/billing`** | `recruiter/billing/page.tsx` | Billing & Subscription Management: operational BDT plans (`Starter ৳2,000`, `Growth ৳5,000`, `Pay Per Job ৳2,500`), Strict Meritocracy charter, invoice ledger, and checkout setup modal. |
| **`/recruiter/settings`** | `RecruiterSettingsView.tsx` | 5-section settings suite (*Profile & Identity*, *Company Affiliation*, *Authentication & Security* wired to `useChangePassword`, *Notifications & Alerts*, *Appearance & Audit* wired to `useTheme`). |

---

### 4.4 Admin Governance Portal — Complete Inventory (8 Routes)
**Layout Shell (`app/(dashboard)/admin/layout.tsx`):** Migrated onto unified `DashboardShell` + `RoleGuard` (`userRole="SYSTEM_ADMIN"`, permits `SYSTEM_ADMIN` & `ADMIN`) with Governance Shell audit pill and 2 navigation groups (*Governance queues*, *Operations & billing*).

| Route | File Path | Functional Scope & Wiring |
| :--- | :--- | :--- |
| **`/admin`** | `admin/page.tsx` | Operational Governance overview: clickable KPI queue cards, daily review throughput chart, queue composition, Worker Health, and searchable/exportable audit events. |
| **`/admin/company-verification`** | `admin/company-verification/page.tsx` | Dual-check Company Legitimacy & Recruiter Affiliation verification triage queue, live search toggle, CSV audit export, and review policy guide. |
| **`/admin/user-directory`** | `admin/user-directory/page.tsx` | **Live API wired** (`useGetAllUsers`, `useGetUserById`, `useUpdateUserStatus`, `useUpdateAssessmentBan`, `useSoftDeleteUserByAdmin`, `useRestoreUserByAdmin`): account filtering, inspector drawer, error banner with Retry, inline destructive-action confirmation modal, and CSV export. |
| **`/admin/jobs-moderation`** | `admin/jobs-moderation/page.tsx` | Flagged job postings moderation queue, real computed tab counters, violation-type filtering, and audit decision panel. |
| **`/admin/integrity-cases`** | `admin/integrity-cases/page.tsx` | Flagged assessment anomaly queue, 5-snapshot proctoring trail inspector, device sensor feed, and mandatory human justification audit suite (Spec §14 compliant — no automated bans or face-recognition verdicts). |
| **`/admin/worker-telemetry`** | `admin/worker-telemetry/page.tsx` | BullMQ/Redis background ingestion queue table, queue dossier, throughput monitor, and audited DLQ/retry operations panel. |
| **`/admin/bdt-subscriptions`** | `admin/bdt-subscriptions/page.tsx` | Signed payment webhook & BDT subscription ledger (`bKash`, `SSLCommerz`, `Stripe`), plan tabs (`Starter`, `Growth`, `Pay Per Job`, `Candidate Premium`), 10-column CSV export, and webhook reconciliation dossier. |
| **`/admin/settings`** | `admin/settings/page.tsx` | *(New in Phase 1)* Spec §6.5 Platform Settings: canonical BDT pricing catalog (`৳0`, `৳299`, `৳2,000`, `৳5,000`, `৳2,500`), GitHub `3 syncs/month` (`Asia/Dhaka`) policy, fixed 5-snapshot assessment policy, admin identity summary, and theme switcher. |

---

## 5. Recruiter, Admin & Public Unification — Phase 1 Architecture & UI Hardening

### 5.1 Design System & CSS Isolation (`frontend/src/app/globals.css`)
- **Tailwind v4 `@theme inline` Tokens:** Defined all missing `:root` (Light) and `.dark` (Dark) semantic color variables (`--color-background`, `--color-foreground`, `--color-card`, `--color-border`, `--color-input`, `--color-primary`, `--color-primary-foreground`, `--color-primary-hover`, `--color-secondary`, `--color-muted`, `--color-muted-foreground`, `--color-destructive`, `--color-ring`).
- **Scoped Modern Portal Rules:** Scoped legacy `!important` light-mode overrides and element-level `1rem !important` rules with `:not(.tg-modern-portal *)`. Because `DashboardShell` applies `.tg-modern-portal` only when `!candidateRail`, Candidate and public pages stay pixel-identical while Recruiter and Admin use native Tailwind hierarchy cleanly.
- **Icon & Font Standardization:** Removed Google `Material+Symbols+Outlined` CSS import and migrated all remaining Material icons in `CandidateComparisonView.tsx` and `FormalOfferView.tsx` onto `lucide-react`.

### 5.2 Unified Dashboard Shell, Sidebar & Public-Only `GlobalHeader`
- **Eliminated Legacy `AdminSidebar.tsx`:** Deleted `AdminSidebar.tsx` (0 remaining references) and unified Admin onto `DashboardShell` + `DashboardSidebar`, restoring `RoleGuard` RBAC protection.
- **1:1 Rail & Drawer Parity:** Recruiter and Admin now match Candidate's `DashboardSidebar` behavior across all screen sizes:
  - Desktop expanded (`>= 1024px`, `lg:w-64` = `256px`), Desktop collapsed (`lg:w-16` = `64px`), Mobile closed (`w-12 sm:w-16` sticky icon rail), and Mobile open (`fixed inset-y-0 left-0 w-64 h-dvh z-50` drawer with `z-40` backdrop, `<X />`, route click, and `Escape` close).
- **Removed `GlobalHeader` From All Dashboard Routes:** `GlobalHeader.tsx` returns `null` on `/recruiter/*`, `/admin/*`, and `/candidate/*`. `DashboardShell` sets `min-h-dvh [--landing-navbar-height:0px]` and renders a compact `h-14 lg:hidden` mobile top bar (hamburger drawer trigger, brand + role badge, Dark/Light theme toggle), eliminating any top vertical offset gap while automatically keeping untouched Candidate sticky panels aligned cleanly.

### 5.3 Content Hygiene, Policy Compliance & Contrast Fixes
- **Removed Hardcoded Mock Personas & Fabricated Claims:** Replaced stale mock recruiter dashboard (`Tanvir Rahman`, `Farhan Ahmed`, `Nusrat Jahan`) with redirect; removed hardcoded sidebar badges (`"24"`, `"1 Offer"`, `"0 In Technical"`), fabricated org names (`"TIGERIT BANGLADESH LTD."`, `"Model: Tiger-RAG-v3.1"`, `"ISO-27001 Audited"`, `"Nagad"`), fake 6-hour worker spike histograms, and Spec §14 face-recognition claims (`"Face Verified"`, `"Face Disparity"`, `"Biometric Presence Validation"` → replaced with `"Visual Presence Flag"` and manual human-review language).
- **High-Contrast Light & Dark Parity:** Standardized primary orange CTAs to dark `#18181B` ink, eliminated all dark-only borders/hovers (`border-[#1F242D]`, `hover:bg-[#1A1A1E]`, etc.), fixed unreadable light-mode amber/orange alert banners, eliminated nested `<main>` elements and dead `href="#"` anchors, and aligned `/admin/settings`, `/pricing`, and `/recruiter/billing` BDT pricing 1:1.

---

## 6. Multi-Breakpoint Responsive Audit & Automated Headless Chrome Verification

> **Automated Verification Methodology:** All **36 unique routes** (37 test cases including both guest and authenticated `GlobalHeader` states on `/`) were audited programmatically using **real headless Chrome via CDP** against the production Next.js server (`next start`), injecting role-scoped JWT cookies (`accessToken`) and mocked `/api/v1/auth/me` responses (`RECRUITER` and `SYSTEM_ADMIN`) so every protected `/recruiter/*` and `/admin/*` view rendered its full authenticated DOM across **`360px`**, **`768px`**, **`1024px`**, and **`1280px`** (**148 live layout checks**). Each check verified:
> 1. **Zero horizontal overflow:** `document.documentElement.scrollWidth <= window.innerWidth`
> 2. **Zero bounding-box collisions (`getBoundingClientRect()`):** header/nav interactive controls and floating hero proof cards
> 3. **Zero crushed multi-column grids (`< 180px` column width)**
> 4. **Zero clipped or over-wrapped header controls (`scrollWidth <= clientWidth + 3`, `height <= 54px`)**
> 5. **Strict `GlobalHeader` gating** (hidden on all `/recruiter/*` and `/admin/*` routes)

### 6.1 Usable Content Width Matrix (Accounting for Chrome & Sidebar)
| Breakpoint | Viewport | Public / Auth Inner Width | Dashboard Sidebar (`DashboardSidebar`) | Dashboard `<main>` Inner Width |
| :--- | :---: | :---: | :---: | :---: |
| **Small Mobile** | `360px` | `328px–340px` | `48px` (`w-12` rail) | **`292px`** (`360 - 48 - 20`) |
| **Large Mobile** | `414px` | `382px–394px` | `48px` (`w-12` rail) | **`346px`** (`414 - 48 - 20`) |
| **Tablet Portrait (`md`)** | `768px` | `720px` | `64px` (`sm:w-16` rail) | **`656px`** (`768 - 64 - 48`) |
| **Tablet Landscape (`lg`)** | `1024px` | `960px` | `256px` (`lg:w-64` expanded) | **`704px`** (`1024 - 256 - 64`) |
| **Desktop (`xl`)** | `1280px` | `1216px` | `256px` (`lg:w-64` expanded) | **`960px`** (`1280 - 256 - 64`) |

> **Key Engineering Finding (`1024px` iPad Pro Sidebar Squeeze):** At `1024px`, Tailwind's `lg:` breakpoint activates while the expanded `256px` sidebar + `lg:p-8` padding reduce usable dashboard width to **`704px`** (`~656px` inside padded cards). Shifting cramped `lg:flex-row` headers, `lg:grid-cols-12` splits, and nested `md:grid-cols-3` / `lg:grid-cols-3` card grids to `xl:` / `2xl:` resolved every tablet-landscape layout crush across both portals.

### 6.2 Public & Auth Responsive Fixes
| File | Affected Viewports | Root Cause | Fix Applied |
| :--- | :--- | :--- | :--- |
| `GlobalHeader.tsx` | `360px`, `414px`, `1024px` | At `360px`, header buttons exceeded `336px` and mobile secondary nav clipped `"About"`. At `1024px` authenticated, headless Chrome measured a **39px bounding-box overlap** (`ox: 39, oy: 42`) between `"About"` and `"Switch to light mode"`. | Compacted `< sm` header (`px-2.5 gap-2`, `Logo size={24}`, `size-8` toggle, `whitespace-nowrap text-xs` actions, `p-1 sm:pr-3` avatar, `overflow-x-clip`, `justify-between gap-3 text-[11px]` mobile nav); switched `1024px` header to flex (`lg:gap-4`, `lg:text-[13px] gap-3` nav, `max-w-20 xl:max-w-28` username, `sm:px-3.5 xl:px-4` CTA) and centered 3-track grid at `xl:`. Verified **0 overlap** in headless Chrome. |
| `Hero.tsx` | `360px`, `1024px`, `1280px` | Redundant mobile `px-4`; floating proof cards overlapped center hero block by `19–43px` at `1024px` and `10–22px` at `1280px`. | Removed redundant mobile padding (`px-0 sm:px-4`); moved inline proof-card grid to `max-w-5xl grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:hidden`; gated floating cards to `hidden xl:block` with `w-[235px] 2xl:w-[255px]` at `left/right-[1%..1.5%]` (`79px+` clearance at `1280px`). |
| `(public)/(marketing)/page.tsx` | `360px`–`768px` | Hardcoded `[--landing-navbar-height:53px]` overrode `RootLayout`'s two-row mobile header height (`89px`). | Removed override so `RootLayout`'s `[--landing-navbar-height:89px] lg:[--landing-navbar-height:58px]` applies cleanly. |
| `Features.tsx`, `CallToAction.tsx`, `Footer.tsx` | `360px`–`1280px` | Non-wrapping `StepPreview` headers collided at `360px`; missing `w-full` on `max-w-[1440px]` flex children; right-aligned mobile footer addresses. | Added `flex-wrap gap-2`, `break-all` on repo paths, `min-w-0 overflow-x-clip`, `w-full`, and `text-left lg:text-right` on footer addresses. |
| `login/page.tsx`, `signup/page.tsx`, `AuthLayout.tsx`, `unauthorized/page.tsx` | `360px`, `414px` | Missing `overflow-x-clip`/`min-w-0` guards; tight mobile card padding; `/signup` role tab sizing & light-mode simulation notice contrast. | Added `overflow-x-clip` & `min-w-0`, tightened mobile padding/tabs, fixed light-mode alert contrast and `#18181B` CTA ink. |

### 6.3 Admin Portal Responsive Fixes
| File | Affected Viewports | Root Cause | Fix Applied |
| :--- | :--- | :--- | :--- |
| `admin/page.tsx` | `360px`, `1024px`, `1280px` | `sm:flex-row` header with `w-40` search totaled `296px > 292px` at `360px`; Worker Health `lg:grid-cols-3` metrics squeezed to `143px < 180px` at `1280px`. | Shifted header to `xl:flex-row`, made expanded search `min-w-0 flex-1 sm:w-52 sm:flex-none`, and shifted Worker Health metrics to `sm:grid-cols-2 2xl:grid-cols-3`. |
| `admin/integrity-cases/page.tsx` | `360px`–`1280px` | `lg:flex-row` header & toolbar collided; `xl:grid-cols-3` inspector crushed snapshot slots (`81px–126px`), sensor feed (`177px` at `768px`), and decision buttons (`126px` at `1280px`). | Shifted header to `xl:flex-row`, toolbar to `2xl:flex-row`, inspector to `2xl:grid-cols-3`, slots to `grid-cols-1 sm:grid-cols-3 2xl:grid-cols-2`, sensor feed to `grid-cols-1 lg:grid-cols-3 2xl:grid-cols-1`, buttons to `sm:grid-cols-2 2xl:grid-cols-1`. |
| `admin/bdt-subscriptions/page.tsx` | `1024px`, `1280px` | `lg:flex-row` header + `w-56` search crowded `704px`; `lg:grid-cols-3` dossier crushed cards to `224px`. | Shifted header & search to `xl:flex-row` / `xl:w-56`, dossier to `xl:grid-cols-3`, action buttons to `sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2`. |
| `admin/worker-telemetry/page.tsx` | `1024px`, `1280px` | `lg:flex-row` header & toolbar collided; `xl:grid-cols-3` inspector squeezed `ACTIVE JOBS` metrics to `77px` at `1280px`. | Shifted header to `xl:flex-row`, toolbar to `2xl:flex-row`, inspector to `2xl:grid-cols-3` (`2xl:col-span-3`), and metrics strip to `sm:grid-cols-3 2xl:grid-cols-1`. |
| `admin/jobs-moderation/page.tsx`, `admin/user-directory/page.tsx`, `admin/company-verification/page.tsx` | `360px`–`1280px` | `lg:flex-row` headers/toolbars collided at `1024px`; missing `min-w-0` on `user-directory` flex column; `sm:grid-cols-3` governance cards measured `180px`; expanded search `w-44` exceeded `292px` at `360px`. | Unified headers/toolbars to `xl:flex-row`, added `min-w-0`, updated governance card grid to `sm:grid-cols-2 2xl:grid-cols-3`, narrowed mobile search to `w-36 sm:w-44`. |

### 6.4 Recruiter Portal Responsive Fixes
| File | Affected Viewports | Root Cause | Fix Applied |
| :--- | :--- | :--- | :--- |
| `FormalOfferView.tsx` | `360px`, `768px`, `1024px`, `1280px` | At `1024px` (iPad Pro `1032px`), `md:flex-row` header squeezed `Audit Proofline` & `Awaiting Candidate Selection` beside title; `Protocol Standing` badge wrapped awkwardly; `md:grid-cols-4` pipeline bar squeezed cards to `154px`; 3-col `VERIFIED ARTIFACT TRAIL` cards measured `169px < 180px` at `1280px`. | Stacked header actions until `xl:flex-row xl:items-end` with `whitespace-nowrap` buttons; compacted `Protocol Standing: Pending` pill (`inline-flex whitespace-nowrap text-[11px] sm:text-xs`); changed stage bar to `sm:grid-cols-2 xl:grid-cols-4`, main split to `xl:grid-cols-12`, and artifact trail grid to `grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3` (`265px+` at `1024px` & `1280px`). |
| `RecruiterSettingsView.tsx` | `360px`–`1280px` | Headless Chrome detected horizontal clipping on `SectionTab` (`291px > 203px` at `360px`, `291px > 275px` at `768px`), tall `58px` tabs, `113px` `OFFERS SEALED` cards at `1280px`, and `< 220px` inner 3-col grids. | Fixed `SectionTab` (`py-2`, `justify-start`, `min-w-0 flex-1 truncate lg:flex-none`), shifted `OFFERS SEALED` to `sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2`, and updated inner 3-col grids to `sm:grid-cols-2 2xl:grid-cols-3`. |
| `recruiter/billing/page.tsx` | `768px`, `1024px`, `1280px` | `lg:grid-cols-12` + `md:grid-cols-3` pricing cards crushed to `130px–210px`. | Shifted main split to `xl:grid-cols-12` and pricing cards to `grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3`. |
| `recruiter/dashboard/page.tsx` & `recruiter/jobs/page.tsx` | `360px`, `414px`, `1280px` | Dashboard jobs table lacked `min-w-[540px]`; Jobs filter bar (`xl:flex-row`) crushed 3 `<select>` filters to `123px` at `1280px`. | Added `min-w-[540px]` to Dashboard jobs table and shifted Jobs filter toolbar to `2xl:flex-row`. |
| `HiringPipelineView.tsx` | `1024px`, `1280px` | Header wrapped 5 controls beside title at `1024px`; `lg:grid-cols-4` stage bar crushed cards (`164px`); `md:grid-cols-3` protocol inputs crushed `<input type="date">`. | Shifted header to `flex-col xl:flex-row`, stage bar to `xl:grid-cols-4`, main split to `xl:grid-cols-12`, and protocol inputs to `sm:grid-cols-2 2xl:grid-cols-3`. |
| `JobEditWeightsView.tsx`, `JobPreviewView.tsx`, `JobWizardView.tsx` | `360px`–`1280px` | `sm:flex-row` header, `lg:grid-cols-12` slider split, 5-step bars, and `lg:flex-row` sticky bars cramped at `1024px`. | Shifted headers/splits/sticky bars to `xl:`, steppers to `sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5`, and skill input to `min-w-[min(100%,140px)]`. |
| `ApplicantsRankingsView.tsx`, `AssessmentReviewView.tsx`, `CandidateEvaluationView.tsx`, `CandidateComparisonView.tsx` | `360px`–`1280px` | Header crowding at `1024px`; `AssessmentReviewView` frames measured `83px` (`360px`) & `171px` (`1280px`); `Request Debrief` buttons measured `150px` (`1280px`); comparison matrix column measured `143px` (`1024px`). | Shifted headers & splits to `xl:`, frames to `grid-cols-1 sm:grid-cols-2 2xl:grid-cols-5`, metadata to `sm:grid-cols-2 2xl:grid-cols-4`, debrief buttons to `sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2`, and comparison table to `min-w-[760px]`. |

---

## 7. Build, Lint & Automated Verification Summary

| Check | Command / Scope | Result |
| :--- | :--- | :--- |
| **Candidate Portal Isolation** | `git status --short` & commit history | **PASS** — **0** Candidate files (`app/(dashboard)/candidate/**`, `components/candidate/**`) modified |
| **Headless Chrome Automated Audit** | Real headless Chrome CDP across **37 route cases** × **4 viewports** (`360px`, `768px`, `1024px`, `1280px`) = **148 live checks** | **PASS — 37/37 route cases (148/148 checks clean)**: **0** horizontal overflows, **0** bounding-box overlaps, **0** `< 180px` crushed columns, **0** clipped/tall-wrapped header controls, **0** `GlobalHeader` leaks on dashboards |
| **Full-Repo ESLint** | `cd d:\TalentGraph\frontend; npm run lint` | **PASS** — Exit `0` (**0** errors, **0** warnings across all 119 files) |
| **Production Build & TypeCheck** | `cd d:\TalentGraph\frontend; npm run build` | **PASS** — Exit `0`, compiled in `3.5s`, TypeScript clean in `6.6s`, **41/41** routes generated |

> **Local Development Stability Reminder (`AGENTS.md`):** Always launch local dev from `frontend/` using `npm run dev` (which invokes `next dev --webpack`). Avoid Turbopack dev mode on Windows due to CSS memory crashes (`0xc0000409`).

---

## 8. Cross-Portal Backend API Integration Matrix & Phase 2 Roadmap

### 8.1 Currently Wired to Live Backend Endpoints
| Portal / Area | Live Wired Routes & Views | Active Hooks / APIs |
| :--- | :--- | :--- |
| **Auth & Session** | `/login`, `/register` (`/signup`), `/account-verify`, `/forgot-password`, `/reset-password`, `AuthProvider` | `useLogin`, `useRegister`, `useVerifyEmail`, `useForgotPassword`, `useResetPassword`, `getGithubAuthUrl`, `useGetME`, `useLogout`, silent `POST /auth/refresh-token` |
| **Candidate Portal** | `/candidate/dashboard`, `/candidate/skillgraph`, `/candidate/settings`, `DashboardSidebar` quota pill | `useCandidateProfile`, `useCandidateCVStatus`, `useGithubSyncStatus`, `useSyncGithubRepos`, `useGithubPublicRepos`, `useChangePassword`, `useDisconnectGithub`, `useGetMyPersonalData`, `useDeleteMyAccount` |
| **Recruiter Portal** | `/recruiter/settings` (password), `RecruiterLayout` & `/recruiter/dashboard` (auth/company status) | `useChangePassword`, `useAuth` |
| **Admin Portal** | `/admin/user-directory` | `useGetAllUsers`, `useGetUserById`, `useUpdateUserStatus`, `useUpdateAssessmentBan`, `useSoftDeleteUserByAdmin`, `useRestoreUserByAdmin` |

### 8.2 Phase 2 Backend API Wiring Backlog (Priority Order)
1. **Candidate Remaining Interactive Flows:**
   - Wire `CandidateProfileView` mutations to existing `useUpdateCandidateProfile`, `useUploadCandidateCV`, `useCandidateParsedCV`, `useSelectGithubRepos`, and `useUploadProfileImage` hooks (already implemented in `src/hooks/`).
   - Connect `/candidate/jobs`, `/candidate/jobs/[jobId]`, `/candidate/applications`, `/candidate/assessments`, `/candidate/notifications`, and `/candidate/subscription` once corresponding backend endpoints are ready.
2. **Recruiter Core Hiring Loop:**
   - `/recruiter/company`: Company profile CRUD, verification document submission, and sub-recruiter management (`useGetMySubRecruiters`, `useCreateSubRecruiter`, `useRemoveSubRecruiter` are already built in `user.hooks.ts`).
   - `/recruiter/jobs`, `/recruiter/jobs/new`, `/recruiter/jobs/new/preview`, `/recruiter/jobs/[jobId]/edit`: Job CRUD, JD skill taxonomy extraction, deterministic weight persistence (`sum === 100%`), assessment configuration, and publish gates.
   - `/recruiter/dashboard`: Live recruiter KPIs, active requisitions, and applicant velocity chart.
3. **Recruiter Evaluation & Pipeline Loop:**
   - `/recruiter/applicants` & `/recruiter/jobs/[jobId]/applicants`: Ranked applicant list, deterministic breakdowns, CSV export, and stage advancement.
   - `/recruiter/jobs/[jobId]/candidates/[candidateId]` & `/compare`: Evidence dossier, AST commit proofline, RAG evidence inquiry, and dual-audit comparison.
   - `/recruiter/assessments/[assessmentId]/review`: Timed sandbox score, 5 front-camera snapshot trail, and human integrity verdict submission.
   - `/recruiter/jobs/[jobId]/pipeline` & `/offer`: Pipeline stage transitions, panelist scorecards, and BDT formal offer draft/dispatch.
   - `/recruiter/billing` & `/recruiter/settings`: BDT plan checkout, invoice ledger, and recruiter profile/avatar mutations (`useUpdateProfile`, `useUploadProfileImage` already exist in `user.hooks.ts`).
4. **Admin Governance & Operations:**
   - `/admin`, `/admin/company-verification`, `/admin/jobs-moderation`, `/admin/integrity-cases`, `/admin/worker-telemetry`, `/admin/bdt-subscriptions`, and `/admin/settings`: Connect live operational metrics, dual-check company approvals, moderation actions, 5-snapshot integrity verdicts, BullMQ/Redis telemetry stream, signed payment webhook reconciliation, and platform policy persistence.
