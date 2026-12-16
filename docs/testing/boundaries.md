# TalentGraph Input & Limit Boundaries Reference

Baseline commit: `adecb06`.
Every existing input, numeric bound, string length, array cap, file size limit, pagination cap, rate limit, timeout, TTL, grace period, and score bound in `Backend/src/**` is documented below with its source file and line numbers. Where no limit currently exists, a proposed limit is marked **PROPOSED** (and summarized in the final section for `Backend/src/app/config/index.ts`).

---

## Global Error-Mapping Rules

- `validateRequest` (`Backend/src/app/middleware/validateRequest.ts:L5-L17`): parses `req.body ?? {}`. Any `ZodError` → HTTP **400** (`Backend/src/app/middleware/globalErrorHandler.ts:L34-L40`) with `errorSources`.
- `multer.MulterError` (`Backend/src/app/middleware/globalErrorHandler.ts:L9-L13,L41-L44`):
  - `LIMIT_FILE_SIZE` → **413** `"Uploaded file is too large."`
  - `LIMIT_FILE_COUNT` → **400** `"Too many files uploaded."`
  - `LIMIT_UNEXPECTED_FILE` → **400** `"Unexpected file field in upload."`
  - MIME filter reject (`Backend/src/app/lib/multer.ts:L25`) → **400**
  - Magic-byte mismatch (`Backend/src/app/lib/fileSignature.ts:L5-L44`) → **400**
- Express body parser (`Backend/src/app/middleware/globalErrorHandler.ts:L45-L50`):
  - `entity.too.large` → **413** `"Request body is too large."`
  - `entity.parse.failed` → **400** `"Malformed JSON in request body."`
- `rateLimit` (`Backend/src/app/lib/rateLimit.ts:L36-L54`): `hits > max` → **429** + `Retry-After` header. Fails open on Redis outage.
- Route `:id` / `:*Id` path params: No Zod UUID middleware on params; Prisma IDs are `String @id @default(uuid())` (`TEXT`), so unknown/non-UUID strings return **404** (never 500).
- `checkAuth` (`Backend/src/app/middleware/checkAuth.ts:L23-L81`): missing/invalid/expired JWT or missing user → **401**; wrong role / `BLOCKED` / `DELETED` → **403**.
- `checkServiceAuth` (`Backend/src/app/middleware/checkServiceAuth.ts:L8-L38`): missing token or unset `SERVICE_API_KEY` → **401**; token mismatch → **403**.

---

## 1. Global / HTTP / Uploads / Config / Infra

