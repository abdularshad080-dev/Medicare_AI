# MediCare AI

A shared patient-care and medication management platform for families.
**The patient never has to use the app**: caregivers can run everything.

Status: **Phase 1 (foundation)**. Setup: [docs/phase-1.md](docs/phase-1.md).

| Document | Contents |
| --- | --- |
| [System architecture](docs/system-architecture.md) | Parts, data flow, workflows, folders, UI direction |
| [Database design](docs/database-design.md) | ER diagram, relationships, design risks |
| [Prisma schema](backend/prisma/schema.prisma) | Initial schema (25 models) |
| [Security design](docs/security-design.md) | Login, permissions, privacy, legal review |
| [Roadmap](docs/development-roadmap.md) | Phases and "done" checks |

`requirements.md` (from the project brief) and `api-design.md` will be added when implementation starts.

**Stack:** React + Vite, Express, Node.js, MySQL 8, Prisma **7** (pinned), OpenAI API.
