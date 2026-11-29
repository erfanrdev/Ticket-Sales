const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const app = require("../app");
const Reservation = require("../models/reservation");
const Trip = require("../models/trip");
const Ticket = require("../models/ticket");
const zarinpalModule = require("../utils/zarinpal");

// کنترلر همان نمونه کلاینت را نگه می‌دارد، پس mock روی متد آن مؤثر است
const zarinpal = zarinpalModule.zarinpal;

const startServer = () =>
  new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });

const stopServer = (server) => new Promise((resolve) => server.close(resolve));

const fakeReservation = () => ({
  _id: "reservation-1",
  trip: "trip-1",
  buyerMobile: "09121234567",
  authority: "AUTH-1",
  status: "PENDING",
  totalAmount: 2550000, // ۳ صندلی × ۸۵۰٬۰۰۰
  expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  seats: [
    { seatNumber: 1, passenger: { fullName: "الف" } },
    { seatNumber: 2, passenger: { fullName: "ب" } },
    { seatNumber: 3, passenger: { fullName: "ج" } },
  ],
  async save() {
    return this;
  },
});

const callCheckPayment = (server, params = "Authority=AUTH-1&Status=OK") =>
  fetch(
    `http://127.0.0.1:${server.address().port}/trips/checkPayment?${params}`,
  );

test("پرداخت ناموفق در درگاه هیچ بلیطی صادر نمی‌کند (باگ بحرانی اصلاح‌شده)", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const reservation = fakeReservation();
  t.mock.method(Reservation, "findOne", () => Promise.resolve(reservation));

  // کتابخانه همیشه آبجکت برمی‌گرداند؛ قبلاً همین باعث می‌شد پرداخت ناموفق
  // به‌عنوان موفق تلقی شود چون فقط «!result» بررسی می‌شد.
  t.mock.method(zarinpal, "PaymentVerification", () =>
    Promise.resolve({ status: -1, message: "پرداخت ناموفق" }),
  );

  let ticketInserted = false;
  t.mock.method(Ticket, "insertMany", () => {
    ticketInserted = true;
    return Promise.resolve([]);
  });

  let seatReleased = false;
  t.mock.method(Trip, "updateOne", () => {
    seatReleased = true;
    return Promise.resolve({ modifiedCount: 3 });
  });
  t.mock.method(Reservation, "updateOne", () =>
    Promise.resolve({ modifiedCount: 1 }),
  );

  const res = await callCheckPayment(server);
  const body = await res.json();

  assert.equal(res.status, 402);
  assert.equal(body.success, false);
  assert.equal(ticketInserted, false, "بلیط نباید صادر می‌شد");
  assert.equal(seatReleased, true, "صندلی‌ها باید آزاد می‌شدند");
});

test("پرداخت موفق بلیط صادر می‌کند و قیمت هر بلیط سهم یک صندلی است", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const reservation = fakeReservation();
  t.mock.method(Reservation, "findOne", () => Promise.resolve(reservation));

  // کنترلر به شکل زنجیره‌ای .session() صدا می‌کند، پس موک هم باید Query-مانند باشد
  t.mock.method(Reservation, "findById", () => ({
    session: () => Promise.resolve(reservation),
  }));

  t.mock.method(zarinpal, "PaymentVerification", () =>
    Promise.resolve({ status: 100, refId: 987654321, cardPan: "6037****1234" }),
  );

  // تراکنش ساختگی: تابع را مستقیم اجرا می‌کند
  t.mock.method(mongoose, "startSession", () =>
    Promise.resolve({
      withTransaction: async (fn) => fn(),
      endSession: async () => {},
    }),
  );

  let insertedTickets = null;
  t.mock.method(Ticket, "insertMany", (docs) => {
    insertedTickets = docs;
    return Promise.resolve(docs);
  });

  t.mock.method(Trip, "findOneAndUpdate", () =>
    Promise.resolve({
      origin: "تهران",
      destination: "مشهد",
      busNumber: "ایران‌پیما ۴۵",
      departureTime: new Date("2025-11-29T18:00:00.000Z"),
    }),
  );

  const res = await callCheckPayment(server);
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.data.refId, 987654321);

  // باگ قبلی: price برابر totalAmount کل رزرو بود (۲٬۵۵۰٬۰۰۰ برای هر بلیط)
  assert.ok(insertedTickets, "بلیط‌ها باید ساخته می‌شدند");
  assert.equal(insertedTickets.length, 3);
  assert.equal(insertedTickets[0].price, 850000);
  assert.ok(
    insertedTickets.every((tk) => tk.price === 850000),
    "قیمت هر بلیط باید سهم یک صندلی باشد",
  );

  // اطلاعات رسید باید کامل برگردد
  assert.equal(body.data.trip.origin, "تهران");
  assert.equal(body.data.trip.destination, "مشهد");
  assert.equal(body.data.trip.departureTimeShamsi, "1404/09/08 21:30:00");
  assert.deepEqual(
    body.data.seats.map((s) => s.seatNumber),
    [1, 2, 3],
  );
  assert.equal(body.data.totalAmount, 2550000);
});