| Endpoint / Symbol | Field / Limit | Valid Range / Current Value | Expected Status (`min-1` / `min` / `max` / `max+1` / `wrong type` / `empty-null`) | Source |
|---|---|---|---|---|
| Global JSON parser | `express.json` body limit | `1mb` (`1_048_576` B) | N/A / `200` / `200` / **413** / **400** (malformed JSON) / `200` (`{}`) | `Backend/src/app.ts:L68`, `globalErrorHandler.ts:L45-L50` |
| Global URL-encoded parser | `express.urlencoded` limit | Express default `100kb` (**PROPOSED** explicit `EXPRESS_URLENCODED_LIMIT="100kb"`) | N/A / `200` / `200` / **413** / `200` / `200` | `Backend/src/app.ts:L67` |
| Global CORS | `Origin` header | `FRONTEND_URL` CSV (+ `localhost:3000`/`127.0.0.1:3000` non-prod); empty allowed | N/A / N/A / N/A / N/A / **403** (disallowed origin) / `200` (empty) | `Backend/src/app.ts:L40-L65` |
| `securityHeaders` | HSTS `max-age` (prod), `Cache-Control` | `15552000` s (180d); `no-store` | Response header | `Backend/src/app/middleware/securityHeaders.ts:L5-L16` |
| Graceful shutdown | `SHUTDOWN_TIMEOUT_MS` | `10_000` ms | Process exits 1 on timeout | `Backend/src/server.ts:L14,L26-L30` |
| Env config | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | `min 16` chars; prod: non-placeholder & must differ | Startup throw if `< 16`, placeholder, or equal | `Backend/src/app/config/index.ts:L14-L15,L39-L44` |
| Env config | `SERVICE_API_KEY` | Prod: `>= 24` chars & non-placeholder; dev: optional | Startup throw (prod); `401` on `/service` if unset (dev) | `Backend/src/app/config/index.ts:L28,L33-L35` |
| Env config | `DATABASE_URL` | `min 1` char | Startup throw if empty | `Backend/src/app/config/index.ts:L13` |
| Env config | `PORT` / `TRUST_PROXY` / `BCRYPT_SALT_ROUNDS` / `REDIS_PORT` | Defaults `5000` / `0` / `10` / `6379` | Coerced / defaulted | `Backend/src/app/config/index.ts:L12,L57,L60,L72` |
| Env config | `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Defaults `"1d"` / `"7d"` | N/A | `Backend/src/app/config/index.ts:L63-L64` |
| `tokenCrypto` | `TOKEN_ENCRYPTION_KEY`, `IV_LENGTH` | AES-256-GCM; 64-hex (32B) or SHA-256 hash; IV `12` B (**PROPOSED** validate in prod config at boot) | Throw on missing key / bad format | `Backend/src/app/lib/tokenCrypto.ts:L4-L31` |
| `uploadImage` | `fileSize`, `files`, MIME + magic bytes | `1..5_242_880` B (5 MB), `files: 1`, `image/jpeg\|png\|webp` | `0B`→**400** / `min`→`200` / `5MB`→`200` / `5MB+1`→**413** / bad MIME/sig→**400** / missing or `>1`→**400** | `Backend/src/app/lib/multer.ts:L7,L29-L33`, `fileSignature.ts:L11-L16` |
| `uploadCV` | `fileSize`, `files`, MIME + magic bytes | `1..10_485_760` B (10 MB), `files: 1`, PDF / DOCX | `0B`→**400** / `min`→`200/201` / `10MB`→`200/201` / `10MB+1`→**413** / bad MIME/sig→**400** / `>1`→**400** | `Backend/src/app/lib/multer.ts:L8-L11,L36-L43`, `fileSignature.ts:L7-L10` |
| `uploadVerificationDocs` | `fileSize`, `files`, MIME + magic bytes | `1..10_485_760` B (10 MB) each, `1..5` files, PDF / JPEG / PNG | `0B`→**400** / `10MB`→`200` / `10MB+1`→**413** / `6` files→**400** / bad sig→**400** | `Backend/src/app/lib/multer.ts:L12-L16,L46-L53` |
| `uploadAudio` | `fileSize`, `files`, MIME + magic bytes | `1..10_485_760` B (10 MB), `files: 1`, 12 audio MIMEs | `0B`→**400** / `10MB`→`201` / `10MB+1`→**413** / bad MIME/sig→**400** / `>1`→**400** | `Backend/src/app/lib/multer.ts:L56-L79`, `fileSignature.ts:L17-L40` |
| `downloadCloudinaryOrRemoteFile` | Signed URL TTL, filename, fetch timeout, max bytes | Signed TTL `300` s; base `.slice(0, 80)`; ext `/^[a-z0-9]{1,10}$/i`; empty buffer rejected; **PROPOSED** `CLOUDINARY_DOWNLOAD_TIMEOUT_MS=15000`, `MAX_CLOUDINARY_DOWNLOAD_BYTES=15728640` | Empty file → `502` (caller wraps) | `Backend/src/app/lib/cloudinary.ts:L100,L209,L240,L291,L300` |
| `LlmAdapter.generateStructuredJson` | Timeouts, token caps, retries, prompt thresholds | `timeoutMs=60_000`; `maxOutputTokens=8192` (extraction) / `4096` (compare); `GROQ_COMPACT_PROMPT_THRESHOLD_CHARS=20_000`; retries: Gemini `[1200]`, extraction `[5000,15000,45000]`, compare `[1500]`, fallback `[2000]`, 1 repair `[1000]`; err msg `400` chars; issues cap `6` | Internal; surfaces as `502` or job `FAILED` | `Backend/src/app/lib/llmAdapter.ts:L16-L17,L68-L69,L163,L234,L353,L377-L405,L454` |

---

## 2. Auth (`/api/v1/auth`)

### Rate Limits, OTP, Sessions, Cookies, GitHub OAuth
| Endpoint / Symbol | Limit Name | Current Value / Proposed | Behavior at `max` / `max+1` | Source |
|---|---|---|---|---|
| `POST /auth/register` | `rateLimit("register")` | `5` req / `3600` s (60m), key: IP | 5th → handler / 6th → **429** + `Retry-After` | `Backend/src/app/module/auth/auth.route.ts:L12` |
| `POST /auth/verify-email` | `rateLimit("verify-email")` | `10` req / `900` s (15m), key: IP+email | 10th → handler / 11th → **429** | `Backend/src/app/module/auth/auth.route.ts:L13` |
| `POST /auth/login` | `rateLimit("login")` | `10` req / `900` s (15m), key: IP+email | 10th → handler / 11th → **429** | `Backend/src/app/module/auth/auth.route.ts:L14` |
| `POST /auth/github` | `rateLimit("github")` | `20` req / `900` s (15m), key: IP | 20th → handler / 21st → **429** | `Backend/src/app/module/auth/auth.route.ts:L15` |
| `POST /auth/refresh-token` | `rateLimit("refresh")` | `60` req / `900` s (15m), key: IP | 60th → handler / 61st → **429** | `Backend/src/app/module/auth/auth.route.ts:L16` |
| `POST /auth/forgot-password` | `rateLimit("forgot-password")` | `5` req / `3600` s (60m), key: IP+email | 5th → handler / 6th → **429** | `Backend/src/app/module/auth/auth.route.ts:L17` |
| `POST /auth/reset-password` | `rateLimit("reset-password")` | `10` req / `900` s (15m), key: IP+email | 10th → handler / 11th → **429** | `Backend/src/app/module/auth/auth.route.ts:L18` |
| `POST /auth/change-password` | `rateLimit("change-password")` | `10` req / `900` s (15m), key: IP | 10th → handler / 11th → **429** | `Backend/src/app/module/auth/auth.route.ts:L19` |
| `GET /auth/github/url`, `/github/callback`, `POST /github/connect`, `DELETE /github/disconnect`, `POST /logout`, `GET /me` | Rate limit | **PROPOSED** `30–60` req / `900` s per IP | Currently unthrottled | `Backend/src/app/module/auth/auth.route.ts:L43-L64,L90-L92` |
| `otp.ts` | `OTP_EXPIRY_SECONDS`, `OTP_MAX_ATTEMPTS`, range | TTL `300` s (5m); max wrong attempts `5`; range `100000..999999` | Attempts 1..4 wrong → **400**; 5th wrong → **429** & deletes OTP; expired → **400** | `Backend/src/app/lib/otp.ts:L6-L10,L32-L49` |
| `session.ts` | `ROTATION_GRACE_SECONDS`, Redis TTL | Grace `15` s; Redis TTL `max(1, exp - now)` | Reuse `<= 15s` → **401** (keeps sessions); reuse `> 15s` → **401** + revokes ALL sessions | `Backend/src/app/lib/session.ts:L20,L46,L66-L90` |
| `setAuthCookies` | Cookie `maxAge` | `accessToken`: `86_400_000` ms (1d); `refreshToken`: `604_800_000` ms (7d) | Response `Set-Cookie` | `Backend/src/app/module/auth/auth.controller.ts:L22,L29` |
| `githubAuth.ts` | GitHub OAuth `fetch` timeout | **PROPOSED** `GITHUB_OAUTH_TIMEOUT_MS=10000` | Currently no timeout | `Backend/src/app/lib/githubAuth.ts:L42,L73,L96` |

### Auth Inputs
| Endpoint | Field | Valid Range / Current Rule | Expected Status (`min-1` / `min` / `max` / `max+1` / `wrong type` / `empty-null`) | Source |
|---|---|---|---|---|
| `POST /auth/register` | `name` | `string.trim()`, `2..60` chars | **400** (`1`) / `201` (`2`) / `201` (`60`) / **400** (`61`) / **400** / **400** | `Backend/src/app/module/auth/auth.validation.ts:L15` |
| `POST /auth/register` | `email` | `string.trim().email()`, **PROPOSED** `MAX_EMAIL_LENGTH=254` | **400** (invalid) / `201` / N/A / **400** (proposed >254) / **400** / **400** | `Backend/src/app/module/auth/auth.validation.ts:L16` |
| `POST /auth/register` | `password` | `string`, `min 8` + upper, lower, digit, special; **PROPOSED** `MAX_PASSWORD_LENGTH=128` | **400** (`7` or missing class) / `201` (`8`) / N/A / **400** (proposed >128) / **400** / **400** | `Backend/src/app/module/auth/auth.validation.ts:L3-L9,L17` |
| `POST /auth/register` | `role` | Optional enum `"CANDIDATE" \| "RECRUITER"` (default `"CANDIDATE"`) | N/A / `201` / `201` / N/A / **400** (`"SYSTEM_ADMIN"`) / `201` (`undefined`), **400** (`null`/`""`) | `Backend/src/app/module/auth/auth.validation.ts:L12,L18` |
| `POST /auth/verify-email` | `email` | `string.email()` (missing `.trim()`; **PROPOSED** `MAX_EMAIL_LENGTH=254`) | **400** / `201` / N/A / N/A / **400** / **400** | `Backend/src/app/module/auth/auth.validation.ts:L22` |
| `POST /auth/verify-email` | `otp` | `string.length(6)` | **400** (`5`) / `201` (`6` matching) / `201` / **400** (`7`) / **400** (number) / **400** | `Backend/src/app/module/auth/auth.validation.ts:L23` |
| `POST /auth/login` | `email` | `string.email()`, **PROPOSED** `MAX_EMAIL_LENGTH=254` | **400** / `200` / N/A / N/A / **400** / **400** | `Backend/src/app/module/auth/auth.validation.ts:L27` |
| `POST /auth/login` | `password` | `string.min(1)`, **PROPOSED** `MAX_PASSWORD_LENGTH=128` | **400** (`""`) / `200` (or `401`) / N/A / N/A / **400** / **400** | `Backend/src/app/module/auth/auth.validation.ts:L28` |
| `POST /auth/github` | `code` | `string.min(1)`, **PROPOSED** `MAX_OAUTH_CODE_LENGTH=256` | **400** (`""`) / `200` / N/A / N/A / **400** / **400** | `Backend/src/app/module/auth/auth.validation.ts:L32` |
| `POST /auth/github` | `role` | Optional enum `"CANDIDATE" \| "RECRUITER"` | N/A / `200` / `200` / N/A / **400** / `200` (`undefined`), **400** (`null`) | `Backend/src/app/module/auth/auth.validation.ts:L33` |
| `POST /auth/github/connect` | `code` | `string.min(1)`, **PROPOSED** `MAX_OAUTH_CODE_LENGTH=256` | **400** (`""`) / `200` / N/A / N/A / **400** / **400** | `Backend/src/app/module/auth/auth.validation.ts:L37` |
| `GET /auth/github/url`, `/github/callback` | `state`, `code`, `error` | **PROPOSED** `MAX_OAUTH_STATE_LENGTH=512`; `isSafeRedirectPath` filters unsafe web paths | Invalid web state falls back safely (`302`) | `Backend/src/app/module/auth/auth.controller.ts:L81,L103-L105`, `auth.helpers.ts:L14-L21` |
| `POST /auth/refresh-token` | `refreshToken` | Non-empty JWT string (body or cookie; no Zod schema) | Missing/empty/bad JWT → **401** | `Backend/src/app/module/auth/auth.controller.ts:L170`, `auth.service.ts:L385-L387` |
| `POST /auth/forgot-password` | `email` | `string.email()`, **PROPOSED** `MAX_EMAIL_LENGTH=254` | **400** / `200` (or `404` unknown) / N/A / N/A / **400** / **400** | `Backend/src/app/module/auth/auth.validation.ts:L41` |
| `POST /auth/reset-password` | `email`, `newPassword`, `otp` | `email`: email; `newPassword`: `passwordSchema`; `otp`: `length(6)` | `otp` `5`/`7` → **400**; weak password → **400**; valid → `200` | `Backend/src/app/module/auth/auth.validation.ts:L45-L47` |
| `POST /auth/change-password` | `oldPassword`, `newPassword` | `oldPassword`: `min 1`; `newPassword`: `passwordSchema` | Empty `oldPassword` → **400**; weak `newPassword` → **400** | `Backend/src/app/module/auth/auth.validation.ts:L51-L52` |

---

## 3. User (`/api/v1/users`)

| Endpoint | Field / Limit | Valid Range / Current Rule | Expected Status (`min-1` / `min` / `max` / `max+1` / `wrong type` / `empty-null`) | Source |
|---|---|---|---|---|
| `PATCH /users/profile-image` | `profileImage` (file) | `uploadImage`: `1..5MB`, 1 file, JPEG/PNG/WebP + magic bytes | `0B`→**400** / `min`→`200` / `5MB`→`200` / `5MB+1`→**413** / bad sig→**400** / missing→**400** | `Backend/src/app/module/user/user.route.ts:L14`, `user.service.ts:L31-L33` |
| `PATCH /users/profile` | `name` | Optional `string.trim()`, `2..60` (`{}` accepted as no-op `200`) | **400** (`1`) / `200` (`2`) / `200` (`60`) / **400** (`61`) / **400** / `200` (`undefined`), **400** (`null`/`""`) | `Backend/src/app/module/user/user.validation.ts:L3-L10` |
| `GET /users/me/data` | `notifications` take | Hardcoded `take: 50` (skills/repos/apps/jobs unbounded) | `200` | `Backend/src/app/module/user/user.service.ts:L176` |
| `DELETE /users/me` | `reason` | Optional `string.trim()`, `0..500` | N/A / `200` (`""`) / `200` (`500`) / **400** (`501`) / **400** / `200` (`undefined`), **400** (`null`) | `Backend/src/app/module/user/user.validation.ts:L43-L49` |
| `POST /users/sub-recruiters` | `name`, `email`, `temporaryPassword` | `name`: `trim 2..60`; `email`: `trim.email()` (**PROPOSED** max `254`); `temporaryPassword`: `8..64` | `name` `1`/`61`→**400**; `pwd` `7`/`65`→**400**; valid→`201` | `Backend/src/app/module/user/user.validation.ts:L31-L40` |
| `GET /users/sub-recruiters` | Pagination | **PROPOSED** `MAX_SUB_RECRUITERS_LIMIT=100` (currently unbounded `findMany`) | `200` | `Backend/src/app/module/user/user.service.ts:L301-L320` |
| `GET /users` (Admin) | `page`, `limit`, `searchTerm`, `status`, `role` | `page`: clamped `>=1` (def `1`); `limit`: clamped `1..100` (def `10`); `searchTerm`: **PROPOSED** `MAX_SEARCH_TERM_LENGTH=100`; invalid `status`/`role` throws Prisma **400**; floats crash Prisma (`limit=2.5` → **400**) | `0`/`-1`/`101`→`200` (clamped); `limit=2.5` or bad enum→**400** | `Backend/src/app/module/user/user.service.ts:L370-L426` |
| `PATCH /users/:id/status` | `status`, `role` | `status`: `"ACTIVE" \| "BLOCKED" \| "DELETED"`; `role`: `"RECRUITER" \| "SUB_RECRUITER" \| "CANDIDATE"`; ≥1 required | `{}`→**400**; `"SYSTEM_ADMIN"` or bad enum→**400**; valid→`200` | `Backend/src/app/module/user/user.validation.ts:L12-L19` |
| `PATCH /users/:id/assessment-ban` | `isAssessmentBanned`, `reason` | `boolean` required; `reason`: `trim 5..500` | `reason` `4`/`501`→**400**; non-bool→**400**; `5..500`→`200` | `Backend/src/app/module/user/user.validation.ts:L22-L27` |

---

## 4. CandidateProfile (`/api/v1/candidate`)

| Endpoint | Field / Limit | Valid Range / Current Rule | Expected Status (`min-1` / `min` / `max` / `max+1` / `wrong type` / `empty-null`) | Source |
|---|---|---|---|---|
| `PATCH /candidate/profile` | Root refine | ≥1 of `headline \| education \| links` required | `{}` → **400** | `candidateProfile.validation.ts:L67-L75` |
| `PATCH /candidate/profile` | `headline` | Optional `string.trim()`, `0..250` | N/A / `200` (`""`) / `200` (`250`) / **400** (`251`) / **400** / `200` (`undefined`), **400** (`null`) | `candidateProfile.validation.ts:L59-L63` |
| `PATCH /candidate/profile` | `education` | Optional `array` (**PROPOSED** `MAX_EDUCATION_ITEMS=30`; items currently `.passthrough()`) | N/A / `200` (`[]`) / unbounded / N/A / **400** / **400** (`null`) | `candidateProfile.validation.ts:L21-L31,L64` |
| `PATCH /candidate/profile` | `education[].institution`, `description` | `institution`: `trim >= 1` (**PROPOSED** max `200`); `description`: opt `trim 0..1000` | `institution` `""`→**400**; `description` `1001`→**400** | `candidateProfile.validation.ts:L23-L29` |
| `PATCH /candidate/profile` | `links` | Optional `Record<key, val>` (**PROPOSED** `MAX_PROFILE_LINKS=20`): key `trim 1..50`; val `trim 0..500`, `""` or `http(s)://` | Key `""`/`51`→**400**; val `501`/bad scheme→**400**; `""`→`200` (stripped) | `candidateProfile.validation.ts:L33-L55,L65` |
| `POST /candidate/cv/upload` | `cv` (file) | `uploadCV` (10 MB, 1 file, PDF/DOCX) + `cvFileSchema` + `hasValidSignature` | `0B`→**400** / `10MB`→`201` / `10MB+1`→**413** / bad MIME/sig→**400** / missing→**400** | `candidateProfile.route.ts:L26`, `candidateProfile.validation.ts:L3-L19` |
| `GET /candidate/profile` | `syncQuota.total` | `3` (matches `MONTHLY_SYNC_LIMIT`) | Read-only output | `candidateProfile.service.ts:L42-L47` |

