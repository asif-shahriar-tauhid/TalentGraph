# TalentGraph Mobile ↔ Backend HTTP Contracts

Baseline commit: `adecb06`.
MobileApp base URL: `AppConfig.apiBaseUrl` (`MobileApp/lib/core/config/app_config.dart:L6-L12`), default `http://10.0.2.2:5000/api/v1`.
Covers all **23 direct Dio endpoints** and **1 indirect OAuth redirect callback** used by `MobileApp`, verified by `Backend/src/test/contracts/mobileContracts.contract.test.ts` (`npm run test:contracts`).

---

## Shared Envelopes & Middleware

### Success Envelope (`Backend/src/app/utils/sendResponse.ts:L3-L27`)
```json
{
  "success": true,
  "statusCode": 200,
  "message": "...",
  "data": "<T>",
  "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0, "serverNow": "ISO8601?" }
}
```
- `meta` is omitted from JSON when `undefined`.
- **MobileApp `DioClient` (`MobileApp/lib/core/network/dio_client.dart:L52-L168`)**:
  - `plain`: `Accept: application/json`, 10s timeouts, leaves envelope intact.
  - `authed`: attaches `Authorization: Bearer <accessToken>`, unwraps `response.data = response.data['data']` when `data['success'] == true && data.containsKey('data')` (dropping `meta`, `message`, `statusCode`), and performs single-flight refresh on `401` (except `FormData`, which is NOT retried at `dio_client.dart:L145-L147`).

### Error Envelopes
- **Global Error Handler (`Backend/src/app/middleware/globalErrorHandler.ts:L21-L101`)**:
  ```json
  {
    "success": false,
    "statusCode": 400,
    "message": "...",
    "errorSources": [{ "path": "field", "message": "..." }]
  }
  ```
  `errorSources` is included only on Zod `Validation Error` (`400`); `stack`/`error` appear only in `NODE_ENV=development`.
- **Not Found (`Backend/src/app/middleware/notFound.ts:L4-L12`)**:
  ```json
  { "success": false, "statusCode": 404, "message": "Route Not Found", "path": "/api/v1/...", "timestamp": "ISO8601" }
  ```
- **Auth Middleware (`Backend/src/app/middleware/checkAuth.ts:L23-L81`)**: `401` (missing/bad JWT, missing user), `403` (wrong role, `BLOCKED`, `DELETED`).

---

## 1. Auth (`/api/v1/auth`)

### 1.1 `GET /api/v1/auth/github/url`
- **Auth**: None (`plain` Dio)
- **Sources**: `MobileApp/lib/features/auth/data/auth_api.dart:L10-L17` | `Backend/src/app/module/auth/auth.route.ts:L43`, `auth.controller.ts:L80-L89`, `githubAuth.ts:L15-L39`
- **Request**: Query `state?` (Mobile sends 32-byte `base64Url` nonce).
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "GitHub authorization URL generated.", data: { url: string } }`
- **Errors**: `500` if `GITHUB_CLIENT_ID` or `GITHUB_CALLBACK_URL` missing.

### 1.2 `GET /api/v1/auth/github/callback` *(Indirect browser redirect)*
- **Auth**: None
- **Sources**: `MobileApp/lib/features/auth/data/auth_repository.dart:L11,L104-L125` | `Backend/src/app/module/auth/auth.controller.ts:L102-L142`, `auth.helpers.ts:L8-L38`
- **Request**: Query `code?`, `state?`, `error?`
- **Response (`302 Found`)**: When `state` is non-empty and does not start with `"/"`, redirects to `${MOBILE_CALLBACK_URL}?code=...&state=...` (or `?error=...&state=...`).

### 1.3 `POST /api/v1/auth/github`
- **Auth**: None (`plain` Dio); rate limit `20 / 15m`
- **Sources**: `MobileApp/lib/features/auth/data/auth_api.dart:L21-L28`, `user.dart:L14-L27` | `Backend/src/app/module/auth/auth.validation.ts:L31-L34`, `auth.service.ts:L171-L276`
- **Request JSON**: `{ "code": string (min 1), "role"?: "CANDIDATE" | "RECRUITER" }`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "GitHub authentication successful.", data: { user: SanitizedUser & { candidateProfile: CandidateProfile | null, isGithubConnected: boolean }, accessToken: string, refreshToken: string } }`
- **Errors**: `400` Validation Error / invalid OAuth code, `403` blocked/deleted, `409` email linked to different GitHub ID, `429` rate limit, `502` GitHub upstream error.

