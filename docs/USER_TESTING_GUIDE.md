# TalentGraph User Testing Guide

This guide covers the pre-seeded user-testing dataset for real users evaluating the **TalentGraph Web App** and **TalentGraph Mobile App**.

All seeded assessments use an **always-open schedule window** (`2026-01-01` → `2030-12-31`) with generous in-exam timers (5–12 minutes) so testers can start whenever they are ready while still experiencing realistic countdowns and mobile proctoring capture.

---

## 1. Quick Start for New Real Testers (Self-Signup)

1. Sign up as a new **Candidate** account on Web or Mobile.
2. Browse **Active Jobs** and apply to **`[User Testing] Quick Walkthrough — Software Engineer`**.
   - Alternatively, try any of the other active jobs listed below.
3. Open the **TalentGraph Mobile App**, navigate to the **Assessment Center**, and tap the assessment card (**Ready to Start**).
4. Complete the preflight checks (camera & microphone permissions), start the 5-minute walkthrough assessment, answer the 4 MCQs, and submit.
5. Share feedback on UX clarity, timer behavior, camera/audio permission prompts, navigation, and submission speed.

> **Note:** Each candidate account can apply to a given job once and attempt an assessment once. If a tester wants to re-take an assessment, they can sign up with a fresh email address or switch to one of the other open jobs.

---

## 2. Pre-Seeded Test Accounts

All seeded credential accounts use the password: **`TestPass@123`**

| Role | Name | Email | What's Pre-Loaded |
| :--- | :--- | :--- | :--- |
| **Primary QA Candidate** | Sadia Noor | `tester.candidate@talentgraph.test` | 2 ready-to-start assessments (Quick Walkthrough & Mobile Flutter), 1 pending review (Frontend), 1 published score (50/60, Full-Stack TS), 2 unapplied jobs, verified skills + Skill Percentiles unlocked |
| **Alternate Candidate** | Ayesha Rahman | `candidate.cred@talentgraph.test` | 1 ready-to-start assessment (Quick Walkthrough), 1 completed awaiting review (Full-Stack TS) |
| **Candidate (Flagged Attempt)** | Mehedi Hasan | `tester.dev2@talentgraph.test` | Completed Full-Stack TS attempt with 1 automated `TAB_OR_APP_SWITCH` flag awaiting recruiter review, plus an `APPLIED` backend role |
| **Candidate (Cohort)** | Nusrat Jahan | `tester.dev3@talentgraph.test` | Published 50/50 Frontend score; contributes to Skill Percentile cohort |
| **Candidate (Cohort)** | Imran Kabir | `tester.dev4@talentgraph.test` | Completed Mobile Flutter attempt awaiting Apex recruiter review |
| **Candidate (Cohort)** | Zarin Tasnim | `tester.dev5@talentgraph.test` | `INTERVIEW` stage on Senior Backend & DevOps; `APPLIED` on Internship |
| **Recruiter (TalentGraph Labs Ltd.)** | Farhana Chowdhury | `recruiter@talentgraph.test` | Owns Quick Walkthrough, Full-Stack TS, and Senior Backend & DevOps jobs; has flagged & pending attempts ready to review |
| **Recruiter (Apex Systems Bangladesh)** | Tariq Mahmud | `recruiter.apex@talentgraph.test` | Owns Frontend React, Mobile Flutter, and Internship jobs; has pending & published attempts |
| **System Admin** | Configured via env | `SYSTEM_ADMIN_EMAIL` (`.env`) | Uses `SYSTEM_ADMIN_PASSWORD` from `Backend/.env` |

---

## 3. Seeded Active Jobs & Always-Open Assessments

All jobs are `ACTIVE` with `closesAt = 2030-12-31`. All attached assessments stay open from **`2026-01-01T00:00:00Z`** to **`2030-12-31T23:59:59Z`**.

| Job Title | Company | Type / Mode | Attached Assessment | Duration / Questions |
| :--- | :--- | :--- | :--- | :--- |
| `[User Testing] Quick Walkthrough — Software Engineer` | TalentGraph Labs Ltd. | Full-Time · Remote · Mid | Quick Feedback Walkthrough Assessment | **5 min** (4 MCQs × 75s, 40 pts) |
| `Full-Stack TypeScript Engineer` | TalentGraph Labs Ltd. | Full-Time · Hybrid · Mid | Full-Stack TypeScript & API Engineering Assessment | **12 min** (6 MCQs × 120s, 60 pts) |
| `Frontend Engineer (React & Next.js)` | Apex Systems Bangladesh | Full-Time · Remote · Mid | Frontend React & Next.js Architecture Assessment | **10 min** (5 MCQs × 120s, 50 pts) |
| `Mobile Engineer (Flutter)` | Apex Systems Bangladesh | Full-Time · Hybrid · Entry | Mobile Flutter & Systems Foundations Assessment | **10 min** (5 MCQs × 120s, 50 pts) |
| `Senior Backend & DevOps Engineer` | TalentGraph Labs Ltd. | Full-Time · Remote · Senior | *None (apply-only)* | — |
| `Software Engineering Intern (Full-Stack)` | Apex Systems Bangladesh | Internship · Onsite · Entry | *None (apply-only)* | — |

---

## 4. Web & Mobile Testing Checklist

### Candidate Flows
- [ ] **Job Discovery (Web & Mobile):** Browse active jobs, filter by work arrangement / job type / experience level, and inspect match breakdown.
- [ ] **Skill Percentiles (Web & Mobile):** Core skills (`TypeScript`, `React`, `Node.js`, `PostgreSQL`, `Next.js`, `Docker`) have ≥ 5 verified candidates with evidence, unlocking live anonymized percentiles.
- [ ] **Apply Flow:** Apply to an unapplied job (e.g., `Senior Backend & DevOps Engineer` or `Software Engineering Intern (Full-Stack)` as Sadia Noor, or `[User Testing] Quick Walkthrough` as a newly registered user).
- [ ] **Mobile Assessment Preflight & Active Exam:** Verify schedule display (open through 2030), camera/microphone permission prompts, question countdown, answer selection, proctoring capture, early-exit warning, and submission receipt.
- [ ] **Published Results:** Log in as `tester.candidate@talentgraph.test` and inspect the published `50/60` result for `Full-Stack TypeScript Engineer`.
- [ ] **Pending Review State:** Verify `Frontend Engineer (React & Next.js)` shows **Decision Pending**.
- [ ] **Notifications:** Check unread badge, category icons, and mark-as-read flow.

### Recruiter Flows (Web)
- [ ] **Jobs & Templates:** Log in as `recruiter@talentgraph.test` or `recruiter.apex@talentgraph.test` and inspect active jobs and always-open assessment templates.
- [ ] **Applicant Ranking & Pairwise Compare:** Open `Full-Stack TypeScript Engineer` applicants and compare verified candidates.
- [ ] **Integrity Review & Score Publishing:** Review **Mehedi Hasan**'s flagged attempt (`TAB_OR_APP_SWITCH`), add or inspect flags, submit a verdict (`NO_VIOLATION` / `CONFIRMED_VIOLATION`), and publish the score.
- [ ] **Template Attachment:** Open `Senior Backend & DevOps Engineer` (currently apply-only) to test attaching an assessment template.

---

## 5. Re-Running the Seed Safely

The seed script is **strictly idempotent and non-destructive** — it never deletes existing users, jobs, questions, applications, attempts, or notifications. If a candidate has already started or submitted an attempt for an application, re-running the script preserves that attempt untouched.

```bash
cd Backend
npm run seed:testing
```
