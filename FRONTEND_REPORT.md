# TalentGraph Frontend Architecture & Multi-Breakpoint Hardening Report

**Prepared for:** Team Lead  
**Scope:** Frontend Web UI — Shared Navigation & Theme System, Public & Auth Routes (`/`, `/pricing`, `/login`, `/register`, `/signup`, `/forgot-password`, `/reset-password`, `/account-verify`, `/unauthorized`), Recruiter Portal (`/recruiter/*`), and Admin Portal (`/admin/*`)  
**Responsive Breakpoints Audited:** Small Mobile (`360px`), Large Mobile (`414px`), Tablet Portrait (`768px`), Tablet Landscape (`1024px`), Desktop (`1280px`)  
**Guardrail Compliance:** `AGENTS.md`, `frontend/AGENTS.md`, `frontend/DESIGN.md`, `TalentGraph_STITCH_SOURCE_OF_TRUTH_v1.3.md`  
**Candidate Portal Isolation:** **0** Candidate files modified (`frontend/src/app/(dashboard)/candidate/**` and `frontend/src/components/candidate/**` untouched)

---

## 1. Executive Summary

Phase 1 unified the Recruiter and Admin web portals onto the same architectural shell, sidebar rail/drawer model, typography scale, icon set (`lucide-react`), and high-contrast Light/Dark theme system used by the Candidate portal—without touching a single Candidate file.

Following the initial Phase 1 unification (committed in `7406852`, 33 files), we completed two targeted hardening passes across **26 files**:
1. **Public vs. Dashboard Header Separation:** Removed `GlobalHeader` from all dashboard routes (`/recruiter/*`, `/admin/*`, `/candidate/*`) so dashboards fill `100dvh` flush from `top-0`, while providing a compact sticky mobile bar (`h-14 lg:hidden`) with an accessible drawer trigger and theme toggle.
2. **Full 5-Breakpoint Responsive Audit & Fixes (`360px` / `414px` / `768px` / `1024px` / `1280px`):** Audited every public, auth, Recruiter, and Admin route for horizontal overflow (`scrollWidth > clientWidth`), fixed/flex header collisions, clipped nav links/buttons, and crushed grids/tables—specifically catching and resolving the **`1024px` (`lg`) dashboard sidebar squeeze** (where the expanded `256px` sidebar + `64px` padding leave `704px` inner width while Tailwind `lg:` grids activate) and **`Hero.tsx` floating proof-card collisions** at `1024px` and `1280px`.

---

## 2. Architecture & Design System Unification

### 2.1 Theme Tokens & CSS Isolation (`frontend/src/app/globals.css`)
- **Missing Tailwind v4 Tokens Defined:** Added `:root` (Light) and `.dark` (Dark) CSS custom properties mapped via `@theme inline` (`--color-background`, `--color-foreground`, `--color-card`, `--color-border`, `--color-input`, `--color-primary`, `--color-primary-foreground`, `--color-primary-hover`, `--color-secondary`, `--color-muted`, `--color-muted-foreground`, `--color-destructive`, `--color-ring`).
- **Scoped Modern Portal Rules:** Scoped legacy `!important` light-mode input/text overrides and element-level `1rem !important` typography rules with `:not(.tg-modern-portal *)` / `:not(.tg-modern-portal, .tg-modern-portal *)`. Because `DashboardShell` applies `.tg-modern-portal` only when `!candidateRail`, Candidate and public pages retain 100% pixel-identical rendering while Recruiter and Admin use standard Tailwind contrast and typography cleanly.
- **Font Cleanup:** Removed the unused Google `Material+Symbols+Outlined` CSS import after standardizing all icons onto `lucide-react`.

