const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

const app = require("../app");
const Trip = require("../models/trip");
const Ticket = require("../models/ticket");
const Reservation = require("../models/reservation");
const { JWT_SECRET } = require("../utils/jwtConfig");

const TRIP_ID = "507f1f77bcf86cd799439011";

const startServer = () =>
  new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });

const stopServer = (server) => new Promise((resolve) => server.close(resolve));

const url = (server, path) => `http://127.0.0.1:${server.address().port}${path}`;

const token = () =>
  jwt.sign({ id: "admin-id", username: "admin" }, JWT_SECRET, {
    expiresIn: "1h",
  });

const authHeaders = () => ({ Authorization: `Bearer ${token()}` });

// ---------- Deleting a trip ----------

test("DELETE با شناسه نامعتبر 400 می‌دهد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(url(server, "/admin/trips/not-a-mongo-id"), {
    method: "DELETE",
    headers: authHeaders(),
  });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.match(body.message, /شناسه سفر معتبر نیست/);
});

test("DELETE سفر موجود نیست 404 می‌دهد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  t.mock.method(Trip, "findById", () => Promise.resolve(null));

  const res = await fetch(url(server, `/admin/trips/${TRIP_ID}`), {
    method: "DELETE",
    headers: authHeaders(),
  });

  assert.equal(res.status, 404);
});

test("DELETE سفر با بلیط صادرشده و بدون force رد می‌شود (محافظ داده)", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  t.mock.method(Trip, "findById", () =>
    Promise.resolve({ _id: TRIP_ID, origin: "تهران", destination: "مشهد" }),
  );
  t.mock.method(Ticket, "countDocuments", () => Promise.resolve(7));

  let tripDeleted = false;
  t.mock.method(Trip, "deleteOne", () => {
    tripDeleted = true;
    return Promise.resolve({ deletedCount: 1 });
  });

  const res = await fetch(url(server, `/admin/trips/${TRIP_ID}`), {
    method: "DELETE",
    headers: authHeaders(),
  });
  const body = await res.json();

  assert.equal(res.status, 409);
  assert.equal(body.success, false);
  assert.equal(body.data.issuedTickets, 7);
  assert.equal(body.data.requiresForce, true);
  assert.match(body.message, /بلیط صادرشده/);
  assert.equal(tripDeleted, false, "سفر نباید حذف می‌شد");
});

test("DELETE با force=true حتی با بلیط صادرشده حذف می‌کند", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  t.mock.method(Trip, "findById", () =>
    Promise.resolve({ _id: TRIP_ID, origin: "تهران", destination: "مشهد" }),
  );
  t.mock.method(Ticket, "countDocuments", () => Promise.resolve(7));

  let tripDeleted = false;
  let ticketsDeleted = false;
  let reservationsDeleted = false;

  t.mock.method(Trip, "deleteOne", () => {
    tripDeleted = true;
    return Promise.resolve({ deletedCount: 1 });
  });
  t.mock.method(Ticket, "deleteMany", () => {
    ticketsDeleted = true;
    return Promise.resolve({ deletedCount: 7 });
  });
  t.mock.method(Reservation, "deleteMany", () => {
    reservationsDeleted = true;
    return Promise.resolve({ deletedCount: 3 });
  });

  const res = await fetch(url(server, `/admin/trips/${TRIP_ID}?force=true`), {
    method: "DELETE",
    headers: authHeaders(),
  });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.match(body.message, /۷|7/);
  assert.equal(tripDeleted, true);
  assert.equal(ticketsDeleted, true, "بلیط‌های مرتبط باید پاک می‌شدند");
  assert.equal(reservationsDeleted, true, "رزروهای مرتبط باید پاک می‌شدند");
});

test("DELETE سفر بدون بلیط صادرشده بی‌نیاز به force حذف می‌شود", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  t.mock.method(Trip, "findById", () => Promise.resolve({ _id: TRIP_ID }));
  t.mock.method(Ticket, "countDocuments", () => Promise.resolve(0));
  t.mock.method(Trip, "deleteOne", () => Promise.resolve({ deletedCount: 1 }));
  t.mock.method(Ticket, "deleteMany", () => Promise.resolve({ deletedCount: 0 }));
  t.mock.method(Reservation, "deleteMany", () =>
    Promise.resolve({ deletedCount: 0 }),
  );

  const res = await fetch(url(server, `/admin/trips/${TRIP_ID}`), {
    method: "DELETE",
    headers: authHeaders(),
  });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.message, "سفر حذف شد.");
});

