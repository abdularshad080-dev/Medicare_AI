# System architecture

## 1. The big picture

```mermaid
flowchart LR
  B[React app + service worker] -- HTTPS / JSON --> API[Express API]
  API --> DB[(MySQL)]
  API --> FS[Private file storage]
  API --> AI[OpenAI API]
  W[Worker process] --> DB
  W --> P[Browser push service]
  W --> OCR[OCR service]
  W --> AI
  P --> B
```

This is a **modular monolith**: one codebase, split by feature, run as two processes (API and worker). It is simple to deploy and can be split later if ever needed.

## 2. What each technology does

| Technology | Job | Why |
| --- | --- | --- |
| React | Draws the screens from data | Reusable components |
| Vite | Dev server and production build | Fast, little configuration |
| Node.js | Runs JavaScript on the server | One language everywhere |
| Express | Maps HTTP requests to functions | Small and easy to follow |
| MySQL | Stores data and enforces relationships | Care data is highly relational |
| Prisma | Turns JavaScript calls into SQL, manages migrations | Readable queries, parameterised by default |

React never talks to MySQL or OpenAI. Only the backend holds secrets.

## 3. One request, end to end

Example: a caregiver taps **Taken**.

1. React sends `POST /api/doses/:id/confirm`. The browser attaches the session cookie.
2. `requireAuth` hashes the cookie token and finds the session.
3. `validate` checks the body with Zod.
4. The service loads the dose, finds its patient, and checks `RECORD_DOSES`.
5. In one **transaction**: update the dose only if it is not already taken, add a `MedicationLog`, cancel queued reminders, add an `AuditLog`.
6. Express returns JSON and React updates the card.

Prisma's part: `prisma.scheduledDose.updateMany(...)` becomes a parameterised SQL `UPDATE`, sent to MySQL through the `@prisma/adapter-mariadb` driver adapter (which also serves MySQL).

**Layers:** route (URL and middleware) → controller (reads request, sends response) → service (rules and permissions) → Prisma. Rules live in services so the worker can reuse them.

## 4. Workflows

**A. Family setup.** Register creates `User` and `Session`. Creating a patient writes `Patient`, a `CareMember` (primary) and its permissions in one transaction. An invitation stores only a hashed token with an expiry. Accepting requires a logged-in user with the invited, verified email, then creates the `CareMember`.

**B. Prescription.** Upload → check size and real file type → save privately → `Prescription (UPLOADED)` → worker runs OCR, then AI structuring → `PrescriptionExtraction` → `NEEDS_REVIEW`. A person compares it with the original and confirms. Only then are `Medication` and `MedicationSchedule` rows created.

**C. Reminders.** The worker creates doses a few days ahead. The unique key `(scheduleId, scheduledAt)` makes re-runs safe. It queues `Notification` rows with a unique `dedupeKey`, claims due rows, sends push, and retries with increasing delays. Because the queue is in MySQL, a restart loses nothing. A crash just after sending can still repeat a push, so each one carries a tag that lets the browser replace the duplicate. No response after the grace window means `UNCONFIRMED`, never `MISSED`.

**D. AI assistant.** Check login and patient access → select only the needed rows (for example today's doses) → send them with safety instructions → save the reply. For structured records, the "retrieval" in RAG is a **database query**. A vector database is only worth adding when searching long documents.

**E. Doctor.** Same invitation flow with role `DOCTOR` and an explicit permission list. Revoking sets `revokedAt`, which the very next request checks.

## 5. Folder structure

```text
medicare-ai/
├─ frontend/src/
│  ├─ api/            # one HTTP client
│  ├─ components/ui/  # Button, Card, Input, Modal, EmptyState
│  ├─ features/       # auth, patients, care-group, medications, doses,
│  │                  # prescriptions, notifications, ai-assistant, reports
│  │                  # (each: components, hooks, api, pages)
│  ├─ layouts/  routes/  styles/  utils/
│  └─ main.jsx
├─ backend/
│  ├─ prisma/         # schema.prisma, migrations, seed
│  └─ src/
│     ├─ modules/     # same feature names: routes, controller, service, schema
│     ├─ middleware/  # auth, permission, validate, rateLimit, errors
│     ├─ lib/         # prisma, storage, mailer
│     ├─ providers/   # ai, ocr, push (swappable)
│     ├─ jobs/        # dose generation, reminder sender
│     ├─ app.js  server.js  worker.js
└─ docs/
```

Pages live inside their feature, so one feature is found in one place.

## 6. UI direction: clean and minimal

- One accent colour (calm teal `#0F766E`), neutral greys, white cards, thin borders.
- One font (Inter or system), 16px minimum, spacing in steps of 4/8px.
- Status is shown with **icon + word + colour**, never colour alone.
- Home screen answers one question: *what needs attention today?*
- The selected patient's name is always visible, to prevent recording for the wrong person.
- Mobile first, with large tap targets. Colours are CSS variables, so dark mode is easy later.

## 7. Ready for upgrades

- AI, OCR and push sit behind small interfaces in `providers/`.
- Permissions are rows, so new ones do not reshape tables.
- API routes can be prefixed `/api/v1` from the start for a later mobile app.
- Not included yet: Redis, microservices, vector database, Firebase. Standard Web Push is enough for a web app.
