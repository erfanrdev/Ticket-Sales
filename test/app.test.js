const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

const app = require("../app");
const Trip = require("../models/trip");
const { JWT_SECRET } = require("../utils/jwtConfig");

// Start the app on a random port, without connecting to a database
const startServer = () =>
  new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });

const stopServer = (server) =>
  new Promise((resolve) => server.close(resolve));

const baseUrl = (server) => `http://127.0.0.1:${server.address().port}`;

const validToken = () =>
  jwt.sign({ id: "admin-id", username: "admin" }, JWT_SECRET, {
    expiresIn: "1h",
  });

test("GET /health بدون دیتابیس پاسخ JSON می‌دهد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(`${baseUrl(server)}/health`);
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.status, "ok");
  assert.equal(body.database, "disconnected");
});

test("مسیر ناشناخته JSON برمی‌گرداند نه HTML", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(`${baseUrl(server)}/does-not-exist`);
  const body = await res.json();

  assert.equal(res.status, 404);
  assert.equal(body.success, false);
  assert.match(res.headers.get("content-type"), /application\/json/);
});

test("بدنه JSON نامعتبر با 400 و پیام فارسی پاسخ می‌گیرد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(`${baseUrl(server)}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{ این json نیست",
  });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(body.success, false);
  assert.match(body.message, /JSON/);
});

test("POST /auth/login بدون نام کاربری و رمز، 400 می‌دهد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(`${baseUrl(server)}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.match(body.message, /الزامی/);
});

test("GET /admin/trips بدون توکن 401 می‌دهد (مسیر مدیریت محافظت‌شده است)", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(`${baseUrl(server)}/admin/trips`);
  const body = await res.json();

  assert.equal(res.status, 401);
  assert.equal(body.success, false);
  assert.match(body.message, /وارد شوید/);
});

test("GET /admin/trips با توکن جعلی 401 می‌دهد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(`${baseUrl(server)}/admin/trips`, {
    headers: { Authorization: "Bearer totally-fake-token" },
  });

  assert.equal(res.status, 401);
});

test("DELETE /admin/trips/:id بدون توکن 401 می‌دهد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(
    `${baseUrl(server)}/admin/trips/507f1f77bcf86cd799439011`,
    { method: "DELETE" },
  );

  assert.equal(res.status, 401);
});

test("GET /admin/trips با توکن معتبر از محافظ عبور می‌کند و آمار صندلی می‌سازد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  // Replace the Trip model so this is testable without a database
  const fakeTrip = {
    _id: "trip-1",
    busNumber: "ایران‌پیما ۴۵",
    busType: "VIP",
    origin: "تهران",
    destination: "مشهد",
    departureTime: new Date("2025-11-29T18:00:00.000Z"),
    price: 850000,
    totalSeats: 3,
    seats: [
      { seatNumber: 1, status: "booked" },
      { seatNumber: 2, status: "locked" },
      { seatNumber: 3, status: "available" },
    ],
    toObject() {
      return {
        _id: this._id,
        busNumber: this.busNumber,
        origin: this.origin,
        destination: this.destination,
        price: this.price,
        totalSeats: this.totalSeats,
        seats: this.seats,
      };
    },
  };

  t.mock.method(Trip, "find", () => ({
    sort: () => Promise.resolve([fakeTrip]),
  }));

  const res = await fetch(`${baseUrl(server)}/admin/trips`, {
    headers: { Authorization: `Bearer ${validToken()}` },
  });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.count, 1);

  const trip = body.data[0];
  assert.equal(trip.availableSeats, 1);
  assert.equal(trip.bookedSeats, 1);
  assert.equal(trip.lockedSeats, 1);
  // The time must be shown in Iranian local time
  assert.equal(trip.departureTimeShamsi, "1404/09/08 21:30:00");
});

test("POST /admin/add بدون توکن 401 می‌دهد و هرگز به کنترلر نمی‌رسد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  let controllerCalled = false;
  t.mock.method(Trip, "create", () => {
    controllerCalled = true;
    return Promise.resolve({});
  });

  const res = await fetch(`${baseUrl(server)}/admin/add`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      origin: "تهران",
      destination: "مشهد",
      busNumber: "۱",
      price: 100,
      totalSeats: 25,
      departureShamsi: "1499/01/01 10:00",
    }),
  });

  assert.equal(res.status, 401);
  assert.equal(controllerCalled, false);
});

test("GET /auth/me با توکن معتبر اطلاعات مدیر را برمی‌گرداند", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(`${baseUrl(server)}/auth/me`, {
    headers: { Authorization: `Bearer ${validToken()}` },
  });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.data.admin.username, "admin");
});

test("GET /auth/me با توکن منقضی 401 می‌دهد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const expired = jwt.sign({ id: "x", username: "admin" }, JWT_SECRET, {
    expiresIn: "-1s",
  });

  const res = await fetch(`${baseUrl(server)}/auth/me`, {
    headers: { Authorization: `Bearer ${expired}` },
  });
  const body = await res.json();

  assert.equal(res.status, 401);
  assert.equal(body.success, false);
});

test("GET /auth/me بدون توکن 401 می‌دهد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(`${baseUrl(server)}/auth/me`);
  assert.equal(res.status, 401);
});

test("POST /trips با بدنه نامعتبر 422 می‌دهد (بدون نیاز به دیتابیس)", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(
    `${baseUrl(server)}/trips?tripId=507f1f77bcf86cd799439011`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ buyerMobile: "123", seats: [] }),
    },
  );
  const body = await res.json();

  assert.equal(res.status, 422);
  assert.equal(body.success, false);
  assert.ok(Array.isArray(body.errors));
});