// ---------- Adding a trip ----------

const futureShamsi = () => {
  const moment = require("moment-jalaali");
  const [gy, gm, gd] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date(Date.now() + 2 * 24 * 3600 * 1000))
    .split(", ")[0]
    .split("-")
    .map(Number);

  return `${moment({ year: gy, month: gm - 1, day: gd }).format("jYYYY/jMM/jDD")} 21:30`;
};

const addTripBody = (overrides = {}) => ({
  origin: "تهران",
  destination: "مشهد",
  busNumber: "ایران‌پیما ۴۵",
  busType: "VIP",
  price: 850000,
  totalSeats: 25,
  departureShamsi: futureShamsi(),
  ...overrides,
});

const mockTripCreate = (t, capture) => {
  t.mock.method(Trip, "create", (doc) => {
    if (capture) capture.doc = doc;
    const created = {
      ...doc,
      _id: TRIP_ID,
      toObject() {
        return { ...doc, _id: TRIP_ID };
      },
    };
    return Promise.resolve(created);
  });
};

test("POST /admin/add با departureShamsi سفر می‌سازد و 201 می‌دهد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const capture = {};
  mockTripCreate(t, capture);

  const res = await fetch(url(server, "/admin/add"), {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(addTripBody()),
  });
  const body = await res.json();

  assert.equal(res.status, 201);
  assert.equal(body.success, true);
  assert.equal(body.data.availableSeats, 25);
  assert.equal(body.data.bookedSeats, 0);
  assert.match(body.data.departureTimeShamsi, /^\d{4}\/\d{2}\/\d{2} 21:30:00$/);

  // The stored time must equal 21:30 in Tehran, not in the server's timezone
  const stored = capture.doc.departureTime;
  const tehranWallClock = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(stored);
  assert.equal(tehranWallClock, "21:30");

  assert.equal(capture.doc.seats.length, 25);
  assert.equal(capture.doc.seats[0].seatNumber, 1);
  assert.equal(capture.doc.busType, "VIP");
});

test("POST /admin/add زمان گذشته را با 422 رد می‌کند", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  let created = false;
  t.mock.method(Trip, "create", () => {
    created = true;
    return Promise.resolve({});
  });

  const res = await fetch(url(server, "/admin/add"), {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(addTripBody({ departureShamsi: "1400/01/01 10:00" })),
  });
  const body = await res.json();

  assert.equal(res.status, 422);
  assert.equal(created, false);
  assert.ok(
    body.errors.some((e) => e.message.includes("گذشته")),
    JSON.stringify(body.errors),
  );
});

test("POST /admin/add بدون هیچ زمان حرکتی 422 می‌دهد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(url(server, "/admin/add"), {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(addTripBody({ departureShamsi: undefined })),
  });
  const body = await res.json();

  assert.equal(res.status, 422);
  assert.ok(body.errors.some((e) => e.message.includes("الزامی")));
});

test("POST /admin/add نوع اتوبوس نامعتبر را رد می‌کند", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(url(server, "/admin/add"), {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(addTripBody({ busType: "لوکس" })),
  });
  const body = await res.json();

  assert.equal(res.status, 422);
  assert.ok(body.errors.some((e) => e.message.includes("نوع اتوبوس")));
});

test("POST /admin/add نوع اتوبوس «معمولی» را می‌پذیرد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const capture = {};
  mockTripCreate(t, capture);

  const res = await fetch(url(server, "/admin/add"), {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(addTripBody({ busType: "معمولی" })),
  });

  assert.equal(res.status, 201);
  assert.equal(capture.doc.busType, "معمولی");
});

test("POST /admin/add خطای اعتبارسنجی mongoose را به 422 نگاشت می‌کند نه 500", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  t.mock.method(Trip, "create", () => {
    const err = new Error("اعتبارسنجی ناموفق");
    err.name = "ValidationError";
    err.errors = {
      price: { path: "price", message: "قیمت باید بزرگ‌تر از صفر باشد." },
    };
    return Promise.reject(err);
  });

  const res = await fetch(url(server, "/admin/add"), {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(addTripBody()),
  });
  const body = await res.json();

  assert.equal(res.status, 422);
  assert.equal(body.errors[0].field, "price");
});
