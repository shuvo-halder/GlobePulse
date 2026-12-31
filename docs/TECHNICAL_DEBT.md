# Technical Debt & Architectural Issues

This document lists the technical debt, missing implementations, and architectural inconsistencies identified during the codebase audit. Items 1, 2, and 8 were narrowed in the service-wiring pass. The services were not replaced.

## Critical Issues

### 1. Password change is still not account recovery
- **Was:** `POST /api/v1/auth/reset-password` set a new password from the email alone.
- **Now:** The handler requires `current_password`, checks it with bcrypt, and returns `401 Invalid credentials` for both an unknown email and a wrong password. Sessions for that user are cleared only after a successful change.
- **Still open:** There is no email or OTP recovery path. The route remains public and identifies the account by email plus the current password.

### 2. Globe no longer renders the mock catalog
- **Was:** `App.tsx` rendered `mockEvents` and never called a service.
- **Now:** The feed, rings, labels, ticker, and side counts come from `GET /api/v1/threats` on the existing news-service. `src/lib/data.ts` still contains sample rows, but the dashboard does not use them. Offline and empty states stay empty.
- **Still open:** The country polygon click matches source country strings loosely. The right-hand panel does not call `ai-service`.

### 3. Services are not health-only anymore
- **Was:** Docs treated news, country, and analytics as `/health` stubs.
- **Now:** news-service ingests into `threat_events` and lists them. Country and analytics already expose their `/api/v1/countries` and `/api/v1/analytics` routes. Those routes were not moved.
- **Still open:** `GET /api/v1/news` reads `news_articles`, which is a different table from `threat_events` and is not created by the compose init mounts.

## High Issues

### 4. AI analysis is not on the globe path
- **Description:** `ai-service` still owns `POST /api/v1/analysis/analyze` and the Celery worker. The dashboard does not submit those tasks and does not add a second model client.
- **Consequence:** A country selection summarizes rows already returned by news-service. It is not a model assessment.

### 5. Tests are partial
- **Description:** news-service has unit tests, including `TestThreatHandler_List`. There is still no cross-service or browser suite, and a machine without Go cannot run the handler test.

## Medium Issues

### 6. Unenforced RBAC (Role-Based Access Control)
- **Description:** While a `role` field exists in the DB and JWT, there is no middleware actually checking these roles to restrict access to endpoints.

### 7. Unused Dependencies
- **Description:** The frontend `package.json` includes `express` and `dotenv`, which are unused in a Vite-based SPA deployed via Nginx.

### 8. Schema init only runs on a new Postgres volume
- **Was:** Auth, threat, entity, country, and analytics SQL files existed, but compose did not apply them.
- **Now:** Those `*.up.sql` files are mounted into `docker-entrypoint-initdb.d` in filename order `01` through `05`.
- **Still open:** An existing `globepulse_pgdata` volume will not re-run init. Drop the volume to apply them. `news_articles` is still unmigrated.

## Informational Issues

### 9. Misaligned Responsibilities
- **Description:** The `shared-packages` architecture in Go is a known anti-pattern for microservices if it creates tight coupling. Currently, it is only used by the `auth-service`, but scaling this to other services may introduce versioning headaches.
- **Description:** Threat severity shown in the UI is a display threshold on confidence and severity fields already stored by news-service, not a new scoring service.