---

## 5. Company (`/api/v1/recruiter/company`)

| Endpoint | Field / Limit | Valid Range / Current Rule | Expected Status (`min-1` / `min` / `max` / `max+1` / `wrong type` / `empty-null`) | Source |
|---|---|---|---|---|
| `POST` / `PATCH /recruiter/company` | `name` | `string.trim()`, `2..120` (opt on `PATCH`, `PATCH` requires ≥1 field) | **400** (`1`) / `201/200` (`2`) / `201/200` (`120`) / **400** (`121`) / **400** / **400** | `company.validation.ts:L42-L80` |
| `POST` / `PATCH /recruiter/company` | `description` | Optional `string.trim()`, `0..2000` | N/A / `201/200` (`""`) / `201/200` (`2000`) / **400** (`2001`) / **400** / **400** (`null`) | `company.validation.ts:L47-L52,L65-L69` |
| `POST` / `PATCH /recruiter/company` | `website`, `logoUrl` | Optional `string.trim()`, `0..500`, `""` or `http(s)://` | `501` or `javascript:`→**400**; `""`→`201/200`; `null`→**400** | `company.validation.ts:L3-L28,L53-L54` |
| `POST /recruiter/company/logo` | `logo` (file) | `uploadImage` (`1..5MB`, 1 file, JPEG/PNG/WebP + magic bytes) | `0B`→**400** / `5MB`→`200` / `5MB+1`→**413** / bad sig→**400** / missing→**400** | `company.route.ts:L33`, `company.service.ts:L129-L134` |
| `POST /recruiter/company/verification` | `documents` (files & URLs) | Files: `1..5` files, `<=10MB` each, PDF/JPEG/PNG; Body URL array: `0..5` items (`label` `1..100`, `url` `<=1000` `http(s)://`, `fileName` `0..255`). **PROPOSED** `MAX_VERIFICATION_DOCS_TOTAL=10` stored across cycles | `0` total docs→**400**; `6` files or `6` URL items→**400**; `10MB+1`→**413**; bad sig→**400** | `company.route.ts:L40`, `company.validation.ts:L30-L39,L82-L106`, `company.service.ts:L244-L256` |
| `POST /recruiter/company/verification` | `documentLabels`, `officialEmail`, `registrationReference`, `affiliationRole`, `notes` | `documentLabels`: `0..5` × `trim 0..100`; `officialEmail`: email (**PROPOSED** max `254`); `registrationReference`: `0..120`; `affiliationRole`: `0..100`; `notes`: `0..1000` | Over max / bad email / `null` → **400** | `company.validation.ts:L94-L116` |

