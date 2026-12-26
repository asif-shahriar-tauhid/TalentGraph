# Frontend Tests

Automated unit, component, library, and end-to-end tests for the TalentGraph web frontend (`frontend/`).

## Prerequisites

- Run all commands from the `frontend` directory:
  ```bash
  cd frontend
  ```
- Node.js `24.x` (matching `engines.node` in `frontend/package.json`).
- Dependencies installed via `npm ci` (or `npm install`).

## Commands

| Command | Description |
| --- | --- |
| `npm run test` | Run all Vitest unit and component tests once (`src/__tests__/**/*.test.{ts,tsx}`). |
| `npm run test:watch` | Run Vitest in interactive watch mode. |
| `npm run test:lib` | Run standalone Node library tests (`src/lib/__tests__/*.test.mjs`). |
| `npm run test:e2e` | Run Playwright E2E specs across mobile (`360x800`) and desktop (`1440x900`). |
| `npm run typecheck` | Generate Next.js route types and run `tsc --noEmit`. |
| `npm run lint` | Run ESLint across the frontend codebase. |

### Playwright E2E Notes

- If Chromium is not installed locally yet, run:
  ```bash
  npx playwright install chromium
  ```
- If starting the local dev server manually before E2E tests, use webpack (not Turbopack):
  ```bash
  npx next dev --webpack
  ```

## Test Directory Structure

- `src/__tests__/core/` — Auth utilities, middleware/role-guard edge cases, validation schemas, theme provider, and shared UI primitives.
- `src/__tests__/pages/` — Candidate and recruiter portal page integration tests.
- `src/__tests__/tour/` — Interactive product tour storage, step definitions, geometry, and components.
- `src/__tests__/fixtures/` — Shared typed mock fixtures, API envelopes, and storage seed builders (also reused by Playwright E2E specs).
- `src/__tests__/helpers/` — Portal test helpers and mock user builders.
- `e2e/` — Playwright end-to-end specs and responsive/fixture helpers (see `e2e/fixtures/README.md`).
