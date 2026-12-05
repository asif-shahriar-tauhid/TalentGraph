# TalentGraph MobileApp — Clean Stage Checkpoint

## Branch & Status
- **Branch:** `RohitashwaB` (clean working tree, synced with `origin/RohitashwaB`, 129/129 tests passing).
- **Local Android SDK Guardrail:** Keep `MobileApp/android/` on commit `19f2ceb` (Gradle 7.x; do not bump to Gradle 9.7.1 or `groovy.xml.QName` breaks local builds).
- **Scope Rule:** Only modify `MobileApp/`. Never touch `Backend/` or `frontend/`.

## What Is Working (Mock Mode)
- Instant bottom-nav tab switches (`NoTransitionPage` + `RepaintBoundary`).
- Single top-bar theme toggle, `PopScope` background handling, `AppliedJobsScreen` (zero overflow), `FilterJobsBottomSheet` (aligned `SafeArea` footer).
- Merged screens from `main`: `JobDetailScreen`, `ReviewApplicationScreen`, `AssessmentResultScreen`.

## Next Single Stage
1. **Stage A (UI First — Mock Mode):** Build the Candidate Subscription & Plan Comparison UI (`Free` 0 BDT vs `Premium` 299 BDT/mo — website-only billing, score/rank fairness banner, demo preview toggle) in mock mode and verify on phone (`RMX5313`).
2. **Stage B (Incremental Backend Wiring):** Wire one live repository at a time (starting with `Jobs` + `Notifications`), verify on phone against `localhost:5000/api/v1`, and commit after each working endpoint.