---

## 6. Job (`/api/v1/jobs` & `/api/v1/recruiter/jobs`)

| Endpoint | Field / Limit | Valid Range / Current Rule | Expected Status (`min-1` / `min` / `max` / `max+1` / `wrong type` / `empty-null`) | Source |
|---|---|---|---|---|
| `POST` / `PATCH /jobs` | `title` | `string.trim()`, `3..150` | **400** (`2`) / `201/200` (`3`) / `201/200` (`150`) / **400** (`151`) / **400** / **400** | `job.validation.ts:L66-L70,L90-L95` |
| `POST` / `PATCH /jobs` | `description` | `string.trim()`, `20..15000` | **400** (`19`) / `201/200` (`20`) / `201/200` (`15000`) / **400** (`15001`) / **400** / **400** | `job.validation.ts:L71-L75,L96-L101` |
| `POST` / `PATCH /jobs` | `assessmentId` | Optional nullable UUID | Invalid UUID→**400**; wrong company→**404**; `null`/undefined→`201/200` | `job.validation.ts:L76,L102`, `job.service.ts:L122-L137` |
| `POST /jobs` | `status` | Optional `"DRAFT" \| "ACTIVE"` (`ACTIVE` requires `VERIFIED` company **403** & `requirements >= 1` **400**) | Other enum → **400** | `job.validation.ts:L77`, `job.service.ts:L155-L180` |
| `PATCH /jobs/:id` | `status` | Optional `"DRAFT" \| "ACTIVE" \| "CLOSED" \| "ARCHIVED"`; ≥1 field required | `{}` → **400**; bad enum → **400** | `job.validation.ts:L103-L123` |
| `POST /jobs` / `POST /jobs/:id/requirements` | `requirements` | Create: `0..30`; Set requirements: `1..30`; unique `skillId` | `0` on `POST /:id/requirements`→**400**; `31`→**400**; dup `skillId`→**400** | `job.validation.ts:L16-L19,L78-L84,L125-L133` |
| `requirements[]` item | `skillId`, `weight`, `minThreshold`, `isPreferred` | `skillId`: UUID in `Skill`; `weight`: `> 0` and `<= 100` (float); `minThreshold`: `0..100` (float); `isPreferred`: opt bool | `weight` `0`/`-0.01`/`100.01`→**400**; `minThreshold` `-0.01`/`100.01`→**400** | `job.validation.ts:L4-L14` |
| Job metadata | `workArrangement`, `jobType`, `experienceLevel`, `location`, `responsibilities`, `eligibilityNotes`, `closesAt` | Enums optional nullable; `location`: `trim 0..200` nullable; `responsibilities`: `0..30` × `trim 1..500`; `eligibilityNotes`: `trim 0..5000` nullable; `closesAt`: nullable ISO/Date (**PROPOSED** future-date check on publish) | Over max / bad enum / `""` in `responsibilities` / unparseable `closesAt` → **400** | `job.validation.ts:L21-L63` |
| `POST /jobs/parse-jd` | `title`, `description`, Gemini cap/timeout | `title`: opt `0..150`; `description`: `20..15000`; Gemini slice `8000` chars, timeout `10_000` ms | `description` `19`/`15001` → **400** | `job.validation.ts:L135-L142`, `job.helpers.ts:L127-L142` |
| `GET /jobs` (public) | `page`, `limit`, filters | `page`: clamped `>=1` (def `1`); `limit`: clamped `1..100` (def `10`); `searchTerm`/`category`/`skills`: **PROPOSED** max `100..200`; invalid enums ignored | Always **200** | `job.service.ts:L48-L61,L239-L321` |
| `GET /recruiter/jobs` | `page`, `limit`, `status`, `searchTerm` | `page` (`>=1`, def `1`), `limit` (`1..100`, def `10`) clamped; `status` strict enum → **400** | Bad `status` → **400** | `job.service.ts:L20-L26,L363-L384` |