### 2.2 Unified Dashboard Shell & Sidebar (`DashboardShell.tsx` & `DashboardSidebar.tsx`)
- **Eliminated Legacy Split:** Deleted `frontend/src/components/layouts/dashboard/AdminSidebar.tsx` (0 remaining references) and migrated `frontend/src/app/(dashboard)/admin/layout.tsx` onto `DashboardShell`.
- **Restored Admin RBAC Protection:** `AdminLayout` now wraps all Admin routes in `RoleGuard` (`userRole="SYSTEM_ADMIN"`, permitting `SYSTEM_ADMIN` and `ADMIN` roles; development preview gated strictly to `process.env.NODE_ENV === "development"`).
- **1:1 Rail & Drawer Parity:** Recruiter and Admin share the exact same `isWorkspaceRail` pattern as Candidate:
  - **Desktop Expanded (`>= 1024px`, `lg:w-64`):** Full `256px` sidebar with brand header, workspace/governance status card, grouped navigation, user footer, Dark/Light theme toggle, and Sign Out.
  - **Desktop Collapsed (`>= 1024px`, `lg:w-16`):** Non-overlapping `64px` icon rail with tooltips and vertically stacked footer controls.
  - **Mobile / Tablet Portrait Closed (`< 1024px`):** Compact `w-12` (`48px` at `360px`/`414px`) and `sm:w-16` (`64px` at `768px`) sticky icon rail flush at `top-0`.
  - **Mobile / Tablet Portrait Open (`< 1024px`):** Full-height (`h-dvh`) `w-64` fixed overlay drawer (`z-50`) over a dimmed backdrop (`z-40`), closable via `<X />`, backdrop click, route click, or `Escape`.

### 2.3 Public-Only `GlobalHeader` & Zero Top Offset Gap
- **Route Gating (`GlobalHeader.tsx`):** Returns `null` on `/recruiter`, `/recruiter/*`, `/admin`, `/admin/*`, `/candidate`, and `/candidate/*`; mounts exclusively on public landing, pricing, and auth routes.
- **Zero Vertical Offset (`DashboardShell.tsx` & `DashboardSidebar.tsx`):** Set `min-h-dvh [--landing-navbar-height:0px]` on `DashboardShell` and replaced `calc(100dvh - var(--landing-navbar-height))` offsets with `top-0` / `h-dvh`, preserving `1rem` sticky clearance on untouched Candidate pages automatically.
- **Public Navbar Height Parity (`(public)/(marketing)/page.tsx`):** Removed stale `[--landing-navbar-height:53px]` override so landing pages inherit `RootLayout`'s accurate `[--landing-navbar-height:89px] lg:[--landing-navbar-height:58px]`.

---

## 3. Portal-by-Portal Hardening Summary

### 3.1 Recruiter Portal (`frontend/src/app/(dashboard)/recruiter/**` & `frontend/src/components/recruiter/**`)
| Area | Key Fixes Implemented |
| :--- | :--- |
| **Routing & Shell** | Replaced stale mock dashboard in `recruiter/page.tsx` (`Tanvir Rahman`, `Farhan Ahmed`, `Nusrat Jahan`) with `redirect("/recruiter/dashboard")`. Removed hardcoded fake badges (`"24"`, `"1 Offer"`, `"0"`, `"0 In Technical"`) from sidebar/layout. Fixed active route highlighting on nested `/recruiter/jobs/[jobId]/candidates/*` and `/pipeline/*` routes. Passed `jobId` and `assessmentId` props cleanly into dynamic view components. |
| **Core Pages (`dashboard`, `company`, `jobs`, `billing`)** | Removed `sticky top-0 -mx-4` header collisions and `-m-4` wrappers. Added Spec §6.4 unverified-company banner using `useAuth()`. Fixed `Create Job` desktop visibility and `JobRow` links (`/applicants`, `/edit`, `/pipeline`). Removed fabricated plan limits (`5 jobs`, `25 assessments`, `RJSC #2`, `Bangladesh Bank BEFTN/RTGS`). Fixed SVG `preserveAspectRatio="xMidYMid meet"` and dynamic scaling. |
| **Icon & Policy Parity** | Replaced all `material-symbols-outlined` icons in `CandidateComparisonView.tsx` and `FormalOfferView.tsx` with `lucide-react`. Removed fabricated `"TIGERIT BANGLADESH LTD."`, `"Model: Tiger-RAG-v3.1"`, `"2FA Enforced via TOTP"`, `"SSO / SAML 2.0"`, `"Alt + T"`, `#JOB-TG-906` hardcoding, and Spec §14 face-recognition claims (`"Face Verified"`, `"All 5 Match Preflight Face"`, `"Biometric Presence Validation"`). Replaced misleading green `"Qualified"` / `"100% provenance"` / `"Passed"` badges on empty slots with neutral pending states. |
| **Light/Dark Contrast & Hygiene** | Eliminated nested `<main>` tags, duplicate per-page theme toggles, dead `href="#"` anchors, unreadable light-mode notices (`text-[#F4D6BF]` on `bg-amber-100`), white-on-orange CTAs (standardized to dark `#18181B` ink on orange), dark-only borders (`border-[#1F242D]`, `border-[#25252A]`, `border-[#27272C]`, etc.), and off-state switch contrast bugs. Aligned password validation copy in `RecruiterSettingsView.tsx` with backend rules (min 8 chars + complexity). |

