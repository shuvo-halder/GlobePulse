# GlobePulse AI

## Overview
GlobePulse AI is a global threat intelligence platform. The React dashboard and the existing microservices stay in place: the globe reads geolocated rows from `news-service`, which already ingests USGS, GDELT, and ReliefWeb into Postgres. Auth, country, analytics, and the Python AI service keep their own processes and routes.

## Architecture
The project utilizes a hybrid microservices architecture orchestrated via Docker Compose.
- **Frontend:** React SPA (Vite), served by Nginx in compose
- **Backend:** Independent Go services, Python AI service, PostgreSQL, Redis, RabbitMQ

Nginx (and the Vite dev server) proxy the SPA to the service that already owns each prefix:

| Prefix | Service |
|---|---|
| `/api/v1/threats`, `/api/v1/news` | news-service `:8080` |
| `/api/v1/auth` | auth-service `:8081` |
| `/api/v1/countries` | country-service `:8082` |
| `/api/v1/analysis` | ai-service `:8083` |
| `/api/v1/analytics` | analytics-service `:8084` |

For an in-depth architectural breakdown, please read the [Master Architecture Document](docs/ARCHITECTURE.md).

## Tech Stack
| Domain | Technology |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, react-globe.gl, Recharts, Lucide |
| **Backend (Auth, News, Country, Analytics)** | Go 1.21, Gin |
| **Backend (AI)** | Python 3.11, FastAPI, Celery |
| **Database** | PostgreSQL 15 |
| **Caching/Session** | Redis 7 |
| **Messaging** | RabbitMQ 3 |

## Project Structure
A detailed breakdown of the codebase can be found in [Project Structure](docs/PROJECT_STRUCTURE.md).

## Main Modules
- **Frontend Dashboard:** 3D globe and feed backed by `GET /api/v1/threats`. Rows without coordinates are skipped. If news-service is down the feed shows offline instead of mock events.
- **News Service:** USGS M4.5+ day feed, GDELT documents, NASA EONET, and GDACS ingest into `threat_events`. GDELT GKG adds city coordinates from the published export and skips country-level centroids. ReliefWeb v1 is decommissioned and v2 needs an approved appname, so that connector stays off unless `RELIEFWEB_API_URL` is set. `GET /api/v1/threats` is public. `POST /api/v1/news` requires a signed-in session. `/api/v1/news` still reads `news_articles`.
- **Auth Service:** Registration, login, JWT/Redis sessions. Password change requires the current password. Forgotten-password recovery stores a one-time code in Redis and sends it through SMTP. Compose delivers that mail to Mailpit on [127.0.0.1:8025](http://127.0.0.1:8025) unless `SMTP_HOST` is set. `GET /api/v1/auth/admin/users` requires the admin role.
- **Country Service:** Seeds countries from the open [mledoze/countries](https://github.com/mledoze/countries) dataset when the table is empty, then fills population from the World Bank `SP.POP.TOTL` indicator when that feed is reachable. Its routes require the auth-service bearer token.
- **Analytics Service:** Existing metrics routes, now behind the auth-service session. A rollup copies the last 14 days of `threat_events` into `country_metrics` and updates `countries.risk_score`.
- **AI Service:** The globe can submit the selected event to the existing `POST /api/v1/analysis/analyze` route and read `GET /api/v1/analysis/result/:id` after sign-in. Both routes check the auth JWT and Redis session. Celery and the open Hugging Face models still have to be running.

## Requirements
To run this project locally, you need:
- Docker and Docker Compose (v2)
- Node.js (v20+)
- Go (1.25+) (for local backend development)

## Installation & Development
1. **Clone the repository:**
   ```bash
   git clone <repo-url>
   cd globepulse
   ```
2. **Install frontend dependencies:**
   ```bash
   npm install
   ```
3. **Start the stack, then the Vite dev server.** Vite proxies `/api/v1/*` to the compose ports on `127.0.0.1`.
   ```bash
   docker compose up -d
   npm run dev
   ```

## Environment Configuration
Copy `.env.example` to `.env` if needed by the frontend. The backend environment variables are injected automatically via `docker-compose.yml`. No secrets should be committed to version control. Read more in [Configuration](docs/CONFIGURATION.md).

## Database Setup
The PostgreSQL service mounts the existing `*.up.sql` files into `docker-entrypoint-initdb.d`. Postgres runs those scripts only when the data volume is empty.

If `globepulse_pgdata` already exists, recreate that volume before expecting `threat_events` (and the auth, country, and analytics tables) to appear:

```bash
docker compose down
docker volume rm globepulse_pgdata
docker compose up -d
```

`news_articles` is created by `000003_create_news_articles.up.sql` and again, idempotently, when news-service starts. The globe still reads `threat_events`, not articles.

news-service also creates its threat tables on startup if they are missing. country-service creates `countries` and fills it. analytics-service creates its metrics tables and rolls threat rows up. An existing volume does not need to be deleted for those three. Auth tables still come from the Postgres init scripts.

## Build
To build the frontend statically:
```bash
npm run build
```

## Deployment
The entire stack can be launched using Docker Compose. A helper script is provided:
```bash
./recreate.sh
```
This builds the service images, starts PostgreSQL, Redis, RabbitMQ, the Go and Python services, and serves the frontend via Nginx. The frontend container waits until auth, news, country, and analytics are healthy. Host port is `127.0.0.1:3100`.

For architectural details, please see [Deployment Architecture](docs/DEPLOYMENT.md).

## API
Endpoint notes are in [API.md](docs/API.md). New public read for the globe: `GET /api/v1/threats`.

## Authentication
Authentication uses bcrypt-hashed passwords and stateless JWTs paired with stateful Redis sessions. `POST /api/v1/auth/reset-password` now requires `current_password` and returns 401 without revealing whether the email exists. Read the deep dive in [Authentication & Authorization](docs/AUTHENTICATION_AUTHORIZATION.md).

## Documentation
All reverse-engineered architecture documentation is available in the `docs/` directory:
- [Documentation Index](docs/README.md)

## Testing
`news-service` includes a handler test for `GET /api/v1/threats`. Go is required to run `go test ./...` inside `services/news-service`. This environment note does not claim those tests were executed here if the toolchain is absent.

## Troubleshooting
- **Frontend feed says offline:** news-service or its proxy is down, or Postgres has no `threat_events` table because the volume predates the init mounts.
- **Empty globe with a healthy service:** ingestion has not stored coordinates yet, or the search filter excluded every row.
- **Celery worker idle:** `ai-service` still owns analysis. This change does not add a new task producer.
