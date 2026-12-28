# TalentGraph Testing Guide

One-command verification suites runnable from a clean checkout and in CI.

## Backend (`Backend/`)

| Suite | Command | Requirements |
|---|---|---|
| Typecheck | `cd Backend && npm run typecheck` | Node 20+, `npm ci` |
| Unit & Policy Tests | `cd Backend && npm test` | Node 20+, `npm ci` (no DB/Redis required) |
| HTTP Integration Tests (Real Postgres + Redis) | `cd Backend && npm run test:integration` | Docker (`pgvector/pgvector:pg17` + `redis:7-alpine`), or set `TEST_DATABASE_URL` + `TEST_REDIS_URL` |
| Mobile ↔ Backend Contract Tests | `cd Backend && npm run test:contracts` | Docker (or `TEST_DATABASE_URL` + `TEST_REDIS_URL`) |
| Load Test Baseline | `cd Backend && npm run test:load` | Docker (or `TEST_DATABASE_URL` + `TEST_REDIS_URL`); tune via `LOAD_CONCURRENCY` / `LOAD_ITERATIONS` |

### CI Mode (External Services)

When Postgres (`pgvector`) and Redis are provided as CI service containers (as in `.github/workflows/ci-cd.yml`), set:
```bash
export TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/talentgraph_ci?schema=public"
export TEST_REDIS_URL="redis://localhost:6379"
cd Backend
npm run test:integration
npm run test:contracts
```
`Backend/scripts/run-integration.mjs` skips `docker compose` automatically when both `TEST_DATABASE_URL` and `TEST_REDIS_URL` are set, runs `npx prisma migrate deploy`, and executes the requested suite.

## Frontend (`frontend/`)

| Suite | Command | Requirements |
|---|---|---|
| Typecheck | `cd frontend && npm run typecheck` | Node `24.x`, `npm ci` |
| Component & Unit Tests | `cd frontend && npm run test` | Node `24.x` (Vitest; `undici@8.14.1` crashes on Node 20) |
| Lib Tests | `cd frontend && npm run test:lib` | Node `24.x` (`node --experimental-strip-types --test`) |

If your host Node is `< 24`, run the tests under Docker with Node 24:
```bash
docker run --rm -v "$PWD/frontend:/app:ro" -w /app node:24-slim npm run test
docker run --rm -v "$PWD/frontend:/app:ro" -w /app node:24-slim npm run test:lib
```

## MobileApp (`MobileApp/`)

| Suite | Command | Requirements |
|---|---|---|
| Static Analysis | `cd MobileApp && flutter analyze --no-fatal-infos` | Flutter SDK, `flutter pub get` (`--no-fatal-infos` avoids exit code 1 from Flutter 3.50+ `material.dart` deprecation infos until the `material_ui` migration) |
| Unit, Widget & Headless Integration Tests | `cd MobileApp && flutter test` | Flutter SDK (runs `test/**` including `test/integration/**`) |
| Headless Smoke Integration Only | `cd MobileApp && flutter test test/integration` | Flutter SDK + `FakeBackendAdapter` (no emulator required) |
| Device / Emulator Integration Runner | `cd MobileApp && flutter test integration_test` | Running Android/iOS device or emulator (`integration_test/` binding) |

## Reference Docs

- [boundaries.md](./boundaries.md) — Every backend input, limit, status code at boundaries, and proposed caps.
- [contracts.md](./contracts.md) — Current request/response/error shapes for all 24 mobile endpoints and recorded discrepancies.
- [load-baseline.md](./load-baseline.md) — Measured p50/p95/p99, RPS, error rate, and memory baseline.
