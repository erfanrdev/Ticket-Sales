# Ticketban — Bus Ticket Sales Frontend

A React (Vite) frontend for the Express + MongoDB backend in the repository root.

## Running the app

```bash
# Terminal 1 — backend (requires MongoDB with a replicaSet)
npm install
npm start            # port 3000

# Terminal 2 — frontend
cd frontend
npm install
npm run dev          # port 5173
```

In dev mode, API requests are proxied by Vite to port 3000: `/trips`, `/auth`
and the admin API paths (`/admin/trips`, `/admin/add`). The frontend `/admin`
page is *not* proxied — it is the SPA dashboard route itself.

For deployment, set `VITE_API_BASE_URL` to the backend address
(e.g. `https://api.example.com`).

> **Demo mode:** if the backend is unreachable, the frontend automatically shows
> sample data (with a yellow banner at the top of the page) so the whole flow —
> search, seat selection, payment, admin login and adding/deleting trips — can be
> tested without a database. Demo login is `admin` / `admin123`.

## Tests

```bash
npm test                    # from the repo root: 90 backend tests
cd frontend && npm test     # 54 frontend tests
```

Tests use `node:test` and add no new dependencies. The backend tests run without
MongoDB (models are mocked), so `npm test` is always available.

## Pages

| Route | Description | Access |
|---|---|---|
| `/` | Trip search (origin, destination, Jalali date) and result list | Public |
| `/trip/:tripId` | Bus seat map, passenger details form (1 to 4 passengers) and payment | Public |
| `/payment-result` | Payment result and ticket receipt after returning from the Zarinpal gateway | Public |
| `/login` | Admin login | Public |
| `/admin` | Admin dashboard: statistics, trip list, add and delete trips | Authenticated admin only |

## Jalali date picker

Dates are chosen through a popup window (`src/components/JalaliDatePicker.jsx`)
instead of being typed into a text field, so a user never has to remember the
`1404/09/08` format. One control picks the year, the month and the day together:
month and year selects, a Saturday-first day grid, arrows to move between months,
and a clear button.

| Where | Field | Allowed range |
|---|---|---|
| `/` trip search | departure date | today → 12 months ahead; may stay empty to list every upcoming trip |
| `/trip/:tripId` passenger form | date of birth | `1300/01/01` → today |
| `/admin` add-trip form | departure date | today → 60 months ahead (the time remains a separate field) |

Days outside a range are rendered disabled and the month arrows stop at the
bounds, so an impossible date cannot be produced. The value stays the same
`jYYYY/jMM/jDD` string the app already used, so the API payloads, the backend
validators and the existing tests were not touched.

The calendar arithmetic lives in `src/utils/jalaliCalendar.js` — month lengths
including the leap-year Esfand, Tehran-based "today", parsing, clamping when a
31-day month shifts into a shorter one, and the day grid — and is covered by
`test/jalaliCalendar.test.js`.

The window behaves like a dialog: `role="dialog"` with `aria-modal`, Escape and a
click on the backdrop close it, and the page behind cannot scroll while it is
open. The overlay is listed in the print styles so a receipt never prints with
the picker still open.

## Admin panel

So that a single person can add trips, JWT authentication was added to the backend:

| Endpoint | Description | Auth |
|---|---|---|
| `POST /auth/login` | Log in with `{ username, password }` and receive a JWT | — |
| `GET /auth/me` | Validate the token stored in the browser | ✅ |
| `GET /admin/trips` | All trips with available/sold/locked seat counts | ✅ |
| `POST /admin/add` | Create a new trip | ✅ |
| `DELETE /admin/trips/:id` | Delete a trip and related records; with issued tickets only via `?force=true` | ✅ |
| `GET /health` | Service health and database connection status | — |

The token is sent in the `Authorization: Bearer <token>` header and stored in the
frontend's `localStorage` under the key `ticketban_token`. Tokens are valid for 7 days.

**Default admin:** the first time the backend starts, an admin is created automatically:

```
username: admin
password: admin123
```

In production, always change these via environment variables.

### Add-trip request body

```jsonc
{
  "origin": "تهران",                        // "Tehran"
  "destination": "مشهد",                    // "Mashhad"
  "busNumber": "ایران‌پیما ۴۵",              // "Iranpeyma 45"
  "busType": "VIP",                        // optional: "VIP" or "معمولی" (standard)
  "price": 850000,
  "totalSeats": 25,
  "departureShamsi": "1404/09/08 21:30"    // Iranian wall-clock time
}
```

