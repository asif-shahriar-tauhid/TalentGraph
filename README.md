# TalentGraph

**Evidence-First Technical Hiring, AI-Verified SkillGraphs & Mobile-Proctored Assessments.**

**Live Web App:** [https://talentgraph-frontend-ten.vercel.app](https://talentgraph-frontend-ten.vercel.app)

TalentGraph is a full-stack technical hiring platform that replaces self-declared resume claims with verifiable engineering evidence. Candidates connect GitHub repositories and upload CVs to build an **evidence-grounded SkillGraph** scored by a multi-LLM extraction pipeline (`RUBRIC_VERSION = v2`, `DIGEST_PIPELINE_VERSION = v2.7`). Recruiters configure weighted skill thresholds, inspect explainable match breakdowns and pool-relative rankings, run cached AI pairwise candidate comparisons, and administer **mobile-proctored technical assessments** with randomized camera and ambient audio telemetry.

---

## Table of Contents

- [1. Platform Capabilities](#1-platform-capabilities)
- [2. Architecture & Tech Stack](#2-architecture--tech-stack)
- [3. Core Engineering Pipelines](#3-core-engineering-pipelines)
  - [3.1 Evidence-First SkillGraph, LLM Cascade & Deterministic Matching](#31-evidence-first-skillgraph-llm-cascade--deterministic-matching)
  - [3.2 Security, Session Rotation & GitHub OAuth](#32-security-session-rotation--github-oauth)
- [4. Backend (`Backend/`)](#4-backend-backend)
- [5. Web Frontend (`frontend/`)](#5-web-frontend-frontend)
- [6. Mobile Application (`MobileApp/`)](#6-mobile-application-mobileapp)
- [7. Local Development & Quick Start](#7-local-development--quick-start)
- [8. Testing, Quality Assurance & CI/CD](#8-testing-quality-assurance--cicd)
- [9. Deployment Guide](#9-deployment-guide)
- [10. Current Status & Roadmap](#10-current-status--roadmap)
- [11. Team / Contributors](#11-team--contributors)

---

## 1. Platform Capabilities

| Role | Core Capabilities |
| :--- | :--- |
| **Candidate** | Email/OTP registration or GitHub OAuth; CV upload & AI parsing; select up to `6` public GitHub repos (`3` syncs/month, `Asia/Dhaka` monthly reset); inspect per-skill dossiers & GitHub evidence; discover jobs, check skill gaps, apply with CV snapshot, view deterministic match & pool-relative percentiles; complete mobile-proctored assessments; manage notifications & subscription tier view. |
| **Recruiter & Sub-Recruiter** | Create & verify company profile (supporting docs + affiliation proof); manage `SUB_RECRUITER` team seats; AI job-description parsing (`/jobs/parse-jd`); publish jobs with weighted skill requirements (`weight`, `minThreshold`, `isPreferred`); inspect explainable applicant rankings, pool-relative scores & cached AI pairwise comparisons; build timed MCQ/Short-Answer assessment templates; review proctored photo/audio snapshots, raise/resolve `IntegrityFlag`s, publish scores, and manage hiring pipeline stages. |
| **System Admin** | Review & verify/reject/request info for companies; audit flagged assessment integrity cases & override `isAssessmentBanned`; govern user accounts (block/unblock, soft-delete/restore); monitor `BackgroundJob` queue telemetry, retry failed sync/parse jobs, and inspect system health. |

---

## 2. Architecture & Tech Stack

### Monorepo Layout

```text
TalentGraph/
├── Backend/                  # Express 5 + TypeScript + Prisma 7 API & GitHub sync worker
│   ├── prisma/schema/        # Split Prisma schema (schema, enums, user, talentgraph) & migrations
│   ├── scripts/              # Test runners (unit, integration, contract, load) & audit scripts
│   ├── src/app/              # Modular domain modules, config, lib, middleware, templates, utils
│   └── src/test/             # Unit, integration, contract tests & deterministic test fakes
├── frontend/                 # Next.js 16 App Router web application (Candidate, Recruiter, Admin)
│   └── src/                  # App routes, API clients (ofetch), TanStack Query, components, proxy.ts
├── MobileApp/                # Flutter (Dart ^3.7) candidate & mobile proctoring app
│   ├── lib/                  # GoRouter, Riverpod 3, Dio repos, proctoring engine, theme
│   ├── test/                 # Unit, widget & headless smoke integration tests
│   └── integration_test/     # Device/emulator integration test runner
├── docs/                     # Engineering chronicle & testing reference docs (boundaries, contracts, load)
├── .github/workflows/        # Path-filtered CI/CD pipeline (ci-cd.yml)
├── render.yaml               # Render Blueprint for containerized Backend deployment
└── AGENTS.md                 # Frontend architecture, theme, responsiveness & dev guardrails
```

### Tech Stack Summary

| Layer | Technologies |
| :--- | :--- |
| **Backend API & Worker** | Node.js `24.x`, TypeScript `7.x` (executed via `tsx`), Express `5.2.1`, Prisma `7.10.1` (`@prisma/adapter-pg`), PostgreSQL `17` + `pgvector` (`vector(768)`), Redis `7` (`redis` `6.4`), Zod `4.4`, JWT + `bcryptjs`, Multer + Cloudinary, Nodemailer + EJS, Multi-LLM Adapter (Gemini, Groq, OpenRouter) |
| **Web Frontend** | Next.js `16.5.2` (App Router, `--webpack` dev server), React `19.3.1`, TypeScript `5`, Tailwind CSS `v4`, Base UI (`@base-ui/react`), TanStack Query `v5`, TanStack Form, `ofetch`, Zod `4.6`, `lucide-react`, `goey-toast`, `qrcode.react` |
| **Mobile App** | Flutter (Dart SDK `^3.7.0`), Riverpod `3.3.2`, GoRouter `17.0.0`, Dio `5.11.1`, `flutter_web_auth_2`, `flutter_secure_storage`, `shared_preferences`, `camera`, `record`, `permission_handler` (`^12.0.3`), `file_picker`, `path_provider` |
| **Infrastructure & CI/CD** | Docker (`node:24-alpine` multi-stage), Render Blueprint (`render.yaml`), Vercel, GitHub Actions (`.github/workflows/ci-cd.yml`), GHCR (`ghcr.io/<owner>/talentgraph-backend`), `docker-compose.test.yml` |

### System Architecture

```mermaid
flowchart TB
    Web["Next.js 16 Web App (Vercel)"]
    Mobile["Flutter Candidate App (Android)"]
    Proxy["Next.js Rewrite Proxy (/api/v1/*)"]
    API["Express 5 API Server (Node 24 + tsx)"]
    Worker["In-Process GitHub Sync Worker"]
    PG[("PostgreSQL 17 + pgvector")]
    Redis[("Redis 7 (Sessions & Rate Limits)")]
    GitHub["GitHub REST & GraphQL APIs"]
    LLM["LLM Cascade: Gemini -> Groq -> OpenRouter"]
    Cloud["Cloudinary (CVs, Logos, Proctoring Media)"]
    SMTP["SMTP Server (OTP & Password Reset)"]

    Web --> Proxy
    Proxy --> API
    Mobile --> API
    API --> PG
    API --> Redis
    API --> Cloud
    API --> SMTP
    API --> GitHub
    API --> LLM
    Worker --> PG
    Worker --> GitHub
    Worker --> LLM
```

---

## 3. Core Engineering Pipelines

### 3.1 Evidence-First SkillGraph, LLM Cascade & Deterministic Matching

1. **Lease-Based GitHub Sync Worker** ([github.worker.ts](Backend/src/app/module/github/github.worker.ts))
   - Runs in-process alongside the Express server, polling `BackgroundJob` rows every `15s` with a `10-minute` lease (`leaseExpiresAt`), `60s` heartbeat renewals, attempt-token fencing, and up to `3` automatic retries.
   - Candidates select up to `6` public GitHub repositories (`MAX_SELECTED_REPOS = 6`) and trigger up to `3` syncs per calendar month (`MONTHLY_SYNC_LIMIT = 3`, reset in `Asia/Dhaka`).
   - **Commit Authorship Verification** (`GithubIdentityVerifier`): Prevents portfolio inflation by verifying commit ownership against the candidate's verified GitHub identity. Solo repositories sample up to `10` prioritized source files; team repositories sample up to `18` spread commits and extract candidate-authored hunks via batched GitHub GraphQL blame queries (batch size `5`).
   - **Incremental Digest Caching**: Persists per-repo `repoDigest` keyed by `lastSyncCommitSha` and `digestRubricVersion` (`v2.7`), then aggregates verified `CandidateSkill` dossiers and `Evidence` rows (`GITHUB_REPO`, `CV_PARSED`, `ASSESSMENT_RESULT`).

2. **Resilient Multi-LLM Adapter** ([llmAdapter.ts](Backend/src/app/lib/llmAdapter.ts))
   - **Provider Cascade**: Starts with Google Gemini (`gemini-4-hydrogen` -> `gemini-3.8-flash` -> `gemini-3.6-flash` -> `gemini-3-flash-preview` -> `gemini-3.5-flash-lite` -> `gemini-3.1-flash-lite`), then fails over to Groq (`openai/gpt-oss-120b`, automatically switching to a compact prompt when `userPrompt > 20,000` chars or on HTTP `413`), and finally OpenRouter (`meta-llama/llama-3.3-70b-instruct:free`).
   - **Hardening**: Strict Zod schema parsing, bounded JSON repair prompts, jittered retry backoffs, `2 MiB` response stream cap, and single overall chain deadlines (`120s` for extraction, `45s` for candidate comparison).

3. **Deterministic Match Scoring & Pairwise Comparison** ([application.helpers.ts](Backend/src/app/module/application/application.helpers.ts))
   - **Business Rule #1**: Any skill with `0` `Evidence` rows receives `effectiveScore = 0`, status `UNVERIFIED`, and `0` contribution to the match score.
   - **Weighted Credit**: Weights are normalized to sum to `100`. Required skills (`!isPreferred`) meeting `minThreshold` and all preferred skills receive full proportional credit `normalizedWeight * (effectiveScore / 100)`. Required skills below `minThreshold` receive `0.5x` penalized credit (`BELOW_THRESHOLD`).
   - **Pool-Relative & AI Comparison**: Computes pool-relative rankings (`POOL_RELATIVE_MIN_FLOOR = 60.0`) across applicants and caches AI pairwise `CandidateComparison` verdicts keyed by `(jobId, candidateAId, candidateBId, jobWeightsHash, syncVersionA, syncVersionB, rubricVersion)`.

```mermaid
flowchart LR
    Select["Select up to 6 Public Repos"] --> Enqueue["Enqueue BackgroundJob (Quota: 3/mo Dhaka)"]
    Enqueue --> Lease["GithubWorker Claims Lease (10m + 60s Heartbeat)"]
    Lease --> Verify["Verify Commit Authorship (Solo Files / GraphQL Blame)"]
    Verify --> Gemini["Primary LLM: Gemini Model Cascade"]
    Gemini -->|"Rate Limit / Error"| Groq["Fallback 1: Groq (Compact Prompt >20k chars)"]
    Groq -->|"Rate Limit / Error"| OpenRouter["Fallback 2: OpenRouter Free Tier"]
    Gemini -->|"Valid Zod JSON"| Persist["Persist RepoDigest, CandidateSkill & Evidence"]
    Groq -->|"Valid Zod JSON"| Persist
    OpenRouter -->|"Valid Zod JSON"| Persist
    Persist --> Match["Deterministic Match (0.5x Penalty Below Threshold; 0 if Unverified)"]
    Match --> Rank["Recruiter Pool-Relative Ranking & Cached Pairwise Comparison"]
```

### 3.2 Security, Session Rotation & GitHub OAuth

- **Fail-Closed Redis Sessions** ([session.ts](Backend/src/app/lib/session.ts)):
  - Issues short-lived access JWTs (`15m` default, `1d` in `render.yaml`) and single-use rotating refresh JWTs tracked by `jti` inside Redis set `refresh-sessions:<userId>`.
  - Rotating a refresh token moves its `jti` to `refresh-rotated:<jti>` for a `15s` grace window (`ROTATION_GRACE_SECONDS = 15`) to support concurrent browser tabs. Reusing an already-rotated token outside the grace window is treated as token theft and immediately revokes all sessions for that user.
  - Password changes, resets, bans, or deletions advance the `revoked-before:<userId>` epoch-ms watermark so existing access tokens fail immediately in `checkAuth`.
  - If Redis is unreachable, session checks **fail closed with HTTP 503** rather than allowing potentially revoked tokens.
- **GitHub Token Encryption at Rest** ([tokenCrypto.ts](Backend/src/app/lib/tokenCrypto.ts)): OAuth tokens are encrypted with **AES-256-GCM** (`enc:v1:<iv>:<authTag>:<ciphertext>`) using `TOKEN_ENCRYPTION_KEY` (validated as a 64-character hex key in production).
- **Web vs. Mobile OAuth Flows**: `GET /api/v1/auth/github/callback` inspects the `state` prefix (`tg_web_...` vs mobile state). Web logins consume a Redis-backed CSRF nonce cookie (`gh_oauth_state`) and set `HttpOnly` cookies; mobile logins redirect to `talentgraph://auth/callback?code=...&state=...` so the Flutter app verifies state locally and exchanges the code via `POST /api/v1/auth/github`.
- **Upload & Abuse Guardrails**: Dual identity (email) + IP Redis rate limiters on auth endpoints (`auth.route.ts`), magic-byte file signature checks (`fileSignature.ts`), `securityHeaders` middleware, and fail-fast production env validation (`config/index.ts`).

```mermaid
sequenceDiagram
    actor User as Candidate (Web or Mobile)
    participant Client as Next.js Web / Flutter App
    participant API as Express Auth API
    participant Redis as Redis Session Store
    participant GitHub as GitHub OAuth

    User->>Client: Click "Continue with GitHub"
    Client->>API: GET /api/v1/auth/github/url
    API->>Redis: Store oauth-state (Web CSRF nonce)
    API-->>Client: GitHub authorize URL
    Client->>GitHub: User authorizes app
    GitHub-->>API: GET /api/v1/auth/github/callback?code&state

    alt Mobile Flow
        API-->>Client: Redirect talentgraph://auth/callback?code&state
        Client->>API: POST /api/v1/auth/github (code)
        API->>Redis: Add refresh jti to refresh-sessions
        API-->>Client: JSON { accessToken, refreshToken, user }
    else Web Flow
        API->>Redis: Verify & consume oauth-state
        API->>Redis: Add refresh jti to refresh-sessions
        API-->>Client: Set HttpOnly cookies + Redirect to dashboard
    end

    Client->>API: POST /api/v1/auth/refresh-token
    API->>Redis: SREM old jti & SADD new jti (15s grace key)
    alt Replay Outside Grace Window
        API->>Redis: Revoke all sessions + set revoked-before
        API-->>Client: 401 Unauthorized
    else Valid Rotation
        API-->>Client: New accessToken + refreshToken
    end
```

---

## 4. Backend (`Backend/`)

- **Boot Sequence** ([server.ts](Backend/src/server.ts)): Connects Prisma (`@prisma/adapter-pg` + PostgreSQL 17), connects Redis, verifies Nodemailer SMTP transport (warning-only if unconfigured locally), runs idempotent startup seeding (`seedSuperAdmin` + `40` canonical `Skill` records in `seed.ts`), starts HTTP listener, launches `startGithubSyncWorker()`, and registers graceful `SIGTERM`/`SIGINT` shutdown (`10s` timeout).
- **Modular Structure** (`Backend/src/app/module/`): `admin`, `application`, `assessment`, `auth`, `candidateProfile`, `company`, `github`, `job`, `notification`, `skill`, and `user` — each isolating `*.route.ts`, `*.controller.ts`, `*.service.ts`, `*.validation.ts`, `*.interface.ts`, domain helpers/state machines, and `__tests__/`.

### Database Entity-Relationship Overview

```mermaid
erDiagram
    User ||--o| CandidateProfile : has
    User ||--o| RecruiterProfile : has
    User ||--o{ Notification : receives
    Company ||--o{ RecruiterProfile : employs
    Company ||--o{ Job : posts
    Company ||--o{ AssessmentTemplate : owns
    RecruiterProfile ||--o{ Job : creates
    CandidateProfile ||--o{ GitHubRepo : selects
    CandidateProfile ||--o{ CandidateSkill : possesses
    Skill ||--o{ CandidateSkill : defines
    CandidateSkill ||--o{ Evidence : backed_by
    Job ||--o{ JobSkillRequirement : requires
    Skill ||--o{ JobSkillRequirement : referenced_by
    Job ||--o{ Application : receives
    CandidateProfile ||--o{ Application : submits
    AssessmentTemplate ||--o{ Question : contains
    AssessmentTemplate ||--o{ Job : attached_to
    Application ||--o| AssessmentAttempt : triggers
    AssessmentAttempt ||--o{ AssessmentAnswer : records
    AssessmentAttempt ||--o{ AssessmentSnapshot : captures
    AssessmentAttempt ||--o{ AssessmentAudioSnapshot : records
    AssessmentAttempt ||--o{ IntegrityFlag : flags
    Job ||--o{ CandidateComparison : caches
```

<details>
<summary><strong>Complete Prisma Schema Reference (23 Models &amp; 18 Enums)</strong></summary>

Source: [schema.prisma](Backend/prisma/schema/schema.prisma), [enums.prisma](Backend/prisma/schema/enums.prisma), [user.prisma](Backend/prisma/schema/user.prisma), [talentgraph.prisma](Backend/prisma/schema/talentgraph.prisma)

#### Data Models

| Domain | Model | Key Fields & Notes |
| :--- | :--- | :--- |
| **Identity & Org** | `User` | `id`, `email` (unique), `password?`, `role`, `status`, `authProvider`, `emailVerified`, `needPasswordChange`, `githubId?`, `githubToken?` (AES-256-GCM encrypted), `isAssessmentBanned`, `isDeleted` |
| | `CandidateProfile` | `userId`, `headline`, `education` (JSON), `links` (JSON), `cvUrl`, `githubSyncCount`, `githubSyncResetAt`, `subscriptionTier` |
| | `Company` | `name`, `website`, `logoUrl`, `verificationStatus`, `verificationDocuments` (JSON), `recruiterAffiliationProof` (JSON), `rejectionReason?`, `subscriptionTier` |
| | `RecruiterProfile` | `userId`, `companyId`, `name` |
| **SkillGraph** | `Skill` | `name` (unique), `aliases` (`String[]`), `category` (`40` seeded canonical skills) |
| | `CandidateSkill` | `(candidateId, skillId)` unique, `overallScore`, `dossier` (JSON), `scoredByModel`, `isFallbackScored`, `rubricVersion`, `lastSyncedAt` |
| | `Evidence` | `candidateSkillId`, `type` (`CV_PARSED` / `GITHUB_REPO` / `ASSESSMENT_RESULT`), `sourceUrl`, `description`, `extractedScore`, `metadata`, `embedding` (`vector(768)`) |
| | `GitHubRepo` | `(candidateId, repoUrl)` unique, `isSelected`, `lastSyncCommitSha`, `repoDigest` (JSON), `digestRubricVersion`, `languages`, `dependencies`, `stargazers`, `lastCommitAt` |
| **Jobs & Matching** | `Job` | `companyId`, `recruiterId`, `title`, `description`, `status`, `assessmentId?`, `workArrangement`, `location`, `jobType`, `experienceLevel`, `responsibilities`, `closesAt` |
| | `JobSkillRequirement` | `(jobId, skillId)` unique, `weight`, `minThreshold`, `isPreferred` |
| | `Application` | `(jobId, candidateId)` unique, `status`, `cvSnapshotUrl`, `matchScore`, `perSkillBreakdown` (JSON), `matchExplanation` |
| | `CandidateComparison` | Unique cache key `(jobId, candidateAId, candidateBId, jobWeightsHash, syncVersionA, syncVersionB, rubricVersion)`, `provider`, `modelUsed`, `verdict` (JSON) |
| **Assessments & Proctoring** | `AssessmentTemplate` | `companyId`, `createdById`, `title`, `description`, `overallDurationSecs` (default `300`), `startsAt?`, `endsAt?` |
| | `Question` | `templateId`, `text`, `type`, `options` (JSON), `correctAnswer`, `points`, `timeLimitSecs` |
| | `AssessmentAttempt` | `applicationId` (unique), `status`, `totalScore`, `isScorePublished`, `scorePublishedAt`, `configSnapshot`, `reviewVerdict`, `reviewerId?`, `reviewReason?` |
| | `AssessmentAnswer` | `(attemptId, questionId)` unique, `providedAnswer`, `isCorrect`, `score`, `timeTakenSecs` |
| | `AssessmentSnapshot` | `attemptId`, `imageUrl`, `elapsedSecs`, `timestamp` |
| | `AssessmentAudioSnapshot` | `attemptId`, `audioUrl`, `durationSecs`, `elapsedSecs`, `decibelLevel`, `detectedVoiceCount`, `transcription` |
| | `IntegrityFlag` | `attemptId`, `snapshotId?`, `audioSnapshotId?`, `flaggedByRecruiterId?`, `type`, `description`, `timestamp` |
| **Billing & System** | `Subscription` | `tier`, `status`, `companyId?`, `candidateId?`, `gateway`, `gatewaySubscriptionId`, `currentPeriodStart`, `currentPeriodEnd`, `cancelAtPeriodEnd` |
| | `Transaction` | `amount`, `currency` (`BDT`), `gateway`, `gatewayTransactionId` (unique), `status`, `description` |
| | `Notification` | `userId`, `category`, `title`, `message`, `targetUrl?`, `isRead` |
| | `BackgroundJob` | `type`, `status`, `correlationId?`, `payload`, `retryCount`, `errorSummary?`, `leaseOwner?`, `attemptToken?`, `leaseExpiresAt?`, `heartbeatAt?`, `quotaChargedAt?` |

#### Enums (`18`)

- `Role`: `CANDIDATE`, `RECRUITER`, `SUB_RECRUITER`, `SYSTEM_ADMIN`
- `UserStatus`: `ACTIVE`, `BLOCKED`, `DELETED`
- `AuthProvider`: `CREDENTIAL`, `GITHUB`, `GOOGLE`
- `CompanyVerificationStatus`: `DRAFT`, `PENDING`, `NEEDS_MORE_INFO`, `VERIFIED`, `REJECTED`
- `JobStatus`: `DRAFT`, `PENDING_VERIFICATION`, `ACTIVE`, `CLOSED`, `ARCHIVED`
- `ApplicationStatus`: `APPLIED`, `ASSESSMENT_PENDING`, `UNDER_REVIEW`, `SHORTLISTED`, `INTERVIEW`, `REJECTED`
- `EvidenceType`: `CV_PARSED`, `GITHUB_REPO`, `ASSESSMENT_RESULT`
- `SubscriptionTier`: `FREE`, `PRO`, `TEAM`, `PREMIUM`, `STARTER`, `GROWTH`, `PAY_PER_JOB`
- `QuestionType`: `MULTIPLE_CHOICE`, `SHORT_ANSWER`
- `AttemptStatus`: `STARTED`, `COMPLETED`, `REVIEWED`
- `IntegrityReviewVerdict`: `PENDING`, `NO_VIOLATION`, `CONFIRMED_VIOLATION`
- `PaymentGateway`: `STRIPE`, `SSLCOMMERZ`, `BKASH`
- `PaymentStatus`: `PENDING`, `SUCCESS`, `FAILED`, `REFUNDED`
- `SubscriptionStatus`: `ACTIVE`, `CANCELED`, `PAST_DUE`, `INCOMPLETE`
- `BackgroundJobStatus`: `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`
- `WorkArrangement`: `REMOTE`, `HYBRID`, `ONSITE`
- `JobType`: `FULL_TIME`, `CONTRACT`, `PART_TIME`, `INTERNSHIP`
- `ExperienceLevel`: `ENTRY`, `MID`, `SENIOR`, `STAFF`

</details>

<details>
<summary><strong>Complete REST API Endpoint Catalog (`/api/v1/*`)</strong></summary>

Mounted in [app.ts](Backend/src/app.ts).

#### Health & Auth (`/`, `/api/v1/auth`)
| Method | Endpoint | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Health check |
| `POST` | `/api/v1/auth/register` | Public (rate-limited) | Register user & send email OTP |
| `POST` | `/api/v1/auth/verify-email` | Public (rate-limited) | Verify registration OTP |
| `POST` | `/api/v1/auth/login` | Public (rate-limited) | Credential login (issues access + refresh tokens) |
| `GET` | `/api/v1/auth/github/url` | Public | Generate GitHub OAuth URL + CSRF state |
| `GET` | `/api/v1/auth/github/callback` | Public (rate-limited) | GitHub OAuth redirect callback (web cookies or mobile deep link) |
| `POST` | `/api/v1/auth/github` | Public (rate-limited) | Exchange GitHub code for session tokens (mobile/API) |
| `POST` | `/api/v1/auth/github/connect` | `CANDIDATE` | Connect GitHub account to authenticated candidate |
| `DELETE` | `/api/v1/auth/github/disconnect` | `CANDIDATE` | Disconnect linked GitHub account |
| `POST` | `/api/v1/auth/refresh-token` | Public (rate-limited) | Rotate single-use refresh token |
| `POST` | `/api/v1/auth/forgot-password` | Public (rate-limited) | Request password reset OTP email |
| `POST` | `/api/v1/auth/reset-password` | Public (rate-limited) | Reset password using OTP |
| `POST` | `/api/v1/auth/change-password` | Any Authenticated | Change password & revoke existing sessions |
| `POST` | `/api/v1/auth/logout` | Public | Revoke current refresh session & clear cookies |
| `GET` | `/api/v1/auth/me` | Any Authenticated | Fetch current authenticated user profile |

#### Users & Sub-Recruiters (`/api/v1/users`)
| Method | Endpoint | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `PATCH` | `/api/v1/users/profile-image` | Any Authenticated | Upload profile avatar to Cloudinary |
| `DELETE` | `/api/v1/users/profile-image` | Any Authenticated | Delete profile avatar |
| `PATCH` | `/api/v1/users/profile` | Any Authenticated | Update user display name |
| `GET` | `/api/v1/users/me/data` | Any Authenticated | Export personal account data |
| `DELETE` | `/api/v1/users/me` | `CANDIDATE`, `RECRUITER`, `SUB_RECRUITER` | Self-service account deletion |
| `POST` | `/api/v1/users/sub-recruiters` | `RECRUITER` | Provision a `SUB_RECRUITER` under company |
| `GET` | `/api/v1/users/sub-recruiters` | `RECRUITER` | List company sub-recruiters |
| `DELETE` | `/api/v1/users/sub-recruiters/:id` | `RECRUITER` | Remove sub-recruiter |
| `GET` | `/api/v1/users` | `SYSTEM_ADMIN` | List all users |
| `GET` | `/api/v1/users/:id` | `SYSTEM_ADMIN` | Get user detail by ID |
| `PATCH` | `/api/v1/users/:id/status` | `SYSTEM_ADMIN` | Update user status (`ACTIVE` / `BLOCKED`) |
| `PATCH` | `/api/v1/users/:id/assessment-ban` | `SYSTEM_ADMIN` | Toggle assessment ban |
| `DELETE` | `/api/v1/users/:id` | `SYSTEM_ADMIN` | Soft-delete user |
| `PATCH` | `/api/v1/users/:id/restore` | `SYSTEM_ADMIN` | Restore soft-deleted user |

#### Candidate Profile, CV, Skills & GitHub (`/api/v1/skills`, `/api/v1/candidate/*`)
| Method | Endpoint | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/skills` | Public | Search canonical skill taxonomy |
| `GET` | `/api/v1/candidate/profile` | `CANDIDATE` | Get candidate profile (`headline`, `education`, `links`, quota, tier) |
| `PATCH` | `/api/v1/candidate/profile` | `CANDIDATE` | Update candidate profile |
| `POST` | `/api/v1/candidate/cv/upload` | `CANDIDATE` | Upload PDF CV & enqueue AI CV parsing |
| `GET` | `/api/v1/candidate/cv/status` | `CANDIDATE` | Get latest CV parse `BackgroundJob` status |
| `GET` | `/api/v1/candidate/cv/parsed` | `CANDIDATE` | Get structured parsed CV extraction |
| `GET` | `/api/v1/candidate/skillgraph` | `CANDIDATE` | Get full evidence-backed SkillGraph |
| `GET` | `/api/v1/candidate/skillgraph/skills/:skillId` | `CANDIDATE` | Get evidence & dossier for a single skill |
| `GET` | `/api/v1/candidate/skills/gaps/:jobId` | `CANDIDATE` | Compute candidate skill gaps against a job |
| `GET` | `/api/v1/candidate/github/repos` | `CANDIDATE` | List candidate public GitHub repositories |
| `POST` | `/api/v1/candidate/github/repos/select` | `CANDIDATE` | Select up to `6` repositories for SkillGraph sync |
| `POST` | `/api/v1/candidate/github/sync` | `CANDIDATE` | Enqueue SkillGraph GitHub sync job |
| `GET` | `/api/v1/candidate/github/sync/status` | `CANDIDATE` | Poll sync status & monthly quota |

#### Company, Jobs & Applications (`/api/v1/recruiter/*`, `/api/v1/jobs`, `/api/v1/applications`, `/api/v1/candidate/applications`)
| Method | Endpoint | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/recruiter/company` | `RECRUITER` | Create recruiter company |
| `GET` | `/api/v1/recruiter/company` | `RECRUITER`, `SUB_RECRUITER` | Get recruiter's company |
| `PATCH` | `/api/v1/recruiter/company` | `RECRUITER` | Update company details |
| `POST` | `/api/v1/recruiter/company/logo` | `RECRUITER` | Upload company logo |
| `POST` | `/api/v1/recruiter/company/verification` | `RECRUITER` | Upload up to 5 verification documents & affiliation proof |
| `POST` | `/api/v1/jobs/parse-jd` | `RECRUITER`, `SUB_RECRUITER` | AI-parse raw job description into structured fields & skills |
| `POST` | `/api/v1/jobs` | `RECRUITER`, `SUB_RECRUITER` | Create job posting |
| `GET` | `/api/v1/jobs` | Public | Search/filter active public jobs |
| `GET` | `/api/v1/jobs/:id` | Public | Get public job detail |
| `GET` | `/api/v1/jobs/:id/requirements` | Public | Get weighted skill requirements for job |
| `POST` | `/api/v1/jobs/:id/requirements` | `RECRUITER`, `SUB_RECRUITER` | Set/update weighted skill requirements |
| `PATCH` | `/api/v1/jobs/:id` | `RECRUITER`, `SUB_RECRUITER` | Update job posting / status |
| `DELETE` | `/api/v1/jobs/:id` | `RECRUITER`, `SUB_RECRUITER` | Delete or archive job |
| `GET` | `/api/v1/recruiter/jobs` | `RECRUITER`, `SUB_RECRUITER` | List company jobs |
| `GET` | `/api/v1/recruiter/jobs/:id` | `RECRUITER`, `SUB_RECRUITER` | Get recruiter job detail |
| `POST` | `/api/v1/applications` | `CANDIDATE` | Apply to job (optional multipart CV snapshot) |
| `GET` | `/api/v1/applications` | `CANDIDATE` | Mobile alias: list candidate applications |
| `GET` | `/api/v1/applications/:id/percentiles` | `CANDIDATE` | Get candidate skill percentiles for an application |
| `GET` | `/api/v1/candidate/applications` | `CANDIDATE` | List candidate applications |
| `GET` | `/api/v1/candidate/applications/:id` | `CANDIDATE` | Get single candidate application detail |
| `GET` | `/api/v1/candidate/applications/:applicationId/cv` | `CANDIDATE` | Download application CV snapshot |
| `GET` | `/api/v1/recruiter/jobs/:jobId/applicants` | `RECRUITER`, `SUB_RECRUITER` | List ranked applicants with pool-relative & match breakdown |
| `POST` | `/api/v1/recruiter/jobs/:jobId/compare` | `RECRUITER`, `SUB_RECRUITER` | Run/fetch cached AI pairwise comparison for 2 candidates |
| `GET` | `/api/v1/recruiter/applications/:id` | `RECRUITER`, `SUB_RECRUITER` | Get applicant dossier & skill evidence |
| `GET` | `/api/v1/recruiter/applications/:applicationId/cv` | `RECRUITER`, `SUB_RECRUITER` | Download applicant CV snapshot |
| `PATCH` | `/api/v1/recruiter/applications/:id/status` | `RECRUITER`, `SUB_RECRUITER` | Advance application along hiring state machine |

#### Assessments, Proctoring, Notifications & Admin
| Method | Endpoint | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/recruiter/assessments/templates` | `RECRUITER`, `SUB_RECRUITER` | Create assessment template with questions |
| `GET` | `/api/v1/recruiter/assessments/templates` | `RECRUITER`, `SUB_RECRUITER` | List company assessment templates |
| `GET` | `/api/v1/recruiter/assessments/templates/:templateId` | `RECRUITER`, `SUB_RECRUITER` | Get template details |
| `GET` | `/api/v1/recruiter/assessments/templates/:templateId/attempts` | `RECRUITER`, `SUB_RECRUITER` | List attempts across a template |
| `PATCH` | `/api/v1/recruiter/assessments/templates/:templateId` | `RECRUITER`, `SUB_RECRUITER` | Update template |
| `DELETE` | `/api/v1/recruiter/assessments/templates/:templateId` | `RECRUITER`, `SUB_RECRUITER` | Delete template |
| `GET` | `/api/v1/recruiter/assessments/jobs/:jobId/attempts` | `RECRUITER`, `SUB_RECRUITER` | List attempts for a job |
| `PATCH` | `/api/v1/recruiter/assessments/jobs/:jobId/publish-scores` | `RECRUITER`, `SUB_RECRUITER` | Bulk publish scores for a job |
| `GET` | `/api/v1/recruiter/assessments/attempts/:attemptId` | `RECRUITER`, `SUB_RECRUITER` | Inspect attempt answers, photos, audio & flags |
| `POST` | `/api/v1/recruiter/assessments/attempts/:attemptId/flags` | `RECRUITER`, `SUB_RECRUITER` | Add recruiter integrity flag |
| `DELETE` | `/api/v1/recruiter/assessments/attempts/:attemptId/flags/:flagId` | `RECRUITER`, `SUB_RECRUITER` | Remove recruiter integrity flag |
| `PATCH` | `/api/v1/recruiter/assessments/attempts/:attemptId/review` | `RECRUITER`, `SUB_RECRUITER` | Record integrity review verdict |
| `PATCH` | `/api/v1/recruiter/assessments/attempts/:attemptId/publish-score` | `RECRUITER`, `SUB_RECRUITER` | Publish single attempt score |
| `POST` | `/api/v1/candidate/assessments/applications/:applicationId/start` | `CANDIDATE` | Start proctored assessment attempt |
| `POST` | `/api/v1/candidate/assessments/attempts/:attemptId/answers` | `CANDIDATE` | Submit answer for a question |
| `POST` | `/api/v1/candidate/assessments/attempts/:attemptId/snapshots` | `CANDIDATE` | Upload proctoring camera snapshot |
| `POST` | `/api/v1/candidate/assessments/attempts/:attemptId/audio-snapshots` | `CANDIDATE` | Upload proctoring ambient audio clip |
| `POST` | `/api/v1/candidate/assessments/attempts/:attemptId/flags` | `CANDIDATE` | Report client integrity flag |
| `POST` | `/api/v1/candidate/assessments/attempts/:attemptId/submit` | `CANDIDATE` | Finalize & submit assessment |
| `POST` | `/api/v1/candidate/assessments/attempts/:attemptId/exit` | `CANDIDATE` | Record early exit / app switch |
| `GET` | `/api/v1/candidate/assessments/attempts/:attemptId` | `CANDIDATE` | Get candidate attempt result |
| `GET` | `/api/v1/notifications` | Any Authenticated | List user notifications |
| `GET` | `/api/v1/notifications/unread-count` | Any Authenticated | Get unread notification count |
| `PATCH` / `POST` | `/api/v1/notifications/read-all` | Any Authenticated | Mark all notifications read |
| `PATCH` / `POST` | `/api/v1/notifications/:id/read` | Any Authenticated | Mark single notification read |
| `DELETE` | `/api/v1/notifications/:id` | Any Authenticated | Delete notification |
| `GET` | `/api/v1/admin/companies/verifications` | `SYSTEM_ADMIN` | List company verification queue |
| `GET` | `/api/v1/admin/companies/:id/verification` | `SYSTEM_ADMIN` | Get company verification detail |
| `POST` | `/api/v1/admin/companies/:id/verify` | `SYSTEM_ADMIN` | Verify company |
| `POST` | `/api/v1/admin/companies/:id/reject` | `SYSTEM_ADMIN` | Reject company verification |
| `POST` | `/api/v1/admin/companies/:id/request-info` | `SYSTEM_ADMIN` | Request additional company documents |
| `GET` | `/api/v1/admin/integrity/audits` | `SYSTEM_ADMIN` | List flagged assessment integrity audits |
| `POST` | `/api/v1/admin/users/:id/assessment-ban` | `SYSTEM_ADMIN` | Override user assessment ban |
| `GET` | `/api/v1/admin/jobs/background` | `SYSTEM_ADMIN` | Inspect `BackgroundJob` queue telemetry |
| `POST` | `/api/v1/admin/jobs/background/:id/retry` | `SYSTEM_ADMIN` | Retry failed background job |
| `GET` | `/api/v1/admin/monitoring/health` | `SYSTEM_ADMIN` | System health & diagnostics |

</details>

---

## 5. Web Frontend (`frontend/`)

- **App Router & Route Protection**: Uses Next.js `16.5.2` route groups `(public)/(marketing)`, `(public)/(authentication)`, and `(dashboard)` (`candidate`, `recruiter`, `admin`). Edge proxy middleware ([proxy.ts](frontend/src/proxy.ts)) inspects the `accessToken` cookie JWT to guard `/candidate/*`, `/recruiter/*`, and `/admin/*` before page render, paired with client-side `RoleGuard`.
- **Same-Origin API Proxy**: [next.config.ts](frontend/next.config.ts) rewrites `/api/v1/:path*` to `BACKEND_INTERNAL_URL` so `HttpOnly` auth cookies work cleanly across Vercel and Render without cross-site cookie issues.
- **Data Fetching**: Typed `ofetch` API clients in `frontend/src/api/*.api.ts` paired with TanStack Query `v5` hooks and Zod `4.6` validation.
- **Design System & Guardrails** ([AGENTS.md](AGENTS.md)):
  - **Dual-Theme Contrast**: Dark-first (`#0B0C0E` / `#121417`) with mandatory high-contrast light mode (`#FFFFFF` / `#F8FAFC`, `#090D16` text, `#F97316` / `#E85D04` orange accents).
  - **Responsive Layout**: Verified from `360px` mobile to `1440px` desktop with `overflow-x-clip` and unified `GlobalHeader` / `DashboardShell`.
  - **Local Dev Stability**: Always run `npm run dev` (`next dev --webpack`). Avoid Turbopack in local dev (`0xc0000409` CSS memory crash).

<details>
<summary><strong>Complete Web Frontend Route &amp; Portal Map</strong></summary>

| Portal | Route | Purpose |
| :--- | :--- | :--- |
| **Public & Auth** | `/` | Marketing landing page (`Hero`, `Features`, `CallToAction`) |
| | `/pricing` | Public pricing & tier comparison |
| | `/login`, `/signup`, `/register` | Credential & GitHub OAuth sign-in / sign-up |
| | `/account-verify`, `/forgot-password`, `/reset-password` | Email OTP verification & password recovery |
| | `/unauthorized` | Role access-denied page |
| **Candidate** | `/candidate` -> `/candidate/dashboard` | Overview, GitHub sync banner, pending assessments & active applications |
| | `/candidate/profile` | Profile details, links, education & CV upload/parsed preview |
| | `/candidate/skillgraph` | Evidence-backed SkillGraph explorer & GitHub repository selector |
| | `/candidate/jobs`, `/candidate/jobs/[jobId]` | Job discovery, skill-gap check & application submission |
| | `/candidate/applications` | Application status & match score tracker |
| | `/candidate/assessments` | Assessment queue & published scores (with mobile app handoff) |
| | `/candidate/notifications` | Real-time notifications center |
| | `/candidate/subscription` | Candidate subscription tier overview |
| | `/candidate/settings` | Account & notification preferences |
| **Recruiter** | `/recruiter` -> `/recruiter/dashboard` | Hiring KPIs, company status & active job openings |
| | `/recruiter/company` | Company profile, logo upload, verification docs & sub-recruiter management |
| | `/recruiter/jobs`, `/recruiter/jobs/new`, `/recruiter/jobs/new/preview` | Job management, AI JD parsing wizard & live preview |
| | `/recruiter/jobs/[jobId]/edit` | Edit job metadata & weighted skill requirements |
| | `/recruiter/jobs/[jobId]/applicants` | Job-specific ranked applicants & pool-relative scores |
| | `/recruiter/jobs/[jobId]/candidates/[candidateId]` | Deep applicant SkillGraph & evidence evaluation |
| | `/recruiter/jobs/[jobId]/candidates/compare` | Side-by-side AI pairwise candidate comparison |
| | `/recruiter/jobs/[jobId]/pipeline`, `/recruiter/jobs/[jobId]/pipeline/offer` | Per-job hiring pipeline & formal offer view |
| | `/recruiter/applicants`, `/recruiter/candidates/[candidateId]` | Global applicant & candidate evaluation views |
| | `/recruiter/pipeline`, `/recruiter/pipeline/offer` | Cross-job hiring pipeline & offer staging |
| | `/recruiter/assessments`, `/recruiter/assessments/[assessmentId]/review` | Assessment template builder & proctored attempt review |
| | `/recruiter/billing`, `/recruiter/settings` | Recruiter billing overview & settings |
| **System Admin** | `/admin` | Platform administration overview |
| | `/admin/company-verification` | Approve, reject, or request info on company applications |
| | `/admin/jobs-moderation` | Job moderation queue |
| | `/admin/integrity-cases` | Flagged assessment integrity audits & ban overrides |
| | `/admin/user-directory` | User status, soft-delete/restore & role directory |
| | `/admin/worker-telemetry` | `BackgroundJob` queue monitoring, retries & system health |
| | `/admin/bdt-subscriptions`, `/admin/settings` | Subscription oversight & admin settings |

</details>

---

## 6. Mobile Application (`MobileApp/`)

The Flutter app (`talentgraph`, Dart SDK `^3.7.0`) is an **Android-first Candidate & Mobile Proctoring client** built with **Riverpod 3**, **GoRouter 17**, and **Dio 5**.

- **GitHub OAuth & Session Persistence**: Uses `flutter_web_auth_2` with custom URI scheme `talentgraph://auth/callback`, stores tokens in `flutter_secure_storage`, and drives reactive redirects via `_AuthRefreshListenable` in [app_router.dart](MobileApp/lib/app/router/app_router.dart).
- **Instant Shell Navigation**: `StatefulShellRoute.indexedStack` renders 3 tabs (`Jobs`, `Assessments`, `Notifications`) wrapped in `NoTransitionPage` + `RepaintBoundary`, with `PopScope` + Android `MethodChannel` (`com.groupf.talentgraph/app_lifecycle` -> `moveTaskToBack`) so back-navigation behaves natively.
- **Mobile Proctoring Engine**:
  - **Preflight**: `ProctoringPermissionService` verifies camera and microphone permissions before starting an attempt.
  - **Randomized Schedule** ([proctoring_schedule.dart](MobileApp/lib/features/assessments/domain/proctoring_schedule.dart)): Uses `Random.secure()` to generate non-overlapping capture windows — default `5` front-camera snapshots (`>= 5s` gap) and `5` ambient audio clips (`30s` each, `>= 5s` gap), with automatic duration adaptation for short exams (`< 35s`).
  - **Capture & Exit Detection**: `ProctoringCaptureService` uploads snapshots/audio clips to `/candidate/assessments/attempts/:attemptId/snapshots` and `/audio-snapshots`, and reports early exits via `/exit` (`EARLY_TAB_OR_APP_EXIT`).
- **Live vs. Mock Mode**: Wired to `DioJobsRepository`, `DioApplicationsRepository`, `DioAssessmentsRepository`, and `DioNotificationsRepository` by default (`API_BASE_URL` defaults to `http://10.0.2.2:5000/api/v1`), with `--dart-define=USE_MOCK_API=true` for offline UI/smoke testing.
- **Android Build Guardrail**: Keep `MobileApp/android/` on Gradle `7.x` and `permission_handler: ^12.0.3` (newer versions require `compileSdk 37`, incompatible with the configured AGP `8.9.1`).

<details>
<summary><strong>MobileApp Screens, Routes &amp; Feature Modules Map</strong></summary>

| Feature Module | Route / Modal | Screen / Component | Purpose |
| :--- | :--- | :--- | :--- |
| **Auth** | `/welcome` | `WelcomeScreen` | Onboarding, "Why GitHub is required" explainer, GitHub OAuth sign-in (plus debug bypass in `kDebugMode`) |
| | `/oauth` | `OAuthCaptureScreen` | OAuth handoff & retry screen |
| | `/oauth-status` | `OAuthStatusScreen` | Notice/error state & help center dialog |
| **Jobs & Apply** | `/jobs` | `JobsDiscoveryScreen` + `FilterJobsBottomSheet` | Search, filter & bookmark open positions |
| | `/jobs/:id` | `JobDetailScreen` | Role details, weighted skills & eligibility notes |
| | `/jobs/:id/apply` | `ReviewApplicationScreen` | Attach/reuse CV & submit application |
| | `/applied-jobs` | `AppliedJobsScreen` | Track submitted applications & statuses |
| | `/applied-jobs/:id/percentiles` | `SkillPercentilesScreen` | Per-skill match & percentile breakdown |
| **Assessments** | `/assessments` | `AssessmentCenterScreen` | Pending & completed candidate assessments |
| | *(pushed flow)* | `AssessmentPreflightScreen` | Camera/mic permission & integrity rules check |
| | *(pushed flow)* | `ActiveAssessmentScreen` | Timed questions + background photo/audio proctoring |
| | *(pushed flow)* | `AssessmentSubmittedScreen` / `AssessmentSessionClosedScreen` | Completion & early-exit confirmation screens |
| | *(pushed flow)* | `AssessmentResultScreen` | Published score & review status view |
| **Notifications** | `/notifications` | `NotificationsScreen` | Unread badge, mark-read & notification list |
| **Subscription** | `/subscription` | `SubscriptionComparisonScreen` + `BkashCheckoutSheet` | Free (`0 BDT`) vs Premium (`299 BDT/mo`) comparison & checkout preview |

</details>

---

## 7. Local Development & Quick Start

### Prerequisites

- **Node.js `24.x`** and `npm`
- **Docker** (for PostgreSQL `pgvector/pgvector:pg17` and `redis:7-alpine`)
- **Flutter SDK** (`Dart ^3.7.0`) and **Android SDK / Emulator** (for `MobileApp/`)

### 1. Clone & Start Data Services

```bash
git clone https://github.com/asif-shahriar-tauhid/TalentGraph.git
cd TalentGraph

# Start PostgreSQL (with pgvector) and Redis for local development
docker run -d --name talentgraph-pg -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=talentgraph -p 5432:5432 pgvector/pgvector:pg17
docker run -d --name talentgraph-redis -p 6379:6379 redis:7-alpine
```

### 2. Backend (`Backend/`)

```bash
cd Backend
npm ci

# Create Backend/.env (see Environment Variables Reference below)
npx prisma migrate dev
npx prisma generate

# Optional: populate demo companies, candidates, recruiters & SkillGraph evidence
npm run seed:demo

# Start development server (listens on http://localhost:5000)
npm run dev
```

### 3. Web Frontend (`frontend/`)

```bash
cd frontend
npm ci

# Create frontend/.env.local with:
# NEXT_PUBLIC_API_BASE_URL=http://localhost:5000/api/v1
# BACKEND_INTERNAL_URL=http://localhost:5000/api/v1

# Starts Next.js with --webpack (required for CSS memory stability) on http://localhost:3000
npm run dev
```

### 4. Mobile App (`MobileApp/`)

```bash
cd MobileApp
flutter pub get

# Android Emulator (10.0.2.2 maps to host localhost:5000)
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:5000/api/v1

# Physical Android device over USB:
adb reverse tcp:5000 tcp:5000
flutter run --dart-define=API_BASE_URL=http://127.0.0.1:5000/api/v1

# Offline UI mode with MockRepositories:
flutter run --dart-define=USE_MOCK_API=true
```

### Seeded Demo Accounts

Running `npm run seed:demo` in `Backend/` (alongside automatic startup `seedSuperAdmin()`) creates the following accounts ([seedDemoData.ts](Backend/src/app/utils/seedDemoData.ts)):

| Role / State | Email | Password / Auth | Notes |
| :--- | :--- | :--- | :--- |
| `SYSTEM_ADMIN` | `admin@talentgraph.com` *(or `SYSTEM_ADMIN_EMAIL`)* | `AdminPassword@123` *(or `SYSTEM_ADMIN_PASSWORD`)* | Seeded automatically on server boot |
| `CANDIDATE` (Verified) | `candidate.cred@talentgraph.test` | `TestPass@123` | Has `GitHubRepo`s + `CandidateSkill` evidence |
| `CANDIDATE` (GitHub OAuth) | `candidate.github@talentgraph.test` | GitHub OAuth (`password: null`) | Tests passwordless OAuth candidate |
| `CANDIDATE` (Assessment-Banned) | `candidate.banned@talentgraph.test` | `TestPass@123` | `isAssessmentBanned: true` |
| `RECRUITER` (Verified Company) | `recruiter@talentgraph.test` | `TestPass@123` | Linked to **TalentGraph Labs Ltd.** (`VERIFIED`, `PRO`) |
| `SUB_RECRUITER` | `subrecruiter@talentgraph.test` | `TestPass@123` | `needPasswordChange: true`, linked to **TalentGraph Labs Ltd.** |
| `RECRUITER` (Pending Company) | `recruiter.github@talentgraph.test` | GitHub OAuth (`password: null`) | Linked to **Dhaka Cloud Systems** (`PENDING`, `FREE`) |
| `CANDIDATE` (`BLOCKED`) | `blocked.user@talentgraph.test` | `TestPass@123` | Tests `403` login block & admin unblock |
| `CANDIDATE` (`DELETED`) | `deleted.user@talentgraph.test` | `TestPass@123` | Soft-deleted; tests admin restore |

<details>
<summary><strong>Complete Environment Variables Reference (Backend, Frontend &amp; MobileApp)</strong></summary>

#### Backend (`Backend/.env`)

Defined in [Backend/src/app/config/index.ts](Backend/src/app/config/index.ts) and [render.yaml](render.yaml):

| Variable | Required / Default | Notes |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | Set `production` in deployed envs (enables strict secret checks) |
| `PORT` | `5000` | Express listen port |
| `TRUST_PROXY` | `0` (`1` on Render) | Reverse-proxy hop count for `req.ip` and rate limits |
| `DATABASE_URL` | **Required** | PostgreSQL connection string (`pgvector` enabled) |
| `REDIS_URL` / `REDIS_HOST`, `REDIS_PORT`, `REDIS_USER`, `REDIS_PASSWORD` | `localhost:6379` | Redis connection for sessions, OAuth state & rate limiting |
| `JWT_ACCESS_SECRET` | **Required** (>=16 chars) | Must differ from `JWT_REFRESH_SECRET` in production |
| `JWT_REFRESH_SECRET` | **Required** (>=16 chars) | Must differ from `JWT_ACCESS_SECRET` in production |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | e.g. `15m`, `1d` |
| `JWT_REFRESH_EXPIRES_IN` | `7d` | e.g. `7d` |
| `BCRYPT_SALT_ROUNDS` | `10` | Password hash cost factor |
| `TOKEN_ENCRYPTION_KEY` | **Required in prod** | 64-char hex string (`openssl rand -hex 32`) for AES-256-GCM GitHub token encryption |
| `SERVICE_API_KEY` | **Required in prod** (>=24 chars) | Protects internal `/service` endpoints |
| `FRONTEND_URL` | `http://localhost:3000` | Comma-separated allowed CORS origins; first entry is primary redirect URL |
| `BACKEND_URL` | `http://localhost:5000` | Public backend base URL |
| `MOBILE_CALLBACK_URL` | `talentgraph://auth/callback` | Deep-link URI for Flutter OAuth callback |
| `SYSTEM_ADMIN_NAME` / `SYSTEM_ADMIN_EMAIL` / `SYSTEM_ADMIN_PASSWORD` | `System Admin` / `admin@talentgraph.com` / `AdminPassword@123` | Must not use default password in production |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_CALLBACK_URL` | Optional locally | Required for GitHub OAuth & authenticated repo/GraphQL sync |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | Optional locally | Required for recruiter Google OAuth; in production use `${FRONTEND_URL}/api/v1/auth/google/callback` behind Vercel's rewrite |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | `gemini-4-hydrogen` | Primary LLM provider |
| `GROQ_API_KEY`, `GROQ_MODEL` | `openai/gpt-oss-120b` | First LLM fallback |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | `meta-llama/llama-3.3-70b-instruct:free` | Second LLM fallback |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Optional locally | Required for CV, logo, avatar & proctoring media uploads |
| `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_SENDER` | `TalentGraph <no-reply@talentgraph.com>` | Required for OTP verification & password reset emails |

#### Web Frontend (`frontend/.env.local`)

| Variable | Default / Example | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:5000/api/v1` (or `/api/v1` behind proxy) | Client API base URL |
| `BACKEND_INTERNAL_URL` | `http://localhost:5000/api/v1` | Server-side rewrite target in `next.config.ts` |
| `NEXT_PUBLIC_APP_URL` | `https://talentgraph.dev` | Canonical app metadata & sharing URL |
| `NEXT_PUBLIC_MOBILE_APP_DOWNLOAD_URL` | `https://github.com/asif-shahriar-tauhid/TalentGraph/releases/download/V1.5/app-release.apk` | Mobile APK download link in Candidate Assessments view |

#### Mobile App (`--dart-define`)

| Flag | Default | Purpose |
| :--- | :--- | :--- |
| `API_BASE_URL` | `http://10.0.2.2:5000/api/v1` | Backend REST API base URL |
| `USE_MOCK_API` | `false` | Switches Riverpod repositories to in-memory `Mock*Repository` classes |

</details>

---

## 8. Testing, Quality Assurance & CI/CD

### Verification Suites

| App | Suite | Command | Requirements |
| :--- | :--- | :--- | :--- |
| **Backend** | Typecheck | `cd Backend && npm run typecheck` | Node `24.x` |
| **Backend** | Unit & Policy Tests | `cd Backend && npm test` | Node `24.x` (no DB/Redis required) |
| **Backend** | HTTP Integration Tests | `cd Backend && npm run test:integration` | Docker (`Backend/docker-compose.test.yml`) or `TEST_DATABASE_URL` + `TEST_REDIS_URL` |
| **Backend** | Mobile <-> Backend Contracts | `cd Backend && npm run test:contracts` | Docker (or `TEST_DATABASE_URL` + `TEST_REDIS_URL`) |
| **Backend** | Load Test Baseline | `cd Backend && npm run test:load` | Docker (or `TEST_DATABASE_URL` + `TEST_REDIS_URL`) |
| **Frontend** | Typecheck | `cd frontend && npm run typecheck` | `next typegen && tsc --noEmit` |
| **Frontend** | Unit & Component Tests | `cd frontend && npm run test && npm run test:lib` | Node `24.x` (Vitest + `node --test`) |
| **Frontend** | Lint & Prod Build | `cd frontend && npm run lint && npm run build` | Node `24.x` |
| **MobileApp** | Static Analysis | `cd MobileApp && flutter analyze --no-fatal-infos` | Flutter SDK (`Dart ^3.7.0`); Flutter 3.50+ emits info-level `material.dart` deprecations until `material_ui` migration |
| **MobileApp** | Unit, Widget & Smoke Integration | `cd MobileApp && flutter test` | Flutter SDK (`FakeBackendAdapter`, no emulator needed) |
| **MobileApp** | Device/Emulator Integration | `cd MobileApp && flutter test integration_test` | Running Android/iOS device or emulator |

For full boundary caps, contract schemas, and measured latency baselines, see [docs/testing/README.md](docs/testing/README.md), [boundaries.md](docs/testing/boundaries.md), [contracts.md](docs/testing/contracts.md), and [load-baseline.md](docs/testing/load-baseline.md).

### CI/CD Pipeline

Defined in [ci-cd.yml](.github/workflows/ci-cd.yml):

- **Path-Filtered CI (PRs & `main`)**:
  - `backend`: Validates Prisma client freshness (`git diff --quiet -- src/generated`), runs `typecheck`, `build`, and `npm audit --omit=dev`.
  - `backend-db`: Spins up `pgvector/pgvector:pg17` + `redis:7-alpine` service containers, applies `prisma migrate deploy`, fails on schema/migration drift (`prisma migrate diff --exit-code`), boots the server, checks `/` and `404` handling, and verifies `SYSTEM_ADMIN` + `Skill` seeding.
  - `backend-docker` (PRs): Verifies `Backend/Dockerfile` image builds cleanly.
  - `frontend`: Runs `typecheck`, `lint`, `test`, `test:lib`, and `build`.
  - `ci-ok`: Single branch-protection gate across all required jobs.
- **CD (`main` only, when secrets are configured)**:
  - Publishes `ghcr.io/<owner>/talentgraph-backend:{sha,latest}`.
  - Runs `prisma migrate deploy` against `PRODUCTION_DATABASE_URL`, triggers `BACKEND_DEPLOY_HOOK_URL`, and polls `BACKEND_HEALTHCHECK_URL`.
  - Builds and deploys `frontend/` to Vercel (`vercel build --prod` -> `vercel deploy --prebuilt --prod`).

---

## 9. Deployment Guide

- **Backend on Render** ([render.yaml](render.yaml)):
  - Deploys via Docker ([Backend/Dockerfile](Backend/Dockerfile), `node:24-alpine`, non-root `node` user, port `5000`, health check `/`).
  - Auto-generates `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `SERVICE_API_KEY`; supply `DATABASE_URL`, `REDIS_URL`, `TOKEN_ENCRYPTION_KEY` (64 hex chars), `BACKEND_URL`, `SYSTEM_ADMIN_*`, `SMTP_*`, `GITHUB_*`, `CLOUDINARY_*`, and LLM API keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`) in the Render Blueprint dashboard.
  - **Worker Note**: On Render's `free` plan, the service spins down after 15 minutes of inactivity, pausing the in-process GitHub sync worker until the next request. Upgrade to `starter` or higher for always-on background processing.
- **Frontend on Vercel**:
  - Set Root Directory to `frontend/`.
  - Configure `BACKEND_INTERNAL_URL` (pointing to your deployed Render backend) and `NEXT_PUBLIC_API_BASE_URL` (e.g., `/api/v1` to route through the Next.js proxy rewrite).
  - Live deployment: [https://talentgraph-frontend-ten.vercel.app](https://talentgraph-frontend-ten.vercel.app).
- **MobileApp Android Release**:
  ```bash
  cd MobileApp
  flutter build apk --release --dart-define=API_BASE_URL=https://<your-backend-host>/api/v1
  ```

---

## 10. Current Status & Roadmap

- **Operational Core**: Full RBAC authentication & fail-closed Redis sessions, GitHub OAuth & encrypted token storage, multi-LLM SkillGraph extraction worker, deterministic & pool-relative job matching, cached AI pairwise comparisons, complete Candidate/Recruiter/Admin web portals, mobile candidate discovery/apply/proctored assessment workflows, and automated CI/CD.
- **Known Limitations & Planned Enhancements**:
  - **Billing & BDT Payments**: `Subscription` and `Transaction` Prisma models (supporting `STRIPE`, `SSLCOMMERZ`, `BKASH`) and Web/Mobile subscription UIs (`Free` 0 BDT vs `Premium` 299 BDT/mo) are built; live payment gateway checkout and invoice endpoints are planned.
  - **MobileApp Platform Scope**: Currently Android-first and Candidate-focused; iOS release configuration and Recruiter mobile workflows are future milestones.
  - **Deferred Auth & Pairing Features**: `AuthProvider.GOOGLE` enum is reserved in Prisma (Google OAuth endpoints not yet added), while dedicated cross-email GitHub linking on web and web-to-mobile QR/SMS device pairing endpoints remain deferred.
  - **Dedicated Worker Process**: Extracting `GithubWorker` from the web server process into a dedicated worker container is recommended when scaling beyond single-instance hosting.

---

## 11. Team / Contributors

| Contributor | GitHub | Primary Focus |
| :--- | :--- | :--- |
| **Md. Asif Shahriar Tauhid** | [`@asif-shahriar-tauhid`](https://github.com/asif-shahriar-tauhid) | Backend Architecture, Core APIs, AI/GitHub SkillGraph Pipeline, Frontend Integration & CI/CD |
| **fasiha31** | [`@fasiha31`](https://github.com/fasiha31) | Web Frontend Architecture, Design System & Role-Based Dashboards |
| **RohitashwaB** | [`@RohitashwaB`](https://github.com/RohitashwaB) | Flutter Mobile Application, Mobile Proctoring Engine & Contract/Integration Testing |
| **Piyal Chowdhury** | [`@Piyal`](https://github.com/Piyal) | MobileApp Backend Wiring, Proctoring Workflows & Cross-Stack Integration |