---

## 7. Application (`/api/v1/applications`, `/api/v1/candidate/applications`, `/api/v1/recruiter`)

| Endpoint / Symbol | Field / Limit | Valid Range / Current Rule | Expected Status (`min-1` / `min` / `max` / `max+1` / `wrong type` / `empty-null`) | Source |
|---|---|---|---|---|
| `POST /applications` | `jobId`, `cv` | `jobId`: required UUID; `cv`: opt `uploadCV` (`1..10MB`, PDF/DOCX + magic bytes); requires `cv` or saved profile `cvUrl` | Bad UUID→**400**; no CV anywhere→**400**; `10MB+1`→**413**; dup apply→**409**; unknown/inactive job→**404** | `application.validation.ts:L3-L5`, `application.service.ts:L198-L256` |
| `GET /applications`, `GET /candidate/applications` | `page`, `limit`, `status` | `page`: clamped `>=1` (def `1`); `limit`: clamped `1..100` (def `20`); `status`: strict enum (`ApplicationStatus`) | Invalid `status` → **400**; pagination clamped → **200** | `application.service.ts:L45-L59,L338-L346` |
| `GET /recruiter/jobs/:jobId/applicants` | `page`, `limit`, `status`, `searchTerm`, `sortBy` | `page`/`limit` (`1..100`, def `20`) clamped; `status` strict enum; `searchTerm`: **PROPOSED** max `100` | Invalid `status` → **400** | `application.service.ts:L54-L59,L639-L704` |
| `PATCH /recruiter/applications/:id/status` | `status` | Required `"UNDER_REVIEW" \| "SHORTLISTED" \| "INTERVIEW" \| "REJECTED"` | `"APPLIED"`/`"ASSESSMENT_PENDING"`/empty/`null` → **400** | `application.validation.ts:L7-L9` |
| `POST /recruiter/jobs/:jobId/compare` | `candidateAId`, `candidateBId`, LLM caps | Both required UUIDs, `A !== B`; prompt slices: `description 2000`, `skills 12`, `permalinks 18`, `maxOutputTokens 3072`, scores `0..100` | Same UUID / bad UUID → **400**; missing app → **404**; LLM down → **502** | `application.validation.ts:L11-L19`, `application.service.ts:L1030-L1419` |
| Deterministic & pool ranking | Multipliers & score bounds | `REQUIRED_BELOW_THRESHOLD_MULTIPLIER=0.5`; `POOL_RELATIVE_MIN_FLOOR=60.0`; scores clamped `[0, 100]` | Computed output | `application.helpers.ts:L11-L12,L34-L35,L137,L196,L251` |