### 1.4 `GET /api/v1/auth/me`
- **Auth**: Bearer (`auth()`) (`authed` Dio)
- **Sources**: `MobileApp/lib/features/auth/data/auth_api.dart:L33-L40` | `Backend/src/app/module/auth/auth.service.ts:L489-L511`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "User profile fetched successfully.", data: SanitizedUser & { candidateProfile: CandidateProfile | null, recruiterProfile: ... | null, isGithubConnected: boolean } }`
- **Errors**: `401` unauth, `403` blocked/deleted, `404` profile not found.

### 1.5 `POST /api/v1/auth/refresh-token`
- **Auth**: None (`plain` Dio); rate limit `60 / 15m`
- **Sources**: `MobileApp/lib/core/network/dio_client.dart:L199-L241` | `Backend/src/app/module/auth/auth.controller.ts:L169-L179`, `session.ts:L29-L78`
- **Request JSON**: `{ "refreshToken": string }` (or cookie)
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "Access token refreshed successfully.", data: { accessToken: string, refreshToken: string } }`
- **Errors**: `401` missing/expired/replayed/inactive refresh token, `429` rate limit.

### 1.6 `POST /api/v1/auth/logout`
- **Auth**: None on Backend (`auth.route.ts:L90`); Mobile uses `authed` Dio
- **Sources**: `MobileApp/lib/features/auth/data/auth_api.dart:L54-L60` | `Backend/src/app/module/auth/auth.controller.ts:L215-L224`, `session.ts:L81-L91`
- **Request JSON**: `{ "refreshToken"?: string }` (or cookie)
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "Logged out successfully.", data: null }`

---

## 2. Jobs (`/api/v1/jobs`)

### 2.1 `GET /api/v1/jobs`
- **Auth**: Public on Backend (`job.route.ts:L24`); Mobile calls via `authed` Dio
- **Sources**: `MobileApp/lib/features/shell/data/dio_jobs_repository.dart:L20-L63` | `Backend/src/app/module/job/job.service.ts:L63-L104,L238-L342`
- **Query**: `page`, `limit` (`1..100`), `searchTerm?`, `category?`, `skills?`, `companyId?`, `workArrangement?`, `jobType?`, `experienceLevel?`, `sortOrder?`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "Job openings retrieved successfully.", data: Job[], meta: { page, limit, total, totalPages } }`
  Each `Job` includes `company`, `assessment` (`{ id, title, description, overallDurationSecs, startsAt, endsAt, _count: { questions } } | null`), `requirements[]` (with nested `skill`), and `_count: { applications, requirements }`.

### 2.2 `GET /api/v1/jobs/:id`
- **Auth**: Public on Backend (`job.route.ts:L35`); Mobile calls via `authed` Dio
- **Sources**: `MobileApp/lib/features/shell/data/dio_jobs_repository.dart:L66-L82` | `Backend/src/app/module/job/job.service.ts:L344-L359`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "Job opening retrieved successfully.", data: Job }`
- **Errors**: `404` `"Job opening not found."`

---

## 3. Applications & Candidate Profile

### 3.1 `GET /api/v1/candidate/applications`
- **Auth**: Bearer + `CANDIDATE` (`authed` Dio)
- **Sources**: `MobileApp/lib/features/applications/data/dio_applications_repository.dart:L59-L77`, `dio_assessments_repository.dart:L18-L46` | `Backend/src/app/module/application/application.service.ts:L333-L453`
- **Query**: `page`, `limit` (`1..100`), `status?`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "Applications retrieved successfully.", data: CandidateApplication[], meta: { page, limit, total, totalPages, serverNow } }`
  Each item includes `job` (`id, title, status, location, workArrangement, jobType, assessmentId, assessment: { ..., serverNow, questionCount, maxPossibleScore } | null, company`) and `assessmentAttempts[]` (`id, status, totalScore (null if unpublished), isScorePublished, scorePublishedAt, startedAt, completedAt`).
- **Errors**: `400` invalid status filter, `401`, `403`, `404` candidate not found.

