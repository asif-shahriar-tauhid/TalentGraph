# TalentGraph Backend Load-Test Baseline

Baseline commit: `adecb06` (plus test-harness commits on `RohitashwaB`)
Run command: `cd Backend && npm run test:load`
Script: `Backend/scripts/load-test.ts`

## Test Environment

- **Runtime:** Node `v20.20.2`, 4 CPU cores, 15 GiB RAM (Linux)
- **Datastores:** Ephemeral Docker `pgvector/pgvector:pg17` (tmpfs) and `redis:7-alpine` (`Backend/docker-compose.test.yml`)
- **External services:** Fault-injecting in-process fakes (`FakeGitHub`, `FakeLlm`, `FakeCloudinary`) and stubbed SMTP `transporter.sendMail`
- **Load config:** `LOAD_CONCURRENCY=10`, `LOAD_ITERATIONS=50` per scenario (`BCRYPT_SALT_ROUNDS=4`)

## Measured Baseline Metrics

| Scenario | Requests | Concurrency | Duration (ms) | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Error Rate | Peak RSS (MB) | Peak Heap (MB) | Statuses |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `login` (`POST /api/v1/auth/login`) | 50 | 10 | 857.9 | 58.3 | 134.94 | 314.46 | 345.89 | 345.89 | 0% | 280.20 | 81.83 | `{"200":50}` |
| `apply` (`POST /api/v1/applications`) | 50 | 10 | 1658.3 | 30.2 | 266.05 | 779.84 | 836.68 | 836.68 | 0% | 307.36 | 94.78 | `{"201":50}` |
| `submit answer` (`POST /api/v1/candidate/assessments/attempts/:attemptId/answers`) | 50 | 10 | 529.0 | 94.5 | 104.18 | 143.61 | 167.33 | 167.33 | 0% | 322.34 | 112.08 | `{"201":50}` |
| `submit exam` (`POST /api/v1/candidate/assessments/attempts/:attemptId/submit`) | 50 | 10 | 496.9 | 100.6 | 95.79 | 136.21 | 155.42 | 155.42 | 0% | 338.09 | 128.69 | `{"200":50}` |
| `sync` (`POST /api/v1/candidate/github/sync`) | 50 | 10 | 1524.3 | 32.8 | 277.34 | 375.77 | 398.61 | 398.61 | 0% | 356.61 | 139.56 | `{"200":50}` |

## Observations

- Overall peak process RSS across all 5 scenarios: **356.61 MB** (peak V8 heapUsed: **139.56 MB**).
- `apply` is the highest-latency endpoint (`p95 = 779.84 ms`) because `applyToJob` runs multipart parsing, skill-match computation, DB transaction writes, and notification creation in-request.
- `sync` (`p95 = 375.77 ms`) acquires a `CandidateProfile` `FOR UPDATE` row lock, creates a `BackgroundJob`, and immediately triggers the background worker (`FakeGitHub` + `FakeLlm`); all 50 background jobs drained cleanly before teardown.
- Override load intensity locally with `LOAD_CONCURRENCY=20 LOAD_ITERATIONS=100 npm run test:load`.
