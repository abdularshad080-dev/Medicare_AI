# Security design

## Authentication: server-side sessions

1. Passwords are hashed with **Argon2id**.
2. Login creates a long random token. The browser gets it in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie; the database keeps only its hash.
3. Each request looks up the session. Logout or revocation takes effect immediately.

Why not JWT? A signed token stays valid until it expires unless you add a blocklist, which brings back the database lookup. CSRF protection: `SameSite` plus an `Origin` check on writes. In development the Vite proxy keeps frontend and API on one origin.

## Authorization: per patient

Login answers *who are you?* Authorization answers *may you do this for this patient?*

1. Resolve the resource to its patient (dose → `patientId`). Never trust a `patientId` sent in the body.
2. Find a `CareMember` for this user and patient with `revokedAt = null`.
3. Check the required permission.
4. Not a member: return **404**, so IDs reveal nothing. Member without permission: **403**.

Rules: members can grant only permissions they hold; role names are presets, permissions decide; hiding a button in React is convenience, not security. The worker re-checks membership before sending any alert.

## Data protection

- HTTPS, secure headers (Helmet), rate limits on login, upload and AI routes.
- Uploads: size limit, content-based type check, random file names, outside the web root, served only after a permission check.
- Encrypted disks, storage and backups; test that a backup restores.
- No medical details in logs, error messages or push text ("A dose is due" instead of the medicine name).
- AI: send the minimum context, require consent, and treat prescription text as untrusted input. The assistant gets read-only data and cannot change anything.
- Development and demos use **made-up data only**.

## Legal review before real use (not legal advice)

The DPDP Rules 2025 main duties (notice, consent, security, breach reporting, retention, rights, children's data) are scheduled to apply from **13 May 2027**. Check for amendments before launch. A lawyer should review:

- Consent when a caregiver enters data for an adult who does not use the app.
- Verifiable guardian consent for patients under 18, and lawful guardians.
- Sending health data to OpenAI and OCR providers outside India.
- Existing IT Act sensitive-data rules, retention and erasure.
- Whether any feature falls under medical-device or telemedicine rules.