### 3.2 `GET /api/v1/candidate/applications/:id`
- **Auth**: Bearer + `CANDIDATE` (`authed` Dio)
- **Sources**: `MobileApp/lib/features/applications/data/dio_applications_repository.dart:L80-L123` | `Backend/src/app/module/application/application.service.ts:L455-L567`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "Application details retrieved successfully.", data: ApplicationDetail & { serverNow, hasEnoughCohortData, percentiles: SkillPercentile[] } }`
- **Errors**: `401`, `403`, `404` `"Application not found."`

### 3.3 `GET /api/v1/applications/:id/percentiles`
- **Auth**: Bearer + `CANDIDATE` (`authed` Dio; fallback if `:id` detail lacks `percentiles`)
- **Sources**: `MobileApp/lib/features/applications/data/dio_applications_repository.dart:L99-L120` | `Backend/src/app/module/application/application.service.ts:L569-L609`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "Application skill percentiles retrieved successfully.", data: { applicationId, jobId, hasEnoughCohortData, percentiles: SkillPercentile[] } }`
- **Errors**: `401`, `403`, `404`.

### 3.4 `POST /api/v1/applications`
- **Auth**: Bearer + `CANDIDATE` (`authed` Dio, multipart)
- **Sources**: `MobileApp/lib/features/applications/data/dio_applications_repository.dart:L126-L164` | `Backend/src/app/module/application/application.service.ts:L191-L331`
- **Request (`multipart/form-data`)**: `jobId` (UUID, required), `cv?` (PDF/DOCX file `<= 10 MB`, magic-byte checked).
- **Response (`201 Created`)**: `{ success: true, statusCode: 201, message: "Application submitted successfully.", data: CreatedApplication }`
- **Errors**: `400` validation / bad MIME or magic bytes / no saved CV, `401`, `403`, `404` active job not found, `409` already applied, `413` > 10 MB.