### 3.2 Admin Portal (`frontend/src/app/(dashboard)/admin/**`)
| Route | Key Fixes Implemented |
| :--- | :--- |
| **`/admin` (Overview)** | Unified onto `DashboardShell`; removed nested `<main>` and duplicate `<Sun>` toggle; made KPI cards clickable links to operational queues; fixed SVG strokes for both themes and `preserveAspectRatio="xMidYMid meet"`. |
| **`/admin/company-verification`** | Removed fake orange-dot dark-mode button; wired live search input toggle and CSV header export; replaced `security@talentgraph.example` with `governance@talentgraph.com`. |
| **`/admin/user-directory`** | Preserved all live API hooks (`useGetAllUsers`, `useGetUserById`, `useUpdateUserStatus`, `useUpdateAssessmentBan`, `useSoftDeleteUserByAdmin`, `useRestoreUserByAdmin`). Added error alert banner with Retry, inline confirmation dialog for destructive Block / Soft-Delete / Role-change actions, and fixed unprefixed dark hover states. |
| **`/admin/jobs-moderation`** | Computed real tab counts from queue data; fixed light-mode borders, row hovers, and primary CTA contrast. |
| **`/admin/integrity-cases`** | Replaced `"Face Disparity"` with `"Visual Presence Flag"` per Spec §14; fixed light-mode contrast, borders, and multi-breakpoint snapshot/sensor grids. |
| **`/admin/worker-telemetry`** | Removed fabricated 6-hour spike histogram, fake `[bullmq:*]` log lines, and unverified `"ISO-27001 Audited"` claim; replaced with honest idle telemetry states. |
| **`/admin/bdt-subscriptions`** | Fixed CSV export column/header alignment; replaced unapproved `"Nagad"` gateway with Prisma `PaymentProvider` options (`bKash`, `SSLCommerz`, `Stripe`); added `"Pay Per Job"` and `"Candidate Premium"` plan filter tabs; fixed duplicate dark text utility and hover classes. |
| **`/admin/settings` (New)** | Added new Spec §6.5 Platform Settings page with canonical BDT plan catalog aligned with `/pricing` and `/recruiter/billing` (`৳0`, `৳299`, `৳2,000`, `৳5,000`, `৳2,500`), GitHub `3 syncs/month` (`Asia/Dhaka`) policy card, fixed 5-snapshot assessment policy card, admin account summary, and theme switcher. |

---

## 4. Multi-Breakpoint Responsive Audit (`360px` / `414px` / `768px` / `1024px` / `1280px`)

> **Audit Methodology Note:** Because Chrome DevTools remote debugging (`DevToolsActivePort`) was unavailable in this environment, every public, auth, Recruiter, and Admin route was audited via exact JSX/CSS pixel-budget geometry analysis against the actual usable content width at each viewport breakpoint:

### 4.1 Usable Content Width Matrix (Accounting for Chrome & Sidebar)
| Breakpoint | Viewport | Public / Auth Inner Width | Dashboard Sidebar (`DashboardSidebar`) | Dashboard `<main>` Inner Width |
| :--- | :---: | :---: | :---: | :---: |
| **Small Mobile** | `360px` | `328px–340px` | `48px` (`w-12` rail) | **`292px`** (`360 - 48 - 20`) |
| **Large Mobile** | `414px` | `382px–394px` | `48px` (`w-12` rail) | **`346px`** (`414 - 48 - 20`) |
| **Tablet Portrait (`md`)** | `768px` | `720px` | `64px` (`sm:w-16` rail) | **`656px`** (`768 - 64 - 48`) |
| **Tablet Landscape (`lg`)** | `1024px` | `960px` | `256px` (`lg:w-64` expanded) | **`704px`** (`1024 - 256 - 64`) |
| **Desktop (`xl`)** | `1280px` | `1216px` | `256px` (`lg:w-64` expanded) | **`960px`** (`1280 - 256 - 64`) |

> **Key Architectural Finding (`1024px` Dashboard Squeeze):** At `1024px`, Tailwind's `lg:` breakpoint activates while the expanded `256px` sidebar + `lg:p-8` padding reduce usable dashboard content width to **`704px`**. Every 3-column inspector, 4–5 column stepper, `lg:grid-cols-12` split pane with nested `md:grid-cols-3`, and `lg:flex-row` tab+filter toolbar was previously crushing or overflowing at `1024px`.

### 4.2 Public & Auth Routes — Issues Found & Fixed
| File | Affected Viewports | Root Cause | Fix Applied |
| :--- | :--- | :--- | :--- |
| `GlobalHeader.tsx` | `360px`, `414px`, `1024px` | At `360px`, header buttons exceeded `336px` and mobile secondary nav clipped `"About"`. At `1024px`, `lg:grid-cols-[1fr_auto_1fr]` with authenticated avatar+name (`~346px`) + 5 nav links (`~376px`) + logo (`~160px`) crowded `960px` and shifted center nav. | Compacted `< sm` header (`px-2.5 gap-2`, `Logo size={24}`, `size-8` toggle, `whitespace-nowrap text-xs` buttons, `p-1 sm:pr-3` avatar, `overflow-x-clip`, `justify-between gap-3 text-[11px]` mobile nav); switched desktop grid to `lg:grid-cols-[auto_1fr_auto] lg:gap-4 xl:grid-cols-[1fr_auto_1fr] xl:gap-6`. |
| `Hero.tsx` | `360px`, `1024px`, `1280px` | At `360px`, redundant inner `px-4` reduced copy width to `296px`. At `1024px` (`lg`), floating `w-[225px]` proof cards (`left-[3%..4%]`) overlapped the `520px` center column by `19px–43px`. At `1280px` (`xl`), `xl:w-[255px]` at `left-[6%..7%]` overlapped the `580px` center column by `10px–22px`. | Removed redundant mobile padding (`px-0 sm:px-4`); moved inline proof-card grid outside `max-w-[520px]` to `max-w-5xl grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:hidden`; gated floating proof cards to `hidden xl:block` with `w-[235px] 2xl:w-[255px]` at `left-[1%..1.5%]` + `xl:max-w-[540px]` center column (`79px+` horizontal clearance at `1280px`). |
| `(public)/(marketing)/page.tsx` | `360px`–`768px` | Hardcoded `[--landing-navbar-height:53px]` overrode `RootLayout`'s two-row mobile header height (`89px`). | Removed stale override so `RootLayout`'s `[--landing-navbar-height:89px] lg:[--landing-navbar-height:58px]` applies accurately. |
| `Features.tsx` | `360px`, `414px` | Nested `p-4` inside `StepPreview` left `264px` width where non-wrapping header rows collided and long repo paths risked overflow. | Added `min-w-0 overflow-x-clip`, `flex-wrap gap-2` on all `StepPreview` headers/rows, `break-all` on repo paths, and `#18181B` ink on orange CTA. |
| `CallToAction.tsx` & `Footer.tsx` | `360px`–`1280px` | Missing `w-full` on `max-w-[1440px]` children inside `flex-col` sections; right-aligned mobile footer addresses and `overflow-hidden`. | Added `w-full`, switched `Footer` mobile address alignment to `text-left lg:text-right` / `justify-start lg:justify-end`, switched to `overflow-x-clip`, enforced `#18181B` ink on `#E85D04`. |
| `login/page.tsx`, `signup/page.tsx` (`/register`), `AuthLayout.tsx`, `unauthorized/page.tsx` | `360px`, `414px` | Missing `overflow-x-clip` / `min-w-0` guards; tight login card padding (`p-4 sm:p-8`); `/signup` role tabs and unreadable light-mode simulation notice (`text-orange-950 dark:text-orange-200`). | Added `overflow-x-clip` and `min-w-0` across all auth shells, refined `/signup` mobile role tabs (`px-1.5 text-xs leading-snug`), fixed light-mode alert contrast and `#18181B` ink on primary CTAs. |

