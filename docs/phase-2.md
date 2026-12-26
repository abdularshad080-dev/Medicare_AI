# Phase 2: accounts and patient profiles

## Run it

Your database tables stay the same. Stop both servers, then run `npm ci` in `backend` and `npm run dev` in each folder. Open http://localhost:5173, create an account and add a made-up patient.

`npm test` (in `backend`) creates temporary users, checks access rules and removes what it created. Use a development database only.

## API

| Request | Body | Success | Needs |
| --- | --- | --- | --- |
| `POST /api/auth/register` | `fullName`, `email`, `password` | 201 | |
| `POST /api/auth/login` | `email`, `password` | 200 | |
| `POST /api/auth/logout` | | 204 | |
| `GET /api/auth/me` | | 200 | login |
| `GET /api/patients` | | 200 | login |
| `POST /api/patients` | `fullName`, `consentConfirmed: true`, optional profile fields | 201 | login |
| `GET /api/patients/:id` | | 200 | `VIEW_PATIENT` |
| `PUT /api/patients/:id` | the whole profile | 200 | `EDIT_PATIENT` |

In Postman, call port 4000. Log in once; Postman keeps the cookie. Then try another account on the first account's patient ID: you should get 404.

## Follow one request: saving a profile

`PatientForm` → `api()` → Vite proxy → `helmet`, `express.json`, `cookieParser`, `checkOrigin` → `requireAuth` → `requirePermission` → `validate` → `updatePatient` → one transaction (update and audit log) → JSON back to React.

## Authentication

Logging in: `findUnique` by email → `argon2.verify` → random token → the **hash** goes in `Session`, the token goes in an `HttpOnly` cookie. On later requests the server hashes the cookie value and looks it up. A leaked database therefore does not hand out usable sessions.

## Authorization

`requireAuth` sets `req.user`. `requirePermission('EDIT_PATIENT')` then finds your `CareMember` row for that patient. No row: 404. No permission: 403.

## Functions

| Function (parameters) | Purpose |
| --- | --- |
| `register({ email, password, fullName })` | Hashes the password, creates the user and a session |
| `login({ email, password })` | Checks the password and starts a session |
| `startSession(userId)` | Stores a token hash, returns the token |
| `findUserByToken(token)` | Returns the user, or `null` if missing or expired |
| `logout(token)` | Deletes that session |
| `validate(schema)` | Returns middleware that cleans `req.body` with Zod |
| `requirePermission(permission)` | Returns middleware for one permission |
| `listPatients(userId)` | Only patients you may view |
| `createPatient(userId, input)` | Patient, membership, consent and audit, all or nothing |
| `getPatient(id)`, `updatePatient(userId, id, input)` | Read and change one profile |
| `api(path, { method, body })` | The frontend's single request function |
| `useAuth()` | Gives any component `user`, `signIn`, `signOut` |

In Express 5, an error thrown inside an `async` handler goes to `errorHandler` automatically, so no `try/catch` is needed in routes.

## Still to do (step 2b)

Email verification and password reset (both required before invitations), and archiving a patient.