test("وضعیت CANCELLED از سمت درگاه، بلیط صادر نمی‌کند", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  t.mock.method(Reservation, "findOne", () =>
    Promise.resolve(fakeReservation()),
  );

  let ticketInserted = false;
  t.mock.method(Ticket, "insertMany", () => {
    ticketInserted = true;
    return Promise.resolve([]);
  });

  const res = await callCheckPayment(server, "Authority=AUTH-1&Status=CANCELED");
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(body.success, false);
  assert.match(body.message, /لغو شد/);
  assert.equal(ticketInserted, false);
});

test("رزرو منقضی‌شده با 410 پاسخ می‌گیرد و بلیط صادر نمی‌شود", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const expired = fakeReservation();
  expired.expiresAt = new Date(Date.now() - 1000);

  t.mock.method(Reservation, "findOne", () => Promise.resolve(expired));
  t.mock.method(Reservation, "updateOne", () =>
    Promise.resolve({ modifiedCount: 1 }),
  );

  let ticketInserted = false;
  t.mock.method(Ticket, "insertMany", () => {
    ticketInserted = true;
    return Promise.resolve([]);
  });

  const res = await callCheckPayment(server);
  const body = await res.json();

  assert.equal(res.status, 410);
  assert.match(body.message, /مهلت پرداخت/);
  assert.equal(ticketInserted, false);
});

test("تأیید تکراری رزرو CONFIRMED همان رسید را برمی‌گرداند نه خطا (idempotent)", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  // باگ گزارش‌شده: فرانت در حالت StrictMode دو درخواست می‌فرستاد؛ اولی بلیط را
  // صادر می‌کرد و دومی 409 می‌گرفت، پس کاربر به‌جای رسید، پیام «پیش‌تر صادر
  // شده» را بدون هیچ رسیدی می‌دید.
  const confirmed = fakeReservation();
  confirmed.status = "CONFIRMED";
  confirmed.expiresAt = null;
  confirmed.refId = "987654321";

  t.mock.method(Reservation, "findOne", () => Promise.resolve(confirmed));
  t.mock.method(Trip, "findById", () =>
    Promise.resolve({
      origin: "تهران",
      destination: "مشهد",
      busNumber: "ایران‌پیما ۴۵",
      busType: "VIP",
      departureTime: new Date("2025-11-29T18:00:00.000Z"),
    }),
  );

  let ticketInserted = false;
  t.mock.method(Ticket, "insertMany", () => {
    ticketInserted = true;
    return Promise.resolve([]);
  });

  let gatewayCalled = false;
  t.mock.method(zarinpal, "PaymentVerification", () => {
    gatewayCalled = true;
    return Promise.resolve({ status: 100 });
  });

  const res = await callCheckPayment(server);
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.data.alreadyConfirmed, true);

  // نه بلیط دوباره صادر می‌شود و نه بی‌جهت به درگاه درخواست می‌رود
  assert.equal(ticketInserted, false, "بلیط نباید دوباره صادر می‌شد");
  assert.equal(gatewayCalled, false, "درگاه نباید دوبار صدا زده می‌شد");

  // رسید باید کامل باشد تا صفحه همان رسید قبلی را نشان دهد
  assert.equal(body.data.reservationId, "reservation-1");
  assert.equal(body.data.refId, "987654321");
  assert.equal(body.data.buyerMobile, "09121234567");
  assert.equal(body.data.totalAmount, 2550000);
  assert.deepEqual(
    body.data.seats.map((s) => s.seatNumber),
    [1, 2, 3],
  );
  assert.equal(body.data.seats[0].passenger.fullName, "الف");
  assert.equal(body.data.trip.origin, "تهران");
  assert.equal(body.data.trip.busType, "VIP");
  assert.equal(body.data.trip.departureTimeShamsi, "1404/09/08 21:30:00");
});

