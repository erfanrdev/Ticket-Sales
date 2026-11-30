# Ticketban — Bus Ticket Sales System



![Ticket Sales](images/ticket.png)
![seats](images/seats.png)
![admin page](images/admin page.png)

An Express + MongoDB backend with a React (Vite) frontend, covering the full
ticket-purchase flow and an admin panel for managing trips, secured with JWT
authentication. The user interface is Persian and right-to-left.

## Project layout

```
app.js                       Backend entry point (Express)
controllers/                 Trip, payment, admin and auth logic
routers/                     /trips, /admin and /auth routes
models/                      Trip, Reservation, Ticket, Admin
middleware/auth.js           JWT protection for admin routes
middleware/rateLimit.js      Brute-force protection for login
utils/                       Jalali dates, validation, Zarinpal, reservation expiry
test/                        Backend tests (node:test)
frontend/                    React application
  src/pages/                 Home, trip, payment result, login, admin dashboard
  src/components/            Search form, seat map, passenger form, add-trip form
  src/api/client.js          API client with demo-mode fallback
  test/                      Frontend tests
```

## Running the app

```bash
# Backend (requires MongoDB with a replicaSet)
npm install
npm start                     # port 3000

# Frontend
cd frontend && npm install && npm run dev    # port 5173
```

> The backend requires a **replicaSet** because reservations use multi-document
> transactions: `mongodb://localhost/trip?replicaSet=rs0`

## Tests

```bash
npm test                      # 90 backend tests
cd frontend && npm test       # 54 frontend tests
```

Tests are written with `node:test` and run **without MongoDB** (models are
mocked), so they work in any environment. Coverage includes Jalali date logic,
validators, the auth middleware, admin route protection, the seat reservation
flow and the payment verification flow.

Key tests directly guard the critical bugs that were fixed, and are written so
that reintroducing the bug makes them fail:

- A failed gateway payment must not issue tickets (`test/checkPayment.test.js`)
- The HTTP response is sent outside the transaction; the transaction function
  runs twice, yet the gateway must be called exactly once
  (`test/reservation.test.js`)
- Re-verifying an already-confirmed reservation returns the receipt again and
  issues no extra ticket, without calling the gateway a second time
  (`test/checkPayment.test.js`)
- A trip with issued tickets is not deleted unless `?force=true` is passed
  (`test/adminTrips.test.js`)

The frontend equivalents guard the receipt page: the refund hint must not appear
for a user who cancelled at the gateway, and concurrent verification calls must
collapse into a single request (`frontend/test/paymentResult.test.js`,
`frontend/test/singleFlight.test.js`).

## Demo mode

If the backend is unreachable, the frontend automatically falls back to sample
data so the whole flow stays testable: search, seat selection, reservation,
simulated payment, admin login and adding/deleting trips. Demo login is
`admin` / `admin123`.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `MONGO_URI` | `mongodb://localhost/trip?replicaSet=rs0` | Database connection |
| `PORT` | `3000` | Backend port |
| `APP_TIMEZONE` | `Asia/Tehran` | Basis for Jalali dates and departure times |
| `JWT_SECRET` | `dev-secret-change-me` | Token signing key — change in production |
| `JWT_EXPIRES_IN` | `7d` | Token lifetime |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | `admin` / `admin123` | Seeded default admin |
| `ZARINPAL_MERCHANT_ID` | sample value | Zarinpal merchant ID |
| `ZARINPAL_SANDBOX` | `true` | Set to `false` for the live gateway |
| `PAYMENT_RESULT_PAGE_URL` | `http://localhost:5173` | Frontend base URL; the receipt page is `<base>/payment-result` |
| `PAYMENT_CALLBACK_URL` | `${PAYMENT_RESULT_PAGE_URL}/payment-result` | Gateway return URL, overrides the derived default |
| `CORS_ORIGIN` | all allowed | Allowed origins, comma-separated |
| `LOGIN_RATE_MAX` | `5` | Max failed login attempts per window |
| `LOGIN_RATE_WINDOW_MS` | `900000` | Rate-limit window length (15 minutes) |
| `TRUST_PROXY` | unset | Set to `true` or a hop count behind a reverse proxy |

After paying, the gateway returns the user to the **frontend** receipt page, not
to the API. For a deployed setup point it at your real domain:

```bash
PAYMENT_RESULT_PAGE_URL=https://ticketban.example.com npm start
# or set the callback explicitly:
PAYMENT_CALLBACK_URL=https://ticketban.example.com/payment-result npm start
```

Opening the API URL directly in a browser (`GET /trips/checkPayment?Authority=...`)
is still safe: HTML requests are redirected to the receipt page instead of being
shown raw JSON, while the frontend's `Accept: application/json` calls keep
receiving JSON.

## API

| Method | Path | Description | Auth |
|---|---|---|---|
| `GET` | `/trips?origin=&destination=&date=` | Search trips (Jalali date, e.g. `1404/09/08`) | — |
| `POST` | `/trips?tripId=<id>` | Reserve seats and get the payment URL | — |
| `GET` | `/trips/checkPayment?Authority=&Status=` | Verify payment and issue tickets. Idempotent: repeating it for an already-confirmed reservation returns the same receipt (`200`, `alreadyConfirmed: true`) and issues no extra tickets | — |
| `POST` | `/auth/login` | Admin login, returns a JWT | — |
| `GET` | `/auth/me` | Validate the current token and return admin info | ✅ |
| `GET` | `/admin/trips` | All trips with seat statistics | ✅ |
| `POST` | `/admin/add` | Create a trip | ✅ |
| `DELETE` | `/admin/trips/:id` | Delete a trip and related records. If it has issued tickets, this is rejected with 409 unless `?force=true` is passed | ✅ |
| `GET` | `/health` | Service health and database status | — |

Business rules: at most 4 passengers per reservation, duplicate seat numbers are
rejected, seats move through `available → locked → booked`, and an unpaid
reservation expires after 10 minutes, releasing its seats.

## Timezone and Jalali dates

All dates are stored in the database as real UTC instants and rendered according
to `APP_TIMEZONE` (default `Asia/Tehran`). When adding a trip, the frontend sends
the intended Iranian wall-clock time in `departureShamsi` rather than relying on
the browser's timezone, and the server performs the conversion — so the result
does not depend on where the administrator happens to be.

## Security notes

- Admin passwords are hashed with bcrypt and never stored in plain text.
- On a failed login, a bcrypt comparison against a dummy hash is still performed
  so response timing does not reveal whether the username exists.
- The JWT secret is defined in one place (`utils/jwtConfig.js`) so token issuing
  and verification cannot drift apart.
- User input is escaped before being placed in a `$regex` query.
- Passenger fields are sanitised before being stored (prevents mass assignment).
- Failed login attempts are rate limited (`middleware/rateLimit.js`) to prevent
  brute-force attacks. After 5 failed attempts the response is 429 with a
  `Retry-After` header, and a successful login resets the counter. The counter
  key is "IP + username" so that one person's typos behind a shared NAT do not
  lock everyone else out.
- In production, always set `JWT_SECRET`, `ADMIN_PASSWORD` and `CORS_ORIGIN`.

> **Deploying behind a reverse proxy:** set `TRUST_PROXY`. Without it, `req.ip`
> is the proxy's own address, so every user shares a single rate-limit bucket —
> a few failed attempts could then lock out login for the entire system (DoS).

> The rate limiter keeps its counters in the memory of the current process. If
> you run multiple backend instances, you need a shared store such as Redis for
> the counting to be shared.

Detailed frontend documentation is in [`frontend/README.md`](frontend/README.md).
