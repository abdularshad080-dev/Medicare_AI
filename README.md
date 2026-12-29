# MediCare AI

A shared patient-care and medication management platform for families.
**The patient never has to use the app**: caregivers and doctors can manage everything securely together.

Status: **Phases 1–8 built and tested** (with offline-ready fallbacks for email, OCR, AI, and Web Push when external API keys are not set).

> **Safety notice:** MediCare AI records and organises prescribed care. It **never** diagnoses, prescribes, or changes doses. Use made-up sample data until a full security and legal review is complete.

## Run locally

**1. Backend** (from `backend/`):

```bash
npm ci
cp .env.example .env
npm run db:generate
npm run db:migrate
npm run dev
```

Optional background worker (in a second terminal):

```bash
cd backend
npm run worker
```

**2. Frontend** (from `frontend/`):

```bash
npm ci
npm run dev
```

Open http://localhost:5173.

**3. Tests** (from `backend/` with MySQL running):

```bash
npm test
```

## Key capabilities

- **Auth & security (Phases 2–3b):** Argon2id passwords, SHA-256 hashed server-side `HttpOnly` sessions, email verification, password reset, per-patient `CareMember` permissions (`404` for outsiders, `403` for missing permission), CSRF origin check, rate limits, audit logs.
- **Care groups & invitations:** Invite family caregivers or doctors, verify email before joining, granular permission editing, instant revocation.
- **Patients & clinical records:** Patient profiles (with timezone & archiving/restoring), allergies, medical conditions, emergency contacts, doctor clinical notes, consent records, printable Emergency Card.
- **Medications & versioned schedules (Phase 4):** Daily / specific-day / every-N-day / as-needed schedules, immutable dose snapshots, schedule versioning that cancels only future pending doses, one-tap Taken / Snooze / Skip / Missed / Undo with append-only logs.
- **Reminders & worker (Phase 5):** Idempotent dose generator, grace-window `UNCONFIRMED` detection, deduplicated in-app alerts, privacy-safe push payload generator (never leaks medicine names), membership re-check before delivery.
- **Prescriptions & human review (Phase 6):** Private file storage with magic-byte content verification (`PNG`/`JPEG`/`PDF`/`TXT`) + text-paste demo mode, OCR & structured extraction behind swappable providers, mandatory human review & checkbox confirmation before creating schedules.
- **AI assistant (Phase 7):** Read-only grounded context retrieval from MySQL with strict safety guardrails refusing diagnosis, prescribing, dose changes, and emergencies.
- **Dashboards & reports (Phase 8):** Role-aware home views (`CAREGIVER`, `DOCTOR`, `PATIENT`), cross-patient "Needs attention today" hub, confirmed adherence formula `taken ÷ (taken + missed + unconfirmed)`, SVG donut & daily bar charts, CSV export, and print-to-PDF layout.

## Docs

- [System architecture](docs/system-architecture.md)
- [Database design](docs/database-design.md)
- [Security design](docs/security-design.md)
- [Development roadmap](docs/development-roadmap.md)

**Stack:** React 19, Vite 8, React Router 8, Express 5, Node.js 24, MySQL 8, Prisma **7** (`@prisma/adapter-mariadb`), Zod 4, Argon2id.
