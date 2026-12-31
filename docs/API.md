# API Documentation

Routes stay on the service that already implements them. In Docker, Nginx exposes them on the frontend origin. `npm run dev` proxies the same prefixes to `127.0.0.1`.

## Auth Service (`:8081`)

### 1. Register User
- **Method:** `POST`
- **Endpoint:** `/api/v1/auth/register`
- **Auth Required:** Public
- **Purpose:** Create a new user account.
- **Request Body (JSON):**
  - `email` (string, required): User's email address.
  - `password` (string, required): User's password (min 6 chars).
  - `first_name` (string, required): User's first name.
  - `last_name` (string, required): User's last name.
- **Success Response:** `201 Created` returning the user object.
- **Error Responses:** `400 Bad Request` (validation failed), `500 Internal Server Error`.

### 2. Login
- **Method:** `POST`
- **Endpoint:** `/api/v1/auth/login`
- **Auth Required:** Public
- **Purpose:** Authenticate a user and generate a session token.
- **Request Body (JSON):**
  - `email` (string, required): User's email address.
  - `password` (string, required): User's password.
- **Success Response:** `200 OK`
  ```json
  {
    "token": "eyJhbG...",
    "session_id": "uuid-string"
  }
  ```
- **Error Responses:** `400 Bad Request` (validation failed), `401 Unauthorized` (invalid credentials).

### 3. Change Password
- **Method:** `POST`
- **Endpoint:** `/api/v1/auth/reset-password`
- **Auth Required:** Public, but the current password is required
- **Purpose:** Replace a password only when the caller knows the current one. Unknown email and a wrong current password both return the same 401.
- **Request Body (JSON):**
  - `email` (string, required): User's email.
  - `current_password` (string, required): Password already stored for that user.
  - `new_password` (string, required): Replacement password (min 8 chars).
- **Success Response:** `200 OK` `{ "message": "Password reset successfully" }`
- **Error Responses:** `400 Bad Request` (validation), `401 Unauthorized` (`Invalid credentials`), `500 Internal Server Error`.
- Knowing the current password is still the signed-in change path.

### 3a. Start password recovery
- **Method:** `POST`
- **Endpoint:** `/api/v1/auth/forgot-password`
- **Request Body:** `email`
- **Success Response:** `200 OK`. The message is the same when the email is unknown. A code is stored in Redis for 15 minutes and mailed only when `SMTP_HOST` is set. The code is not in the response.

### 3b. Finish password recovery
- **Method:** `POST`
- **Endpoint:** `/api/v1/auth/recover`
- **Request Body:** `email`, `reset_code`, `new_password` (min 8)
- **Success Response:** `200 OK`
- **Error Responses:** `400`, `401 Invalid credentials` for a bad or expired code.

### 3c. List users
- **Method:** `GET`
- **Endpoint:** `/api/v1/auth/admin/users`
- **Auth Required:** Bearer token whose role is `admin`
- **Success Response:** `200 OK` `{ "data": [...] }` without password hashes
- **Error Responses:** `401`, `403 forbidden`

### 4. Get Profile
- **Method:** `GET`
- **Endpoint:** `/api/v1/auth/profile`
- **Auth Required:** Yes (Bearer Token)
- **Purpose:** Retrieve the currently authenticated user's profile.
- **Headers:** `Authorization: Bearer <token>`
- **Success Response:** `200 OK` returning the user object.
- **Error Responses:** `401 Unauthorized`, `404 Not Found`.

### 5. Logout
- **Method:** `POST`
- **Endpoint:** `/api/v1/auth/logout`
- **Auth Required:** Yes (Bearer Token)
- **Purpose:** Invalidate the current session.
- **Headers:** `Authorization: Bearer <token>`
- **Success Response:** `200 OK`
- **Error Responses:** `401 Unauthorized`, `500 Internal Server Error`.

---

## News Service (`:8080`)

### List threat events
- **Method:** `GET`
- **Endpoint:** `/api/v1/threats`
- **Auth Required:** Public
- **Purpose:** Read `threat_events` written by USGS (M4.5+ past day), GDELT, NASA EONET, and GDACS. ReliefWeb remains in the scheduler, but v1 is decommissioned upstream. Rows are not invented coordinates: a place string can set the country name, and only the source's own lat/lng is stored. This feed does not read `news_articles`.
- **Query:**
  - `limit` (default 50, max 200)
  - `offset` (default 0)
  - `event_type` (matches `event_type` or `category`)
  - `query` (case-insensitive match on title, country, or location)
- **Success Response:** `200 OK`
  ```json
  {
    "data": [
      {
        "id": "uuid",
        "title": "M 4.7 - Greece",
        "description": "",
        "event_type": "earthquake",
        "category": "",
        "severity": "moderate",
        "confidence": 0,
        "occurred_at": "2026-12-31T12:00:00Z",
        "latitude": 37.79,
        "longitude": 19.78,
        "country": "Greece",
        "location_details": "",
        "status": "active"
      }
    ],
    "meta": { "limit": 50, "offset": 0 }
  }
  ```
- **Error Responses:** `500` when the database is not configured or the query fails.

### News articles
- **GET** `/api/v1/news` and **GET** `/api/v1/news/:id` read `news_articles`.
- **POST** `/api/v1/news` creates an article.
- Those rows are not the globe source. Their table is not part of the Postgres init mounts.

## Country Service (`:8082`)
- **GET** `/api/v1/countries`
- **GET** `/api/v1/countries/:code`
- **GET** `/api/v1/countries/rankings/:criteria`

## Analytics Service (`:8084`)
- **GET** `/api/v1/analytics/country/:code`
- **GET** `/api/v1/analytics/global`
- **GET** `/api/v1/analytics/heatmap`

## AI Service (`:8083`)
- **POST** `/api/v1/analysis/analyze`
- **GET** `/api/v1/analysis/result/{news_id}`

## Health Endpoints

| Service | Endpoint | Port |
|---|---|---|
| News | `GET /health` | `8080` |
| Auth | `GET /health` | `8081` |
| Country | `GET /health` | `8082` |
| AI | `GET /health` | `8083` |
| Analytics | `GET /health` | `8084` |
| Frontend Nginx | `GET /health` | `80` inside the frontend container |