---

## 8. Assessment (`/api/v1/recruiter/assessments` & `/api/v1/candidate/assessments`)

| Endpoint / Symbol | Field / Limit | Valid Range / Current Rule | Expected Status (`min-1` / `min` / `max` / `max+1` / `wrong type` / `empty-null`) | Source |
|---|---|---|---|---|
| `POST` / `PATCH /recruiter/assessments/templates` | `title`, `description`, `startsAt`, `questions` | `title`: `trim 2..200`; `description`: `trim 0..2000`; `startsAt`: ISO w/ offset or Date; `questions`: `1..100` (`PATCH` allows `{}`) | `title` `1`/`201`→**400**; `desc` `2001`→**400**; offset-less `startsAt`→**400**; `questions` `0`/`101`→**400** | `assessment.validation.ts:L22-L47` |
| Template `questions[]` | `text`, `timeLimitSecs`, `options` | `text`: `trim 1..2000`; `timeLimitSecs`: int `5..3600` (overall sum `5..360_000`); `options`: `2..10` | `timeLimitSecs` `4`/`3601`/float→**400**; `options` `1`/`11`→**400** | `assessment.validation.ts:L10-L19`, `assessment.helpers.ts:L9-L13` |
| Template `options[]` | `id`, `text`, `marks` | `id`: opt `trim 1..64` (unique/question); `text`: `trim 1..500`; `marks`: `number.finite()` def `0` (**PROPOSED** `MIN_ASSESSMENT_OPTION_MARKS=-100`, `MAX_ASSESSMENT_OPTION_MARKS=1000`) | `id` `""`/`65`/dup→**400**; `text` `""`/`501`→**400**; `Infinity`/`NaN`→**400** | `assessment.validation.ts:L4-L6`, `assessment.service.ts:L43-L49` |
| Recruiter template/attempt lists | Pagination | **PROPOSED** `page/limit` max `100` (currently unbounded `findMany`) | `200` | `assessment.service.ts:L346,L1221,L1333` |
| `POST /candidate/assessments/applications/:applicationId/start` | Window `[startsAt, endsAt)` & 1-attempt gate | `now < startsAt` → **403**; `now >= endsAt` → **403**; duplicate attempt → **409**; banned → **403**; missing window → **400** | `startsAt-1ms`→**403** / `startsAt`→`201` / `endsAt-1ms`→`201` / `endsAt`→**403** | `assessment.helpers.ts:L55-L96`, `assessment.service.ts:L610-L662` |
| `POST /candidate/.../answers` | `questionId`, `selectedOptionId`, `timeTakenSecs`, `ANSWER_SUBMIT_GRACE_MS` | `questionId`: UUID in attempt; `selectedOptionId`: `trim >= 1` (**PROPOSED** max `64`); `timeTakenSecs`: int `0..7200`; grace `5000` ms after `endsAt` | `timeTakenSecs` `-1`/`7201`/float→**400**; `now <= endsAt+5000`→`201` / `> endsAt+5000`→**403**; dup answer→**409** | `assessment.validation.ts:L50-L52`, `assessment.helpers.ts:L4,L101-L116` |
| `POST /candidate/.../snapshots` | `snapshot` (file), `elapsedSecs` | `uploadImage` (`1..5MB`, JPEG/PNG/WebP); `elapsedSecs`: `<0`/NaN falls back to server elapsed (**PROPOSED** `MAX_ELAPSED_SECS=86400`, `MAX_SNAPSHOTS_PER_ATTEMPT=20`) | `5MB+1`→**413**; bad sig→**400**; huge `elapsedSecs` `>2_147_483_647`→**500** (INT4 overflow) | `assessment.route.ts:L75`, `assessment.service.ts:L100-L105,L855-L864` |
| `POST /candidate/.../audio-snapshots` | `audio` (file), `elapsedSecs`, `durationSecs` | `uploadAudio` (`1..10MB`, 12 MIMEs); `durationSecs`: `1..120` (clamped at `120`, def `30` if `<=0`); **PROPOSED** `MAX_AUDIO_CLIPS_PER_ATTEMPT=20` | `10MB+1`→**413**; bad sig→**400**; `121`→`201` (clamped `120`) | `assessment.route.ts:L80`, `assessment.service.ts:L903-L919` |
| `POST /candidate/.../flags` & `/recruiter/.../flags` | `type`, `description`, `snapshotId`, `audioSnapshotId`, `timestamp` | `type`: `trim 2..100`; `description`: `trim 2..1000`; IDs: opt UUIDs belonging to attempt; `timestamp`: opt ISO UTC `Z` | `type` `1`/`101`→**400**; `desc` `1`/`1001`→**400**; foreign snapshot UUID→**400** | `assessment.validation.ts:L55-L67`, `assessment.service.ts:L965-L976,L1563-L1590` |
| `POST /candidate/.../exit` | `flagType`, `reason` | Optional `trim 2..100` / `trim 2..1000` | `1`/`101` or `1`/`1001`→**400**; `undefined`→`200`; `null`→**400** | `assessment.validation.ts:L69-L72` |
| `PATCH /recruiter/.../review` | `reviewVerdict`, `reviewReason` | `"NO_VIOLATION" \| "CONFIRMED_VIOLATION"` (`CONFIRMED_VIOLATION` needs ≥1 flag); `reviewReason`: `trim 2..1000` | Bad enum / `1`/`1001` / attempt `STARTED` → **400** | `assessment.validation.ts:L74-L77`, `assessment.service.ts:L1707-L1722` |
| `PATCH /recruiter/.../publish-score(s)` | `publish` | Optional `boolean`, default `true` | Non-bool / `null` → **400** | `assessment.validation.ts:L79-L81` |