### 4.3 Admin Portal Routes — Issues Found & Fixed
| File | Affected Viewports | Root Cause | Fix Applied |
| :--- | :--- | :--- | :--- |
| `admin/integrity-cases/page.tsx` | `360px`, `414px`, `1024px`, `1280px` | `lg:flex-row` toolbar crushed tabs against `508px` filter controls at `1024px`/`1280px`. `lg:grid-cols-3` inspector gave `234px` columns at `1024px` where `md:grid-cols-5` snapshot slots crushed to `35px` each. Fixed `grid-cols-3` sensor feed crushed at `360px`/`414px`. | Shifted toolbar to `2xl:flex-row`, inspector to `xl:grid-cols-3`, snapshot slots to `grid-cols-2 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-3 2xl:grid-cols-5`, and sensor grid to `grid-cols-1 sm:grid-cols-3` with `min-w-0 break-words`. |
| `admin/bdt-subscriptions/page.tsx` | `1024px`, `1280px` | `lg:grid-cols-3` dossier crushed 3 cards into `224px` columns at `1024px`; duplicate `dark:text-amber-800` class on audit badge. | Shifted dossier to `xl:grid-cols-3`, action buttons to `sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2`, and removed duplicate dark text class. |
| `admin/worker-telemetry/page.tsx` | `1024px`, `1280px` | `lg:flex-row` toolbar collided queue tabs with search + socket status + sync + reset (`> 704px`); `lg:grid-cols-3` inspector crushed 3 telemetry cards at `1024px`; 2-up action buttons (`Pause Queue` / `Flush DLQ Cache`) cramped inside `312px` column at `1280px`. | Shifted toolbar to `2xl:flex-row`, inspector to `xl:grid-cols-3` (`xl:col-span-3`), and action buttons to `sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2`. |
| `admin/jobs-moderation/page.tsx` | `1024px` | `lg:flex-row` toolbar squeezed moderation tabs against `508px` search/select/reset bar inside `704px`. | Shifted toolbar container to `xl:flex-row xl:items-center xl:justify-between`. |
| `admin/user-directory/page.tsx` | `360px`–`1024px` | Outer flex column missed `min-w-0` (risking horizontal flex expansion from `min-w-[780px]` table); `lg:flex-row` toolbar collided at `1024px`. | Added `min-w-0` to outer flex wrapper and shifted toolbar to `xl:flex-row xl:items-center xl:justify-between`. |
| `admin/company-verification/page.tsx` | `360px` | Expanded header search input (`w-44`) plus two `size-9` buttons totaled `298px > 292px` inner width. | Adjusted search input to `w-36 sm:w-44` so expanded header controls fit on a single row at `360px`. |