test("رزرو لغوشده همچنان 409 می‌گیرد (حالت موفق نیست)", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const cancelled = fakeReservation();
  cancelled.status = "CANCELLED";
  cancelled.expiresAt = null;

  t.mock.method(Reservation, "findOne", () => Promise.resolve(cancelled));

  let ticketInserted = false;
  t.mock.method(Ticket, "insertMany", () => {
    ticketInserted = true;
    return Promise.resolve([]);
  });

  const res = await callCheckPayment(server);
  const body = await res.json();

  assert.equal(res.status, 409);
  assert.equal(body.success, false);
  assert.match(body.message, /CANCELLED/);
  assert.equal(ticketInserted, false);

  // وضعیت در data برمی‌گردد تا فرانت پیام درست نشان دهد
  assert.equal(body.data.status, "CANCELLED");
});

test("بدون Authority پاسخ 400 می‌گیرد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const res = await callCheckPayment(server, "Status=OK");
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.match(body.message, /Authority/);
});

test("رزرو پیدا‌نشده با 404 پاسخ می‌گیرد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  t.mock.method(Reservation, "findOne", () => Promise.resolve(null));

  const res = await callCheckPayment(server, "Authority=UNKNOWN&Status=OK");
  assert.equal(res.status, 404);
});

test("درخواست مرورگر (HTML) به صفحه نتیجه پرداخت در فرانت هدایت می‌شود", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  // پیش‌تر این آدرس JSON خام برمی‌گرداند و کاربر پس از پرداخت، رسید نمی‌دید
  const res = await fetch(
    `http://127.0.0.1:${server.address().port}/trips/checkPayment?Authority=AUTH-1&Status=OK`,
    { headers: { Accept: "text/html,application/xhtml+xml" }, redirect: "manual" },
  );

  assert.equal(res.status, 302);
  const location = new URL(res.headers.get("location"));
  assert.equal(location.pathname, "/payment-result");
  assert.equal(location.searchParams.get("Authority"), "AUTH-1");
  assert.equal(location.searchParams.get("Status"), "OK");
});

test("آدرس صفحه نتیجه از PAYMENT_RESULT_PAGE_URL خوانده می‌شود", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  const previous = process.env.PAYMENT_RESULT_PAGE_URL;
  process.env.PAYMENT_RESULT_PAGE_URL = "https://ticketban.example.com/";
  t.after(() => {
    if (previous === undefined) delete process.env.PAYMENT_RESULT_PAGE_URL;
    else process.env.PAYMENT_RESULT_PAGE_URL = previous;
  });

  const res = await fetch(
    `http://127.0.0.1:${server.address().port}/trips/checkPayment?Authority=A1&Status=NOK`,
    { headers: { Accept: "text/html" }, redirect: "manual" },
  );

  const location = new URL(res.headers.get("location"));
  // اسلش اضافی نباید آدرس را خراب کند
  assert.equal(location.origin, "https://ticketban.example.com");
  assert.equal(location.pathname, "/payment-result");
  assert.equal(location.searchParams.get("Status"), "NOK");
});

test("درخواست JSON هرگز ریدایرکت نمی‌شود (فرانت باید JSON بگیرد)", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  t.mock.method(Reservation, "findOne", () => Promise.resolve(null));

  const res = await fetch(
    `http://127.0.0.1:${server.address().port}/trips/checkPayment?Authority=UNKNOWN&Status=OK`,
    { headers: { Accept: "application/json" }, redirect: "manual" },
  );

  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.success, false);
});