---

## 9. GitHub (`/api/v1/candidate/github`) & Sync Worker

| Endpoint / Symbol | Field / Limit | Valid Range / Current Value | Expected Status / Behavior | Source |
|---|---|---|---|---|
| `GET /candidate/github/repos` | GitHub paging & timeout | `per_page=100`, `MAX_GITHUB_PAGES=5` (max 500 repos), timeout `8000` ms | Rate limit → **429**; 401/network → **502** | `github.helpers.ts:L51`, `github.service.ts:L40,L190-L247` |
| `POST /candidate/github/repos/select` | `repositories`, `repoName`, `repoUrl`, `isSelected`, total cap | Batch `1..50` (or single object); `repoName`: `1..100`; `repoUrl`: `https://github.com/<owner 1..39>/<repo 1..100>`; `MAX_SELECTED_REPOS=6` | Batch `0`/`51`→**400**; >6 selected→**400**; private→**400**; unauthored→**403** | `github.validation.ts:L7-L29`, `github.evidence.ts:L5`, `github.service.ts:L339-L381` |
| `POST /candidate/github/sync` | Selected repos, quota, stuck window | Selected `1..6`; `MONTHLY_SYNC_LIMIT=3` per Asia/Dhaka month; `STUCK_SYNC_TIMEOUT_MS=600_000` ms | `0` selected→**400**; 4th sync in month→**429** | `github.helpers.ts:L50,L93-L115`, `github.service.ts:L433-L487` |
| `github.worker` & `github.evidence` | Poll, timeouts, extraction caps & rubric clamps | Poll `15_000` ms, `take: 3`; `ghFetch` `15_000` ms (`/user` `10_000`, GraphQL `20_000`); `MAX_SOLO_FILES=10`, `MAX_TEAM_COMMITS=18`, `MAX_TEAM_FILES=10`, `MAX_PROMPT_CHARS=76_000`, `MAX_COMPACT_PROMPT_CHARS=16_000`, `MAX_PRIMARY_SKILLS_PER_REPO=8`, `MAX_EVIDENCE_PER_SKILL_PER_REPO=4`, `repoSkillScore 0..100`, `finalScore 0..100` | Background worker | `github.worker.ts:L45-L50,L245,L338,L1354`, `github.evidence.ts:L6-L17,L1856-L2278` |

---

## 10. Skill (`/api/v1/skills` & `/api/v1/candidate`)

| Endpoint / Symbol | Field / Limit | Valid Range / Current Rule | Expected Status (`min-1` / `min` / `max` / `max+1` / `wrong type` / `empty-null`) | Source |
|---|---|---|---|---|
| `GET /skills` | `searchTerm`, `q`, `category`, `limit` | `searchTerm`/`q`: opt `trim 0..100`; `category`: opt `trim 0..60`; `limit`: opt coerced int `1..50` (def `20`) | `searchTerm`/`q` `101`→**400**; `category` `61`→**400**; `limit` `0`/`-1`/`51`/`1.5`/`"abc"`/`""`→**400** | `skill.validation.ts:L4-L7`, `skill.service.ts:L18-L28` |
| `computeAnonymizedPercentile` | `MIN_COHORT_REQUIRED`, percentile | Min cohort `5`; percentile `0..99` (`null` if `< 5`) | Cohort `<5` → `null` | `skill.helpers.ts:L4,L31-L67` |

---

## 11. Notification (`/api/v1/notifications`)

| Endpoint | Field / Limit | Valid Range / Current Rule | Expected Status (`min-1` / `min` / `max` / `max+1` / `wrong type` / `empty-null`) | Source |
|---|---|---|---|---|
| `GET /notifications` | `page`, `limit`, `isRead`, `category` | `page`: coerced int `>=1` (def `1`, **PROPOSED** `MAX_NOTIFICATIONS_PAGE=10000`); `limit`: coerced int `1..100` (def `20`); `isRead`: `"true" \| "false"`; `category`: `trim 1..60` | `page` `0`/`-1`/float→**400**; `limit` `0`/`101`/float→**400**; `isRead="yes"`→**400**; `category` `""`/`61`→**400** | `notification.validation.ts:L4-L7`, `notification.service.ts:L41-L50` |

