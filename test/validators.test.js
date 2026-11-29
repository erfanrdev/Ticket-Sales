const test = require("node:test");
const assert = require("node:assert/strict");
const moment = require("moment-jalaali");
const { validationResult } = require("express-validator");

const {
  validateAddTrip,
  validatePassengers,
} = require("../utils/validatorFieldes");

// Run the express-validator chain against a fake request
const runValidation = async (chains, { body = {}, query = {} } = {}) => {
  const req = { body, query };
  await Promise.all(chains.map((chain) => chain.run(req)));
  return validationResult(req);
};

const messages = (result) => result.array().map((e) => e.msg);

// A complete reservation request; only the field under test is overridden
const reservationReq = ({ passenger = {}, buyerMobile, tripId, seatNumber } = {}) => ({
  query: { tripId: tripId ?? "507f1f77bcf86cd799439011" },
  body: {
    buyerMobile: buyerMobile ?? "09121234567",
    seats: [
      {
        seatNumber: seatNumber ?? 1,
        passenger: {
          fullName: "علی رضایی",
          nationalCode: "0013542419", // رقم کنترل درست
          gender: "male",
          birthDate: "1370/05/12",
          mobile: "09121234567",
          ...passenger,
        },
      },
    ],
  },
});

const addTripReq = (overrides = {}) => ({
  body: {
    origin: "تهران",
    destination: "مشهد",
    busNumber: "ایران‌پیما ۴۵",
    price: 850000,
    totalSeats: 25,
    departureShamsi: futureShamsi(),
    ...overrides,
  },
});

// Two days ahead in Iranian time, so the test stays green at any hour of the day
function futureShamsi() {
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

  return moment({ year: gy, month: gm - 1, day: gd }).format(
    "jYYYY/jMM/jDD",
  ) + " 21:30";
}

// ---------- Passenger details ----------

test("validatePassengers ورودی کامل و معتبر را می‌پذیرد", async () => {
  const result = await runValidation(validatePassengers, reservationReq());
  assert.deepEqual(result.array(), []);
});

test("validatePassengers کد ملی با رقم کنترل غلط را رد می‌کند", async () => {
  const result = await runValidation(
    validatePassengers,
    reservationReq({ passenger: { nationalCode: "0013542410" } }),
  );
  assert.ok(messages(result).includes("کد ملی معتبر نیست."));
});

test("validatePassengers کد ملی با رقم تکراری را رد می‌کند", async () => {
  const result = await runValidation(
    validatePassengers,
    reservationReq({ passenger: { nationalCode: "1111111111" } }),
  );
  assert.ok(messages(result).includes("کد ملی معتبر نیست."));
});

test("validatePassengers کد ملی با طول غلط را رد می‌کند", async () => {
  const result = await runValidation(
    validatePassengers,
    reservationReq({ passenger: { nationalCode: "12345" } }),
  );
  assert.ok(messages(result).includes("کد ملی معتبر نیست."));
});

test("validatePassengers موبایل مسافر و خریدار نامعتبر را رد می‌کند", async () => {
  const result = await runValidation(
    validatePassengers,
    reservationReq({
      buyerMobile: "02112345678",
      passenger: { mobile: "+989121234567" },
    }),
  );

  const msgs = messages(result);
  assert.ok(msgs.includes("شماره موبایل خریدار معتبر نیست."));
  assert.ok(msgs.includes("شماره موبایل معتبر نیست."));
});

test("validatePassengers جنسیت نامعتبر را رد می‌کند", async () => {
  const result = await runValidation(
    validatePassengers,
    reservationReq({ passenger: { gender: "other" } }),
  );
  assert.ok(messages(result).includes("جنسیت معتبر نیست."));
});

test("validatePassengers فیلد خالی را رد می‌کند", async () => {
  const result = await runValidation(
    validatePassengers,
    reservationReq({ passenger: { fullName: "   ", birthDate: "" } }),
  );

  const msgs = messages(result);
  assert.ok(msgs.includes("نام و نام خانوادگی الزامی است."));
  assert.ok(msgs.includes("تاریخ تولد الزامی است."));
});

test("validatePassengers شماره صندلی غیرعدد را رد می‌کند", async () => {
  const result = await runValidation(
    validatePassengers,
    reservationReq({ seatNumber: "abc" }),
  );
  assert.ok(messages(result).includes("شماره صندلی معتبر نیست."));
});

test("validatePassengers tripId غیر MongoId را رد می‌کند", async () => {
  const result = await runValidation(
    validatePassengers,
    reservationReq({ tripId: "not-an-id" }),
  );
  assert.ok(messages(result).includes("شناسه سفر معتبر نیست."));
});

// ---------- Adding a trip ----------

test("validateAddTrip ورودی کامل با ساعت شمسی را می‌پذیرد", async () => {
  const result = await runValidation(validateAddTrip, addTripReq());
  assert.deepEqual(result.array(), []);
});

test("validateAddTrip همچنان departureTime به فرمت ISO را می‌پذیرد (سازگاری عقب‌رو)", async () => {
  const result = await runValidation(
    validateAddTrip,
    addTripReq({
      departureShamsi: undefined,
      departureTime: new Date(Date.now() + 86400000).toISOString(),
    }),
  );
  assert.deepEqual(result.array(), []);
});

test("validateAddTrip قیمت صفر را رد می‌کند", async () => {
  const result = await runValidation(validateAddTrip, addTripReq({ price: 0 }));
  assert.ok(messages(result).includes("قیمت باید عددی بزرگ‌تر از صفر باشد."));
});

test("validateAddTrip تعداد صندلی خارج از بازه ۱ تا ۶۰ را رد می‌کند", async () => {
  const result = await runValidation(validateAddTrip, addTripReq({ totalSeats: 61 }));
  assert.ok(messages(result).includes("تعداد صندلی باید عددی بین ۱ تا ۶۰ باشد."));
});

test("validateAddTrip تاریخ شمسی نامعتبر را رد می‌کند", async () => {
  const result = await runValidation(
    validateAddTrip,
    addTripReq({ departureShamsi: "1404/12/30 21:30" }), // اسفند ۱۴۰۴ سی روز ندارد
  );
  assert.ok(
    messages(result).some((m) => m.includes("تاریخ و ساعت شمسی معتبر نیست")),
  );
});

test("validateAddTrip departureTime با فرمت غلط را رد می‌کند", async () => {
  const result = await runValidation(
    validateAddTrip,
    addTripReq({ departureShamsi: undefined, departureTime: "فردا ساعت ۸" }),
  );
  assert.ok(messages(result).includes("فرمت تاریخ و ساعت معتبر نیست."));
});

test("validateAddTrip فیلدهای خالی را رد می‌کند", async () => {
  const result = await runValidation(
    validateAddTrip,
    addTripReq({
      origin: "   ",
      destination: "",
      busNumber: "",
      price: "",
      totalSeats: "",
    }),
  );

  const msgs = messages(result);
  assert.ok(msgs.includes("وارد کردن مبدا الزامی هست"));
  assert.ok(msgs.includes("وارد کردن مقصد الزامی هست"));
  assert.ok(msgs.includes("وارد کردن شماره اتوبوس الزامی هست"));
  assert.ok(msgs.includes("تعداد صندلی الزامی است."));
});