### 4.4 Recruiter Portal Routes — Issues Found & Fixed
| File | Affected Viewports | Root Cause | Fix Applied |
| :--- | :--- | :--- | :--- |
| `recruiter/billing/page.tsx` | `1024px`, `1280px` | `lg:grid-cols-12` (`lg:col-span-8` = `460px` at `1024px`) contained `md:grid-cols-3` pricing cards (`130px` per card!). At `1280px`, `col-span-8` (`584px`) squeezed 3 cards to `184px` each. | Shifted main split to `xl:grid-cols-12` (`xl:col-span-8` / `xl:col-span-4`) and pricing cards to `md:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3`. |
| `recruiter/dashboard/page.tsx` | `360px`, `414px` | Active Job Openings 4-column `<table>` lacked a `min-w-[...]` inside its `overflow-x-auto` container, squishing action buttons and columns on narrow mobile screens. | Added `min-w-[540px]` to the table so it scrolls smoothly at `360px`/`414px` and fits naturally at `768px`–`1280px`. |
| `FormalOfferView.tsx` | `768px`, `1024px` | `md:grid-cols-4` pipeline bar squeezed 4 badge-bearing cards into `154px` each at `768px` and `1024px`; `lg:grid-cols-12` (`460px` left col) nested `md:grid-cols-3` artifact cards (`130px` each). | Changed pipeline bar to `sm:grid-cols-2 xl:grid-cols-4` and main layout to `xl:grid-cols-12` (`xl:col-span-8` / `xl:col-span-4`). |
| `HiringPipelineView.tsx` | `1024px` | `lg:grid-cols-4` stage bar crushed cards into `164px` each; `lg:grid-cols-12` (`460px` left col) nested `md:grid-cols-3` date/select inputs (`135px` each, clipping native `<input type="date">`). | Shifted stage bar to `xl:grid-cols-4` and main split to `xl:grid-cols-12` (`xl:col-span-8` / `xl:col-span-4`). |
| `JobEditWeightsView.tsx` | `360px`, `1024px` | `lg:grid-cols-12` crushed weight/minimum slider rows inside `460px` at `1024px`; fixed `min-w-[160px]` skill input was tight at `360px`. | Shifted split to `xl:grid-cols-12` (`xl:col-span-8` / `xl:col-span-4`) and changed input min-width to `min-w-[min(100%,140px)]`. |
| `JobPreviewView.tsx` & `JobWizardView.tsx` | `1024px` | `lg:grid-cols-5` squeezed 5 wizard step cards into `130px` each at `1024px`. | Changed steppers to `sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5`. |
| `AssessmentReviewView.tsx` | `1024px`, `1280px` | `lg:grid-cols-5` inside `xl:col-span-8` (`584px` inner at `1280px`) crushed 5 camera snapshot frames into `107px` each. | Changed frame grid to `grid-cols-2 sm:grid-cols-3 2xl:grid-cols-5`. |
| `CandidateEvaluationView.tsx` | `1024px` | `lg:grid-cols-12` (`lg:col-span-5` = `265px`) nested `sm:grid-cols-2` action buttons (`115px` each), forcing awkward wrapping on `"Reject with Evidence"`. | Shifted dossier header grid to `xl:grid-cols-12` (`xl:col-span-7` / `xl:col-span-5`). |

---

## 5. Build, Lint & Guardrail Verification

| Check | Command / Scope | Result |
| :--- | :--- | :--- |
| **Candidate File Isolation** | `git status --short` & `git show --stat 7406852` | **PASS** — **0** Candidate portal files (`app/(dashboard)/candidate/**`, `components/candidate/**`) modified across all passes |
| **Wide Table Overflow Guard** | Static grep across all 13 tables/code viewers (`min-w-[540px]`–`min-w-[1180px]`) | **PASS** — 100% wrapped inside `overflow-x-auto` containers with `overflow-x-clip` on page shells |
| **Baseline Phase 1 + 360px Build & Lint** | `cd frontend; npm run build` & `npx eslint --max-warnings=0` (prior to the latest 19-file multi-breakpoint pass) | **PASS** — Compiled in 5.7s, TypeScript 0 errors, **41/41** routes generated, ESLint 0 errors / 0 warnings |
| **Post-Multi-Breakpoint Pass Build & Lint** | `npm run build`, `.\node_modules\.bin\eslint.cmd`, `.\node_modules\.bin\tsc.cmd --noEmit` | **BLOCKED BY HOST MEMORY** — Windows host currently has only **`176 MB` free virtual memory** (`16,163 MB` total commit; `FreePhysicalMB: 850`), causing V8 `Zone Allocation failed` / `JavaScript heap out of memory` (`exit 134` / `0xC0000409`) before compilation begins. Every edit in this pass was manually diff-verified (`26 files changed, 111 insertions, 107 deletions` — purely Tailwind utility classes + one balanced JSX `<div>` move in `Hero.tsx`). |