---

## 12. Admin (`/api/v1/admin`, `SYSTEM_ADMIN` only)

| Endpoint | Field / Limit | Valid Range / Current Rule | Expected Status (`min-1` / `min` / `max` / `max+1` / `wrong type` / `empty-null`) | Source |
|---|---|---|---|---|
| `GET /admin/companies/verifications` | `page`, `limit`, `status`, `searchTerm` | `page`/`limit` (`1..100`, def `10`) clamped; `status`: `"ALL" \| CompanyVerificationStatus` (def `PENDING`); `searchTerm`: **PROPOSED** `100` | Invalid `status` → **400**; pagination clamped → **200** | `admin.service.ts:L23-L49,L72-L95` |
| `POST /admin/companies/:id/verify` | `notes` | Optional `string.trim()`, `0..1000` (`VERIFIED`→**409**, `DRAFT`→**400**) | `1001` / `null` / wrong type → **400** | `admin.validation.ts:L3-L5`, `admin.service.ts:L200-L213` |
| `POST /admin/companies/:id/reject` | `rejectionReason` | `string.trim()`, `5..1000` | `4` / `1001` / empty / `null` → **400** | `admin.validation.ts:L7-L13` |
| `POST /admin/companies/:id/request-info` | `reason` | `string.trim()`, `5..1000` | `4` / `1001` / empty / `null` → **400** | `admin.validation.ts:L15-L21` |
| `GET /admin/integrity/audits` | `page`, `limit`, `verdict` | `page`/`limit` (`1..100`) clamped; `verdict`: `IntegrityReviewVerdict` | Invalid `verdict` → **400** | `admin.service.ts:L38-L49,L298-L306` |
| `GET /admin/system/jobs` | `page`, `limit`, `status`, `type`, `correlationId` | `page`/`limit` (`1..100`) clamped; `status`: `BackgroundJobStatus`; `type`/`correlationId`: **PROPOSED** max `100` | Invalid `status` → **400** | `admin.service.ts:L369-L384` |
| `POST /admin/system/jobs/:id/retry` | Job status gate | Only `FAILED` jobs allowed | Non-`FAILED` → **400**; missing → **404** | `admin.service.ts:L431-L455` |
| `POST /admin/users/:id/assessment-ban` | `isAssessmentBanned`, `reason` | Same schema as `PATCH /users/:id/assessment-ban` (`boolean`, `reason 5..500`) | Same **400** bounds | `user.validation.ts:L21-L27`, `admin.route.ts:L37-L41` |

---

## Proposed Limits Summary (Not Yet Enforced in Code)

| Proposed Config Key | Value | Where Needed |
|---|---|---|
| `EXPRESS_URLENCODED_LIMIT` | `"100kb"` | `Backend/src/app.ts:L67` (explicitly pin Express body limit) |
| `MAX_EMAIL_LENGTH` | `254` | `auth.validation.ts`, `user.validation.ts`, `company.validation.ts` |
| `MAX_PASSWORD_LENGTH` | `128` | `auth.validation.ts` (prevents >72B bcrypt CPU DoS) |
| `MAX_OAUTH_CODE_LENGTH` | `256` | `auth.validation.ts` (`code` in `/auth/github*`) |
| `MAX_OAUTH_STATE_LENGTH` | `512` | `auth.controller.ts` (`state` query in `/auth/github*`) |
| `MAX_SEARCH_TERM_LENGTH` | `100` | `user.service.ts`, `job.service.ts`, `application.service.ts`, `admin.service.ts` |
| `MAX_EDUCATION_ITEMS` | `30` | `candidateProfile.validation.ts:L64` (and drop `.passthrough()`) |
| `MAX_PROFILE_LINKS` | `20` | `candidateProfile.validation.ts:L65` |
| `MAX_SUB_RECRUITERS_LIMIT` | `100` | `user.service.ts:L301` (paginate `/users/sub-recruiters`) |
| `MAX_VERIFICATION_DOCS_TOTAL` | `10` | `company.service.ts:L244` (cap across `NEEDS_MORE_INFO` cycles) |
| `MIN_ASSESSMENT_OPTION_MARKS` / `MAX_ASSESSMENT_OPTION_MARKS` | `-100` / `1000` | `assessment.validation.ts:L6` |
| `MAX_SELECTED_OPTION_ID_LENGTH` | `64` | `assessment.validation.ts:L51` (match template option `id` cap) |
| `MAX_ELAPSED_SECS` | `86400` | `assessment.controller.ts` / `assessment.service.ts` (avoid INT4 overflow / spoofing) |
| `MAX_SNAPSHOTS_PER_ATTEMPT` / `MAX_AUDIO_CLIPS_PER_ATTEMPT` | `20` / `20` | `assessment.service.ts:L849,L896` |
| `MAX_NOTIFICATIONS_PAGE` | `10000` | `notification.validation.ts:L4` |
| `GITHUB_OAUTH_TIMEOUT_MS` | `10000` | `Backend/src/app/lib/githubAuth.ts:L42,L73,L96` |
| `CLOUDINARY_DOWNLOAD_TIMEOUT_MS` / `MAX_CLOUDINARY_DOWNLOAD_BYTES` | `15000` / `15728640` | `Backend/src/app/lib/cloudinary.ts:L291-L300` |
| `UNTHROTTLED_AUTH_RATE_LIMIT` | `30`–`60` / `900s` | `Backend/src/app/module/auth/auth.route.ts` (`/github/url`, `/github/callback`, `/github/connect`, `/logout`, `/me`) |