### 3.5 `GET /api/v1/candidate/profile`
- **Auth**: Bearer + `CANDIDATE` (`authed` Dio)
- **Sources**: `MobileApp/lib/features/applications/data/dio_applications_repository.dart:L167-L179` | `Backend/src/app/module/candidateProfile/candidateProfile.service.ts:L12-L99`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "Candidate profile retrieved successfully.", data: { id, userId, name, email, imageUrl, headline, education, links, cvUrl, subscriptionTier, syncQuota: { total, used, remaining, resetAt }, verifiedSkills: [...] } }`
- **Errors**: `401`, `403`, `404`.

---

## 4. Candidate Assessments & Proctoring (`/api/v1/candidate/assessments`)

### 4.1 `POST /api/v1/candidate/assessments/applications/:applicationId/start`
- **Auth**: Bearer + `CANDIDATE` (`authed` Dio)
- **Sources**: `MobileApp/lib/features/assessments/data/dio_assessments_repository.dart:L49-L55` | `Backend/src/app/module/assessment/assessment.service.ts`
- **Response (`201 Created`)**: `{ success: true, statusCode: 201, message: "Assessment started successfully.", data: { attemptId, applicationId, status: "STARTED", startedAt, startsAt, endsAt, serverNow, remainingWindowSecs, title, description, overallDurationSecs, totalQuestions, questions: [{ id, text, timeLimitSecs, maxMarks, options: [{ id, text }] }] } }`
- **Errors**: `400` bad application status / no assessment / empty template / unscheduled, `401`, `403` banned (`isAssessmentBanned`) / job closed (`!isJobOpen`) / not open yet / window closed, `404`, `409` already started or closed.

### 4.2 `POST /api/v1/candidate/assessments/attempts/:attemptId/answers`
- **Auth**: Bearer + `CANDIDATE` (`authed` Dio)
- **Sources**: `MobileApp/lib/features/assessments/data/dio_assessments_repository.dart:L58-L72` | `Backend/src/app/module/assessment/assessment.service.ts`
- **Request JSON**: `{ "questionId": uuid, "selectedOptionId": string, "timeTakenSecs": int (0..7200) }`
- **Response (`201 Created`)**: `{ success: true, statusCode: 201, message: "Answer recorded successfully.", data: { answerId, questionId, selectedOptionId, timeTakenSecs, clientTimeTakenSecs } }` (`timeTakenSecs` is server-computed; `clientTimeTakenSecs` is untrusted client metadata).
- **Errors**: `400` validation / bad question or option, `401`, `403` banned (`isAssessmentBanned`) / past `endsAt + 5000ms` grace, `404`, `409` duplicate answer / closed attempt / rejected application.

### 4.3 `POST /api/v1/candidate/assessments/attempts/:attemptId/snapshots`
- **Auth**: Bearer + `CANDIDATE` (`authed` Dio, multipart)
- **Sources**: `MobileApp/lib/features/assessments/data/dio_assessments_repository.dart:L75-L106` | `Backend/src/app/module/assessment/assessment.service.ts`
- **Request (`multipart/form-data`)**: `snapshot` (JPEG/PNG/WebP `<= 5 MB`), `elapsedSecs?` (untrusted metadata)
- **Response (`201 Created`)**: `{ success: true, statusCode: 201, message: "Camera snapshot uploaded successfully.", data: { id, attemptId, elapsedSecs, clientElapsedSecs, timestamp } }` (`elapsedSecs` is server-computed).
- **Errors**: `400` missing/invalid image or magic bytes, `401`, `403` banned (`isAssessmentBanned`) / past `endsAt + 5000ms` grace, `404`, `409` closed attempt / rejected application, `413` > 5 MB, `429` per-attempt snapshot cap exceeded.

### 4.4 `POST /api/v1/candidate/assessments/attempts/:attemptId/audio-snapshots`
- **Auth**: Bearer + `CANDIDATE` (`authed` Dio, multipart)
- **Sources**: `MobileApp/lib/features/assessments/data/dio_assessments_repository.dart:L109-L142` | `Backend/src/app/module/assessment/assessment.service.ts`
- **Request (`multipart/form-data`)**: `audio` (12 audio MIMEs `<= 10 MB`), `elapsedSecs?` (untrusted metadata), `durationSecs?`
- **Response (`201 Created`)**: `{ success: true, statusCode: 201, message: "Audio clip uploaded successfully.", data: { id, attemptId, durationSecs, elapsedSecs, clientElapsedSecs, timestamp } }` (`elapsedSecs` is server-computed).
- **Errors**: `400` missing/invalid audio or magic bytes, `401`, `403` banned (`isAssessmentBanned`) / past `endsAt + 5000ms` grace, `404`, `409` closed attempt / rejected application, `413` > 10 MB, `429` per-attempt audio cap exceeded.

### 4.5 `POST /api/v1/candidate/assessments/attempts/:attemptId/flags`
- **Auth**: Bearer + `CANDIDATE` (`authed` Dio)
- **Sources**: `MobileApp/lib/features/assessments/data/dio_assessments_repository.dart:L145-L160` | `Backend/src/app/module/assessment/assessment.service.ts`
- **Request JSON**: `{ "type": string (2..100), "description": string (2..1000), "audioSnapshotId"?: uuid, "timestamp"?: ISO8601 UTC }` (server uses server timestamp).
- **Response (`201 Created`)**: `{ success: true, statusCode: 201, message: "Integrity flag recorded.", data: { id, attemptId, type, timestamp } }`
- **Errors**: `400` validation / foreign `audioSnapshotId`, `401`, `403` banned (`isAssessmentBanned`) / past `endsAt + 5000ms` grace, `404`, `409` closed attempt / rejected application.

### 4.6 `POST /api/v1/candidate/assessments/attempts/:attemptId/submit`
- **Auth**: Bearer + `CANDIDATE` (`authed` Dio)
- **Sources**: `MobileApp/lib/features/assessments/data/dio_assessments_repository.dart:L163-L169` | `Backend/src/app/module/assessment/assessment.service.ts`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "Assessment submitted. Your application is now under review.", data: { attemptId, applicationId, status: "COMPLETED", applicationStatus, completedAt, answeredCount, totalQuestions, isScorePublished } }`
- **Errors**: `401`, `403` banned (`isAssessmentBanned`), `404`, `409` closed attempt / rejected application.

