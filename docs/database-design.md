# Database design

Full definition: [schema.prisma](../backend/prisma/schema.prisma).

## Core ER diagram

```mermaid
erDiagram
  USER |o--o| PATIENT : "may be"
  USER ||--o{ CARE_MEMBER : has
  PATIENT ||--o{ CARE_MEMBER : "cared for by"
  CARE_MEMBER ||--o{ MEMBER_PERMISSION : grants
  PATIENT ||--o{ INVITATION : has
  PATIENT ||--o{ PRESCRIPTION : has
  PRESCRIPTION ||--o{ EXTRACTION : produces
  PATIENT ||--o{ MEDICATION : takes
  PRESCRIPTION |o--o{ MEDICATION : supports
  MEDICATION ||--o{ SCHEDULE : "versioned as"
  SCHEDULE ||--o{ SCHEDULE_TIME : "at"
  SCHEDULE ||--o{ SCHEDULED_DOSE : generates
  SCHEDULED_DOSE ||--o{ MEDICATION_LOG : records
  SCHEDULED_DOSE |o--o{ NOTIFICATION : triggers
  USER ||--o{ NOTIFICATION : receives
```

Supporting tables:

```mermaid
erDiagram
  USER ||--o{ SESSION : has
  USER ||--o{ AUTH_TOKEN : "verifies or resets with"
  USER ||--o{ PUSH_SUBSCRIPTION : registers
  USER ||--o{ NOTIFICATION_PREFERENCE : sets
  PATIENT ||--o{ ALLERGY : has
  PATIENT ||--o{ CONDITION : has
  PATIENT ||--o{ EMERGENCY_CONTACT : has
  PATIENT ||--o{ CLINICAL_NOTE : has
  PATIENT ||--o{ CONSENT_RECORD : has
  PATIENT ||--o{ CONVERSATION : about
  CONVERSATION ||--o{ MESSAGE : contains
  PATIENT |o--o{ AUDIT_LOG : concerns
```

## Relationships in plain words

- **User vs Patient:** a `User` is a login. A `Patient` is a person receiving care. Your father can be a `Patient` with no `User`.
- **CareMember** is the many-to-many link: you care for Father and Mother; Father is cared for by you and your sister. The role belongs to the link, so someone can be a caregiver for one patient and a doctor for another.
- **Medication → Schedule → Dose → Log:** "Metformin" (medication), "daily at 08:00 and 20:00" (schedule and times), "25 Dec 08:00" (dose), "Mother marked it taken at 08:10" (log).
- **Logs are only added.** A correction adds an `UNDONE` entry. The dose status is a quick-read copy of the latest state.

## Design problems and how they are handled

| Problem | Solution |
| --- | --- |
| Editing a schedule rewrites history | Create a new schedule version; cancel only future pending doses |
| Renaming a medication changes old records | Each dose stores a snapshot of name, strength, amount |
| Duplicate doses or reminders | Unique keys on dose and notification |
| Two caregivers confirm together | Conditional update inside a transaction |
| Time zones | Store instants in UTC; schedule times as local text plus patient time zone |
| Deleting removes medical history | Archive (`archivedAt`, `revokedAt`) instead of cascade delete |
| `patientId` repeated on doses | Deliberate, for fast queries and simpler checks; always copied from the medication by the service |
| Prisma cannot express every rule | Services check that a prescription and medication share a patient, and that one active primary caregiver remains |

**One change from the brief:** there is no separate `CareGroup` table. It would be a one-to-one copy of `Patient`. A patient's care group is simply its `CareMember` rows. Add the table later if groups need their own settings or must cover several patients.

**Retention** (how long archived records are kept, and how erasure works) is still open and needs legal advice.
