# Phase 1: foundation

Goal: React → Express → Prisma → MySQL, all talking.

## Setup

Needs Node.js 24 LTS (22.18+ works) and MySQL 8.

**1. Create the database.** In the MySQL shell, as root:

```sql
CREATE DATABASE medicare;
CREATE USER 'medicare'@'localhost' IDENTIFIED BY 'change_me';
GRANT ALL ON *.* TO 'medicare'@'localhost';  -- local development only
```

The wide grant lets Prisma create its temporary "shadow" database during migrations. Never do this in production.

**2. Backend** (from `medicare-ai/backend`):

```bash
npm ci
cp .env.example .env        # Windows: copy .env.example .env
npm run db:migrate -- --name init
npm run db:generate
npm run dev
```

If you change the password in step 1, change it in `.env` too.

**3. Frontend** (second terminal, from `medicare-ai/frontend`):

```bash
npm ci
npm run dev
```

## Test it

1. Open the address Vite prints (normally http://localhost:5173). Both rows say **Connected**.
2. In Postman or a browser: `GET http://localhost:4000/api/health` returns `{"api":"up","database":"up"}`.
3. Stop MySQL and press **Check again**. After a short wait, Database says **Not connected**.
4. From `backend`, run `npm test` (MySQL running).

## How one health check travels

`SystemStatus` → `useHealth` → `apiGet('/health')` → Vite proxy → `app.js` → `health.routes` → `getHealth` → `checkDatabase` → Prisma → `SELECT 1` → MySQL, then the answer returns the same way.

## Backend files

| File | What it does |
| --- | --- |
| `package.json` | Dependencies and commands. `"type": "module"` enables `import` |
| `.env` | Secrets and settings; never committed |
| `prisma.config.js` | Tells the Prisma command line where the schema and database are |
| `prisma/schema.prisma` | Tables as models |
| `src/config/env.js` | `schema.parse` checks environment variables and converts `PORT` to a number |
| `src/lib/prisma.js` | Splits the database URL into parts and creates one shared client |
| `modules/health/health.routes.js` | Connects `GET /` under `/api/health` to the controller |
| `health.controller.js` | `getHealth(req, res)`: `req` is the request, `res` sends the reply (200 or 503) |
| `health.service.js` | `checkDatabase()` returns `true` or `false` |
| `middleware/errors.js` | `notFound(req, res)` for unknown URLs; `errorHandler(error, req, res, next)` hides internal details |
| `src/app.js` | Builds the Express app: middleware runs top to bottom |
| `src/server.js` | Starts listening; `shutdown()` closes the server and database cleanly |
| `tests/health.test.js` | Starts the app on a free port and calls it |

`app.js` and `server.js` are separate so tests can use the app without starting the real server.

## Frontend files

| File | What it does |
| --- | --- |
| `vite.config.js` | React support and the `/api` proxy |
| `index.html`, `src/main.jsx` | The empty page, and where React mounts into it |
| `App.jsx` | Maps URLs to screens |
| `layouts/AppLayout.jsx` | Shared header; `<Outlet />` is where the current page appears |
| `api/client.js` | `apiGet(path)` calls the backend and throws on failure |
| `features/system/useHealth.js` | Holds the status; `check()` refreshes it; `useEffect` runs it on first show |
| `features/system/SystemStatus.jsx` | The page |
| `components/ui/Card.jsx` | `children`: what goes inside the box |
| `components/ui/Button.jsx` | `children`: label; `...props`: passed to `<button>`, such as `onClick` |
| `components/ui/StatusRow.jsx` | `label`: name; `state`: `up`, `down` or `checking` |
| `styles/global.css` | Colour variables and base styles |

## Why these packages

`express` handles HTTP, `helmet` sets security headers, `zod` validates input, `dotenv` reads `.env`, `prisma` and `@prisma/client` manage the database, `@prisma/adapter-mariadb` connects Prisma to MySQL, and `react-router` handles page addresses.

The schema uses the `prisma-client-js` generator because this project is JavaScript; the newer `prisma-client` generator writes TypeScript.