### 4.7 `POST /api/v1/candidate/assessments/attempts/:attemptId/exit`
- **Auth**: Bearer + `CANDIDATE` (`authed` Dio)
- **Sources**: `MobileApp/lib/features/assessments/data/dio_assessments_repository.dart:L172-L186` | `Backend/src/app/module/assessment/assessment.service.ts`
- **Request JSON**: `{ "flagType"?: string (2..100), "reason"?: string (2..1000) }`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "Assessment exited and permanently closed. Your application is now under review.", data: { attemptId, applicationId, status: "COMPLETED", applicationStatus, exitedEarly: true, completedAt, answeredCount, totalQuestions, isScorePublished } }`
- **Errors**: `400` validation, `401`, `403` banned (`isAssessmentBanned`), `404`, `409` closed attempt / rejected application.

### 4.8 `GET /api/v1/candidate/assessments/attempts/:attemptId`
- **Auth**: Bearer + `CANDIDATE` (`authed` Dio)
- **Sources**: `MobileApp/lib/features/assessments/data/dio_assessments_repository.dart:L189-L195` | `Backend/src/app/module/assessment/assessment.service.ts`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "Assessment attempt fetched successfully.", data: { attemptId, applicationId, job: { id, title }, applicationStatus, status, startedAt, completedAt, isScorePublished, scorePublishedAt, totalScore, maxPossibleScore, totalQuestions, answeredCount, answers: [...] } }`
  Lazily finalizes `STARTED` attempts once `now > endsAt + 5000ms`. When `isScorePublished === false`, `totalScore`, `maxPossibleScore`, `scorePublishedAt`, `answer.score`, `answer.maxMarks` are `null`, and `options[]` omit `marks`. When `true`, `options[]` include `marks`.
- **Errors**: `401`, `403`, `404`.

---

## 5. Notifications (`/api/v1/notifications`)

### 5.1 `GET /api/v1/notifications`
- **Auth**: Bearer (`auth()`) (`authed` Dio)
- **Sources**: `MobileApp/lib/features/notifications/data/dio_notifications_repository.dart:L11-L38` | `Backend/src/app/module/notification/notification.service.ts:L37-L84`
- **Query**: `page`, `limit` (`1..100`), `isRead?` (`"true"|"false"`), `category?`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "Notifications retrieved successfully.", data: [{ id, userId, category, title, message, targetUrl, isRead, createdAt }], meta: { page, limit, total, totalPages } }`
- **Errors**: `400` invalid query (thrown as `AppError`, no `errorSources`), `401`, `403`.

### 5.2 `PATCH /api/v1/notifications/:id/read`
- **Auth**: Bearer (`auth()`) (`authed` Dio)
- **Sources**: `MobileApp/lib/features/notifications/data/dio_notifications_repository.dart:L41-L43` | `Backend/src/app/module/notification/notification.service.ts:L93-L110`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "Notification marked as read.", data: Notification }`
- **Errors**: `401`, `403`, `404` `"Notification not found."`

### 5.3 `PATCH /api/v1/notifications/read-all`
- **Auth**: Bearer (`auth()`) (`authed` Dio)
- **Sources**: `MobileApp/lib/features/notifications/data/dio_notifications_repository.dart:L45-L47` | `Backend/src/app/module/notification/notification.service.ts:L112-L119`
- **Response (`200 OK`)**: `{ success: true, statusCode: 200, message: "All notifications marked as read.", data: { updatedCount: integer } }`
- **Errors**: `401`, `403`.

---

## Known Current Discrepancies (Recorded Only, Not Fixed in Prompt 1)

1. `subscriptionTier` nesting (`user.dart:L15` reads top-level `user.subscriptionTier`; Backend returns `user.candidateProfile.subscriptionTier`).
2. `POST /auth/logout` from Mobile (`auth_api.dart:L56` sends empty body and no cookies; Backend expects cookie or `body.refreshToken`).
3. `403` error mapping (`auth_repository.dart:L51-L52`, `auth_controller.dart:L178-L179` map `403` on `/auth/github` & `/auth/me` to role `accessDenied` instead of `accountUnavailable`).
4. `POST /applications` `201` response omits `job.location`, `job.workArrangement`, `job.jobType` (`application.service.ts:L278-L299`), and `DioClient` skips 401 retry for `FormData` (`dio_client.dart:L145-L147`).
5. `GET /candidate/applications/:id` omits `assessmentAttempts[].scorePublishedAt` (`application.service.ts:L506-L515`), and Mobile `_parsePercentiles` defaults `minCohortRequired` to `10` instead of Backend's `5` (`dio_applications_repository.dart:L413-L415`).
6. `ActiveAssessmentScreen` treats `403` on `submit`/`exit` as window closed (`active_assessment_screen.dart:L658-L659`), while Backend returns `409` for closed/rejected attempts and does not enforce `endsAt` on `submit`/`exit`.
7. `DioClient._unwrapResponse` drops `meta` pagination metadata (`dio_client.dart:L103-L119`).
8. MobileApp maps `'WITHDRAWN'` (`tg_enums.dart:L10`), which does not exist in Backend's `ApplicationStatus`.