`departureTime` in ISO8601 format is also accepted for backwards compatibility
with older clients. **`departureShamsi` is preferred**, because the server (not
the administrator's browser) resolves it against the Iranian timezone — so trips
are stored correctly even when added from outside Iran.

## Backend environment variables

| Variable | Default | Purpose |
|---|---|---|
| `MONGO_URI` | `mongodb://localhost/trip?replicaSet=rs0` | MongoDB connection (must be a replicaSet) |
| `PORT` | `3000` | Backend port |
| `APP_TIMEZONE` | `Asia/Tehran` | Basis for Jalali date conversion and departure times |
| `JWT_SECRET` | `dev-secret-change-me` | Admin token signing key — must be changed in production |
| `JWT_EXPIRES_IN` | `7d` | Token lifetime |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | `admin` / `admin123` | Seeded default admin |
| `ZARINPAL_MERCHANT_ID` | 36-character sample | Zarinpal merchant ID |
| `ZARINPAL_SANDBOX` | `true` | Set to `false` for the live gateway |
| `PAYMENT_RESULT_PAGE_URL` | `http://localhost:5173` | Frontend base URL; the receipt page is `<base>/payment-result` |
| `PAYMENT_CALLBACK_URL` | `${PAYMENT_RESULT_PAGE_URL}/payment-result` | Zarinpal return URL, overrides the derived default |
| `CORS_ORIGIN` | all allowed | Comma-separated list of allowed origins |
| `LOGIN_RATE_MAX` | `5` | Max failed login attempts per window |
| `LOGIN_RATE_WINDOW_MS` | `900000` | Rate-limit window length (15 minutes) |
| `TRUST_PROXY` | unset | Set to `true` or a hop count behind a reverse proxy |

## Configuring the payment gateway

After payment, Zarinpal returns the user to the `CallbackURL`. By default this is
the frontend receipt page (`http://localhost:5173/payment-result`), so no extra
configuration is needed in development. For a deployed setup:

```bash
PAYMENT_RESULT_PAGE_URL=https://ticketban.example.com npm start
```

For real payments:

```bash
ZARINPAL_MERCHANT_ID='your-36-character-id' ZARINPAL_SANDBOX=false npm start
```

## The payment result page

`/payment-result?Authority=...&Status=...` is the gateway's landing page. The
backend returns several different outcomes for this endpoint, and the page maps
each one to its own tone, message and actions (`src/utils/paymentResult.js`,
covered by unit tests):

| Backend response | Page state | Refund hint | Retry |
|---|---|---|---|
| `200` | Success — full receipt | no | no |
| `Status !== OK` | Cancelled by the user at the gateway | no | no |
| `402` | Payment rejected by the gateway | **yes** | no |
| `404` | Reservation not found | no | no |
| `200` + `alreadyConfirmed` | Repeat verification — the same receipt again | no | no |
| `409` | Reservation cancelled or expired | no | no |
| `410` | Payment window expired | **yes** | no |
| `503` | Gateway unavailable | **yes** | **yes** |
| `500` / unknown | Processing error | **yes** | **yes** |

Three details worth noting:

- The refund hint ("money is returned within 72 hours") is shown **only** when the
  user actually reached the gateway and money may have moved. Someone who cancelled
  at the gateway is told plainly that nothing was charged, instead of being warned
  about a refund they never needed.
- A retry is offered only while the reservation is still `PENDING` (503/500).
  After a `402` the reservation is already `CANCELLED`, so retrying would be
  pointless and is not offered.
- Verification is **idempotent**. Repeating the request for an already-confirmed
  reservation returns the same receipt (`200` with `alreadyConfirmed: true`)
  instead of an error, and issues no extra tickets. This matters because the page
  can legitimately be requested more than once: a browser refresh, the back
  button, or React 18 `StrictMode`, which deliberately runs effects twice in
  development. The frontend additionally de-duplicates concurrent calls for the
  same `Authority` (`src/utils/singleFlight.js`) so only one request is sent.

The receipt lists the route, departure time, bus, each seat with its passenger
(name, national code, gender), the total amount, the buyer's phone number and the
tracking code, and can be printed — print styles hide the header, banner and
buttons so only the ticket is printed.

If the backend is unreachable, demo mode accepts any Zarinpal-shaped `Authority`
(starting with `A` for live or `S` for sandbox) together with `Status=OK`, so this
page can be previewed offline.

## Backend changes (for frontend compatibility and bug fixes)

1. **CORS** was added to `app.js` so the browser can call the API from a
   different port.
2. The reservation method (`POST /trips`) now returns JSON containing
   `paymentUrl` when the `Accept: application/json` header is sent, instead of
   redirecting directly, so the SPA can send the user to the gateway itself. The
   previous behaviour is preserved for ordinary requests.
3. An incorrect validator on `GET /trips/checkPayment` was removed (the Zarinpal
   callback has no body and always received a 422).
4. The `http:http://` typo in `CallbackURL` was fixed and the value is now read
   from `PAYMENT_CALLBACK_URL`.
5. A `start` script was added to the backend's `package.json`.
6. **JWT authentication for the admin area:** the `Admin` model, the `protect`
   middleware, the `/auth` router and automatic seeding of a default admin
   (`utils/seedAdmin.js`). All `/admin` routes are protected.
7. The `GET /admin/trips` and `DELETE /admin/trips/:id` endpoints were added.
8. The successful `checkPayment` response returns a trip summary, seats, amount
   and buyer phone number so the result page can show a full receipt.
9. **Date/time logic was rewritten** (`utils/dateHelper.js`) to work against
   `Asia/Tehran`; previously departure times were displayed 3:30 hours off and
   the date search filter leaked into the next day until 03:29.
10. **A global error handler and JSON 404** were added; unknown paths no longer
    return HTML.
