# Technical Debt & Architectural Issues

This document lists the technical debt, missing implementations, and architectural inconsistencies identified during the codebase audit. Items 1, 2, and 8 were narrowed in the service-wiring pass. The services were not replaced.

## Critical Issues

### 1. Password change is still not account recovery
- **Was:** `POST /api/v1/auth/reset-password` set a new password from the email alone.
- **Now:** The handler requires `current_password`, checks it with bcrypt, and returns `401 Invalid credentials` for both an unknown email and a wrong password. Sessions for that user are cleared only after a successful change.
- **Still open:** Delivery uses SMTP. Compose points that at Mailpit (`http://127.0.0.1:8025`) unless `SMTP_HOST` is a real provider. The code is never returned in the HTTP body.

### 2. Globe no longer renders the mock catalog
- **Was:** `App.tsx` rendered `mockEvents` and never called a service.
- **Now:** The feed, rings, labels, ticker, and side counts come from `GET /api/v1/threats` on the existing news-service. Selecting a country also calls `GET /api/v1/countries` and the metrics panel calls `GET /api/v1/analytics/global`. `src/lib/data.ts` still contains sample rows, but the dashboard does not use them.
- **Still open:** Polygon names and source country strings can still miss. The AI button only runs when ai-service and Celery are up.

### 3. Services are not health-only anymore
- **Was:** Docs treated news, country, and analytics as `/health` stubs.
- **Now:** news-service ingests USGS, GDELT, NASA EONET, and GDACS into `threat_events` and lists them. Country-service seeds the open mledoze/countries dataset. Analytics rolls those events into `country_metrics`.
- **Still open:** ReliefWeb stays unregistered until `RELIEFWEB_API_URL` is set. GDELT's document API still has no coordinates. A second connector reads the GKG export and keeps only city-level points (location type 3 or 4). Country centroids in that file are skipped. The public geo API still returns 404.

## High Issues

### 4. AI analysis is not on the globe path
- **Now:** A selected feed row can `POST /api/v1/analysis/analyze` and then `GET /api/v1/analysis/result/:id` on the existing ai-service. The panel shows queued, pending, offline, or the stored summary. It does not invent a second model.
- **Consequence:** If Celery or the Hugging Face models are not running, the button reports that the service did not accept the task.

### 5. Tests are partial
- **Description:** news-service has unit tests, including `TestThreatHandler_List`. There is still no cross-service or browser suite, and a machine without Go cannot run the handler test.

## Medium Issues

### 6. Role check is limited to the user list
- **Now:** `RequireRole` sits on `GET /api/v1/auth/admin/users`. Country, analytics, AI analyze/result, and `POST /api/v1/news` also require a bearer token whose session still exists in Redis DB 1. `GET /api/v1/threats` stays public so the globe can load.
- **Still open:** Other news reads are still public. A logged-out token is rejected only when the Redis session is gone.

### 7. Unused Dependencies
- **Description:** The frontend `package.json` includes `express` and `dotenv`, which are unused in a Vite-based SPA deployed via Nginx.

### 8. Schema init only runs on a new Postgres volume
- **Was:** Auth, threat, entity, country, and analytics SQL files existed, but compose did not apply them.
- **Now:** Compose still mounts `01` through `06` for a new volume. news-service, country-service, and analytics-service also run `CREATE TABLE IF NOT EXISTS` on startup, and country-service seeds countries when the table is empty.
- **Still open:** Auth tables are still init-script only. An old volume that never created `users` still needs the Postgres entrypoint, or a manual apply of the auth migration.

## Informational Issues

### 9. Misaligned Responsibilities
- **Description:** The `shared-packages` architecture in Go is a known anti-pattern for microservices if it creates tight coupling. Currently, it is only used by the `auth-service`, but scaling this to other services may introduce versioning headaches.
- **Description:** Threat severity shown in the UI is a display threshold on confidence and severity fields already stored by news-service, not a new scoring service.
