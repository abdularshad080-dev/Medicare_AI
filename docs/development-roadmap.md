# Development roadmap

Each phase ends with a working, tested, committed feature. Tests are written as you go.

| Phase | Build | Done when |
| --- | --- | --- |
| 1. Foundation | Folders, Vite, Express, MySQL, Prisma 7, health check | React shows a status read through the API from MySQL |
| 2. Auth and patients | Sessions, email verification, patient CRUD, permission middleware | A second user cannot open your patient |
| 3. Care group | Invitations, permissions, revoke, audit | Revoked member is blocked on the next request |
| 4. Medications | Medication, schedules, doses, logs | Schedule edits leave history unchanged |
| 5. Reminders | Worker, in-app and push, snooze, retries | Restart causes no lost reminders |
| 6. Prescriptions | Upload, OCR, AI structuring, review | Nothing activates without confirmation |
| 7. AI assistant | Context retrieval, safety rules | Unauthorised and unsafe test questions are refused |
| 8. Dashboards | Caregiver, doctor, patient views, reports, PDF | Numbers match the database |
| 9. Release | Security pass, deployment, backups, docs | Live demo with sample data |

**Resume cut line:** phases 1 to 5 plus a simple dashboard already make a strong, honest project. Add 6 and 7 next.

## Adherence definition

Over doses whose time has passed, excluding `CANCELLED` and authorised `SKIPPED`:

- **Confirmed adherence** = taken ÷ (taken + missed + unconfirmed)
- Show **missed** and **unconfirmed** as separate figures beside it.

It measures what was *recorded*, not whether medicine was swallowed or treatment worked.

## Before Phase 1

Install Node.js 24 LTS, MySQL 8, Git, VS Code and Postman. Use `npm install -D prisma@7` and `npm install @prisma/client@7`. A plain `npm install prisma` now installs version 8, which is set up differently and is not used here.