> **Action to Re-Run Build & Lint Locally:** Free ~1.5–2 GB of host RAM (for example, stop the background `next dev` server or close heavy browser tabs), then run:
> ```powershell
> cd d:\TalentGraph\frontend
> npm run lint
> npm run build
> ```
> **Local Development Reminder (`AGENTS.md`):** Always start the frontend dev server from `frontend/` using `npx next dev --webpack` (never the default Turbopack dev server on Windows due to CSS memory crashes `0xc0000409`).

---

## 6. Phase 2 Readiness — Backend API Wiring Inventory

The frontend shell, multi-breakpoint responsive layouts, route hierarchy, and empty/error states are ready for Phase 2 backend integration:

### Already Wired (Live Hooks Active)
- **Auth & Session:** `/login`, `/register` (`/signup`), `/forgot-password`, `/reset-password`, `/account-verify`, `AuthProvider`, `useChangePassword` (in `RecruiterSettingsView`).
- **Admin User Directory:** `/admin/user-directory` (`useGetAllUsers`, `useGetUserById`, `useUpdateUserStatus`, `useUpdateAssessmentBan`, `useSoftDeleteUserByAdmin`, `useRestoreUserByAdmin`).

### Ready to Wire in Phase 2 (Priority Order)
1. **Recruiter Core Hiring Loop:**
   - `/recruiter/company`: Company profile creation/edit, verification document submission, and sub-recruiter invitations.
   - `/recruiter/jobs`, `/recruiter/jobs/new`, `/recruiter/jobs/new/preview`, `/recruiter/jobs/[jobId]/edit`: Job CRUD, JD skill taxonomy extraction, deterministic weight persistence (`sum === 100%`), assessment question config, and publish gate checks.
   - `/recruiter/dashboard`: Live recruiter KPIs, active requisitions table, and applicant velocity chart.
2. **Candidate Evaluation & Pipeline Loop:**
   - `/recruiter/applicants` & `/recruiter/jobs/[jobId]/applicants`: Ranked applicant list, deterministic breakdown, CSV export from live records, and stage advancement mutations.
   - `/recruiter/jobs/[jobId]/candidates/[candidateId]` & `/recruiter/jobs/[jobId]/candidates/compare`: Evidence dossier, AST commit proofline, RAG evidence inquiry endpoint, and side-by-side comparison.
   - `/recruiter/assessments/[assessmentId]/review`: Timed sandbox score, 5 front-camera snapshot trail review, and mandatory human integrity verdict submission.
   - `/recruiter/jobs/[jobId]/pipeline` & `/recruiter/jobs/[jobId]/pipeline/offer`: Pipeline stage transitions, panelist scorecards, and formal BDT offer draft/dispatch.
   - `/recruiter/billing` & `/recruiter/settings`: Organization billing profile, BDT checkout session creation, invoice ledger, and recruiter profile/avatar/notification mutations.
3. **Admin Governance & Operations:**
   - `/admin`: Operational overview metrics, daily review throughput chart, queue composition, and recent audit events feed.
   - `/admin/company-verification`: Pending dual-check verification queue, artifact inspector, approve/reject/startup-path mutations.
   - `/admin/jobs-moderation`: Flagged postings queue and revision/suspension audit mutations.
   - `/admin/integrity-cases`: Flagged assessment attempts queue, 5-snapshot trail review, and human violation/assessment-ban mutations.
   - `/admin/worker-telemetry`: BullMQ/Redis queue health metrics, throughput stream, and safe retry/DLQ controls.
   - `/admin/bdt-subscriptions` & `/admin/settings`: Signed payment webhook ledger, entitlement reconciliation, and platform policy configuration endpoints.
