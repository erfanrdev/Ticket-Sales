const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const app = require("../app");
const Trip = require("../models/trip");
const Reservation = require("../models/reservation");
const zarinpalModule = require("../utils/zarinpal");

const zarinpal = zarinpalModule.zarinpal;

const TRIP_ID = "507f1f77bcf86cd799439011";

const startServer = () =>
  new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });

const stopServer = (server) => new Promise((resolve) => server.close(resolve));

const postReservation = (server, body, tripId = TRIP_ID) =>
  fetch(`http://127.0.0.1:${server.address().port}/trips?tripId=${tripId}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(body),
  });

const seatPayload = (count, offset = 0) => ({
  buyerMobile: "09121234567",
  seats: Array.from({ length: count }, (_, i) => ({
    seatNumber: i + 1 + offset,
    passenger: {
      fullName: `مسافر ${i + 1}`,
      nationalCode: "0013542419",
      gender: "male",
      birthDate: "1370/05/12",
      mobile: "09121234567",
    },
  })),
});

const fakeTrip = (overrides = {}) => ({
  _id: TRIP_ID,
  origin: "تهران",
  destination: "مشهد",
  busNumber: "ایران‌پیما ۴۵",
  price: 850000,
  totalSeats: 25,
  departureTime: new Date(Date.now() + 24 * 3600 * 1000),
  seats: [],
  ...overrides,
});

// Fake transaction; retryCount simulates the driver re-running the function,
// which is the root cause of the send-inside-transaction bug.
// The counter reports how many times the transaction function ran, not how
// many times withTransaction was called.
const mockSession = (t, { retryCount = 0 } = {}) => {
  let fnRuns = 0;
  t.mock.method(mongoose, "startSession", () =>
    Promise.resolve({
      withTransaction: async (fn) => {
        for (let i = 0; i <= retryCount; i += 1) {
          fnRuns += 1;
          await fn();
        }
      },
      endSession: async () => {},
    }),
  );
  return () => fnRuns;
};

// ---------- Input constraints (no database needed) ----------

test("بیش از ۴ مسافر با 422 رد می‌شود", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await postReservation(server, seatPayload(5));
  const body = await res.json();

  assert.equal(res.status, 422);
  assert.equal(body.success, false);
  assert.match(body.message, /حداکثر 4 مسافر/);
});

test("شماره صندلی تکراری با 422 رد می‌شود", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const payload = seatPayload(2);
  payload.seats[1].seatNumber = payload.seats[0].seatNumber;

  const res = await postReservation(server, payload);
  const body = await res.json();

  assert.equal(res.status, 422);
  assert.match(body.message, /صندلی تکراری/);
});

test("اطلاعات مسافر نامعتبر با 422 و فهرست خطاها رد می‌شود", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const payload = seatPayload(1);
  payload.seats[0].passenger.nationalCode = "1111111111";
  payload.buyerMobile = "123";

  const res = await postReservation(server, payload);
  const body = await res.json();

  assert.equal(res.status, 422);
  assert.ok(Array.isArray(body.errors));
  assert.ok(body.errors.some((e) => e.message.includes("کد ملی")));
  assert.ok(body.errors.some((e) => e.message.includes("موبایل خریدار")));
});

// ---------- Success path ----------

test("رزرو موفق لینک پرداخت را به‌صورت JSON برمی‌گرداند", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  mockSession(t);

  const trip = fakeTrip();
  t.mock.method(Trip, "findById", () => ({
    session: () => Promise.resolve(trip),
  }));

  let createdReservation = null;
  t.mock.method(Reservation, "create", (docs) => {
    createdReservation = {
      ...docs[0],
      _id: "res-1",
      seats: docs[0].seats,
      async save() {
        return this;
      },
    };
    return Promise.resolve([createdReservation]);
  });

  t.mock.method(Trip, "findOneAndUpdate", () => Promise.resolve(trip));

  t.mock.method(zarinpal, "PaymentRequest", () =>
    Promise.resolve({
      status: 100,
      authority: "A000000000000000000000000000000000",
      url: "https://sandbox.zarinpal.com/pg/StartPay/A000",
    }),
  );

  const res = await postReservation(server, seatPayload(2));
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.data.paymentUrl, "https://sandbox.zarinpal.com/pg/StartPay/A000");
  assert.equal(body.data.authority, "A000000000000000000000000000000000");
  // 2 seats x 850,000 tomans
  assert.equal(body.data.totalAmount, 1700000);

  assert.ok(createdReservation, "رزرو باید ساخته می‌شد");
  assert.equal(createdReservation.seats.length, 2);
  assert.equal(createdReservation.expiresAt instanceof Date, true);
});

// ---------- Critical bug: response sent inside the transaction ----------

test("فراخوانی درگاه بیرون از تراکنش است؛ اجرای دوباره تابع، دوباره پاسخ نمی‌دهد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  // The driver may re-run the transaction function. If the response were sent
  // inside it (the old code), the second run caused ERR_HTTP_HEADERS_SENT.
  const getInvocations = mockSession(t, { retryCount: 1 });

  const trip = fakeTrip();
  t.mock.method(Trip, "findById", () => ({ session: () => Promise.resolve(trip) }));
  t.mock.method(Reservation, "create", (docs) =>
    Promise.resolve([{ ...docs[0], _id: "res-2", async save() { return this; } }]),
  );
  t.mock.method(Trip, "findOneAndUpdate", () => Promise.resolve(trip));

  let paymentCalls = 0;
  t.mock.method(zarinpal, "PaymentRequest", () => {
    paymentCalls += 1;
    return Promise.resolve({
      status: 100,
      authority: "A001",
      url: "https://sandbox.zarinpal.com/pg/StartPay/A001",
    });
  });

  const res = await postReservation(server, seatPayload(1));
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  // Together these two asserts prove the test is not vacuously green:
  // the transaction function really ran twice, yet there is one response and one
  // gateway call.
  assert.equal(getInvocations(), 2, "تابع تراکنش باید دو بار اجرا می‌شد");
  assert.equal(paymentCalls, 1, "درگاه باید دقیقاً یک‌بار صدا زده شود");
});

// ---------- Errors ----------

test("سفر پیدا‌نشده با 404 رد می‌شود", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  mockSession(t);
  t.mock.method(Trip, "findById", () => ({ session: () => Promise.resolve(null) }));

  const res = await postReservation(server, seatPayload(1));
  const body = await res.json();

  assert.equal(res.status, 404);
  assert.match(body.message, /پیدا نشد/);
});

test("سفری که حرکتش گذشته با 409 رد می‌شود", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  mockSession(t);
  t.mock.method(Trip, "findById", () => ({
    session: () =>
      Promise.resolve(fakeTrip({ departureTime: new Date(Date.now() - 3600_000) })),
  }));

  let created = false;
  t.mock.method(Reservation, "create", () => {
    created = true;
    return Promise.resolve([]);
  });

  const res = await postReservation(server, seatPayload(1));
  const body = await res.json();

  assert.equal(res.status, 409);
  assert.match(body.message, /حرکت این سفر گذشته/);
  assert.equal(created, false, "رزرو نباید ساخته می‌شد");
});

test("صندلی رزرو‌شده با 409 رد می‌شود و تراکنش برمی‌گردد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  mockSession(t);
  t.mock.method(Trip, "findById", () => ({
    session: () => Promise.resolve(fakeTrip()),
  }));
  t.mock.method(Reservation, "create", (docs) =>
    Promise.resolve([{ ...docs[0], _id: "res-3", async save() { return this; } }]),
  );

  // findOneAndUpdate returning null means the seat was no longer available
  t.mock.method(Trip, "findOneAndUpdate", () => Promise.resolve(null));

  let paymentCalled = false;
  t.mock.method(zarinpal, "PaymentRequest", () => {
    paymentCalled = true;
    return Promise.resolve({});
  });

  const res = await postReservation(server, seatPayload(1));
  const body = await res.json();

  assert.equal(res.status, 409);
  assert.match(body.message, /صندلی شماره 1 قبلاً رزرو شده/);
  assert.equal(paymentCalled, false, "درگاه نباید صدا زده می‌شد");
});

test("خطای درگاه: 502 با آزادسازی صندلی‌ها و لغو رزرو (نه commit)", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  mockSession(t);
  const trip = fakeTrip();
  t.mock.method(Trip, "findById", () => ({ session: () => Promise.resolve(trip) }));
  t.mock.method(Reservation, "create", (docs) =>
    Promise.resolve([{ ...docs[0], _id: "res-4", async save() { return this; } }]),
  );
  t.mock.method(Trip, "findOneAndUpdate", () => Promise.resolve(trip));

  // The gateway returns an unsuccessful status
  t.mock.method(zarinpal, "PaymentRequest", () =>
    Promise.resolve({ status: -1, authority: "", url: "" }),
  );

  let seatsReleased = false;
  let reservationCancelled = false;
  t.mock.method(Trip, "updateOne", () => {
    seatsReleased = true;
    return Promise.resolve({ modifiedCount: 1 });
  });
  t.mock.method(Reservation, "updateOne", (filter, update) => {
    reservationCancelled = update.$set.status === "CANCELLED";
    return Promise.resolve({ modifiedCount: 1 });
  });

  const res = await postReservation(server, seatPayload(1));
  const body = await res.json();

  assert.equal(res.status, 502);
  assert.equal(body.success, false);
  assert.match(body.message, /درگاه/);
  assert.equal(seatsReleased, true, "صندلی‌ها باید آزاد می‌شدند");
  assert.equal(reservationCancelled, true, "رزرو باید لغو می‌شد");
});

test("قطعی شبکه درگاه هم 502 می‌دهد و صندلی‌ها آزاد می‌شوند", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  mockSession(t);
  const trip = fakeTrip();
  t.mock.method(Trip, "findById", () => ({ session: () => Promise.resolve(trip) }));
  t.mock.method(Reservation, "create", (docs) =>
    Promise.resolve([{ ...docs[0], _id: "res-5", async save() { return this; } }]),
  );
  t.mock.method(Trip, "findOneAndUpdate", () => Promise.resolve(trip));

  t.mock.method(zarinpal, "PaymentRequest", () =>
    Promise.reject(new Error("Request timed out after 10000ms")),
  );

  let seatsReleased = false;
  t.mock.method(Trip, "updateOne", () => {
    seatsReleased = true;
    return Promise.resolve({ modifiedCount: 1 });
  });
  t.mock.method(Reservation, "updateOne", () =>
    Promise.resolve({ modifiedCount: 1 }),
  );

  const res = await postReservation(server, seatPayload(1));
  const body = await res.json();

  assert.equal(res.status, 502);
  assert.equal(body.success, false);
  assert.equal(seatsReleased, true);
});

// ---------- Input sanitisation ----------

test("فیلدهای اضافی مسافر ذخیره نمی‌شوند (mass assignment)", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  mockSession(t);
  const trip = fakeTrip();
  t.mock.method(Trip, "findById", () => ({ session: () => Promise.resolve(trip) }));

  let stored = null;
  t.mock.method(Reservation, "create", (docs) => {
    stored = docs[0];
    return Promise.resolve([{ ...docs[0], _id: "res-6", async save() { return this; } }]);
  });
  t.mock.method(Trip, "findOneAndUpdate", () => Promise.resolve(trip));
  t.mock.method(zarinpal, "PaymentRequest", () =>
    Promise.resolve({ status: 100, authority: "A002", url: "https://x/A002" }),
  );

  const payload = seatPayload(1);
  payload.seats[0].status = "booked"; // تلاش برای دستکاری وضعیت صندلی
  payload.seats[0].passenger.isAdmin = true;
  payload.seats[0].passenger.fullName = "  علی رضایی  ";

  const res = await postReservation(server, payload);
  assert.equal(res.status, 200);

  const seat = stored.seats[0];
  assert.deepEqual(Object.keys(seat).sort(), ["passenger", "seatNumber"]);
  assert.equal(seat.status, undefined);
  assert.equal(seat.passenger.isAdmin, undefined);
  assert.deepEqual(Object.keys(seat.passenger).sort(), [
    "birthDate",
    "fullName",
    "gender",
    "mobile",
    "nationalCode",
  ]);
  assert.equal(seat.passenger.fullName, "علی رضایی", "باید trim می‌شد");
});
