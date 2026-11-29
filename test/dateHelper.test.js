const test = require("node:test");
const assert = require("node:assert/strict");

const {
  miladiToShamsi,
  shamsiToMiladi,
  shamsiDayRange,
  shamsiDateTimeToUtc,
} = require("../utils/dateHelper");

// All expectations are based on Iranian time (UTC+3:30), not the server's TZ.

test("miladiToShamsi ساعت واقعی ایران را نشان می‌دهد نه UTC", () => {
  // 18:00 UTC == 21:30 in Tehran
  assert.equal(miladiToShamsi("2025-11-29T18:00:00.000Z"), "1404/09/08 21:30:00");
});

test("miladiToShamsi برای ورودی نامعتبر رشته خالی می‌دهد", () => {
  assert.equal(miladiToShamsi("not-a-date"), "");
  assert.equal(miladiToShamsi(null), "");
});

test("shamsiToMiladi تاریخ معتبر را تبدیل می‌کند", () => {
  assert.equal(shamsiToMiladi("1404/09/08"), "2025-11-29");
});

test("shamsiToMiladi روز ناموجود را رد می‌کند (۱۴۰۴ کبیسه نیست)", () => {
  assert.equal(shamsiToMiladi("1404/12/30"), null);
  assert.equal(shamsiToMiladi("1404/13/01"), null);
  assert.equal(shamsiToMiladi("abc"), null);
  assert.equal(shamsiToMiladi(undefined), null);
});

test("shamsiDayRange دقیقاً یک روز شمسی را در UTC پوشش می‌دهد", () => {
  const range = shamsiDayRange("1404/09/08");

  // Midnight in Tehran == 20:30 UTC the previous day
  assert.equal(range.start.toISOString(), "2025-11-28T20:30:00.000Z");
  assert.equal(range.end.toISOString(), "2025-11-29T20:29:59.999Z");
  assert.equal(range.end - range.start, 86399999);
});

test("shamsiDayRange به روز بعد نشت نمی‌کند (ریشه باگ قبلی setHours(27,...))", () => {
  const range = shamsiDayRange("1404/09/08");

  // An instant belonging to the next day must fall outside the range
  const nextDayEarlyMorning = new Date("2025-11-30T00:00:00.000Z"); // 03:30 تهران ۹ آذر
  assert.ok(nextDayEarlyMorning > range.end);

  // The start of the same Jalali day must fall inside the range
  assert.equal(miladiToShamsi(range.start), "1404/09/08 00:00:00");
  assert.equal(miladiToShamsi(range.end), "1404/09/08 23:59:59");
});

test("shamsiDayRange برای ورودی نامعتبر null می‌دهد", () => {
  assert.equal(shamsiDayRange("abc"), null);
});

test("shamsiDateTimeToUtc ساعت دیواری ایران را به لحظه UTC تبدیل می‌کند", () => {
  assert.equal(
    shamsiDateTimeToUtc("1404/09/08 21:30").toISOString(),
    "2025-11-29T18:00:00.000Z",
  );
  assert.equal(
    shamsiDateTimeToUtc("1404/09/08 21:30:45").toISOString(),
    "2025-11-29T18:00:45.000Z",
  );
  // No time given => midnight in Tehran
  assert.equal(
    shamsiDateTimeToUtc("1404/09/08").toISOString(),
    "2025-11-28T20:30:00.000Z",
  );
});

test("shamsiDateTimeToUtc رفت و برگشت با miladiToShamsi دارد", () => {
  const samples = [
    "1404/09/08 21:30:00",
    "1404/01/01 00:00:00",
    "1403/12/30 23:59:59",
    "1404/06/31 07:45:00",
    "1404/07/01 12:05:09",
  ];

  for (const sample of samples) {
    const utc = shamsiDateTimeToUtc(sample);
    assert.ok(utc, `تبدیل ${sample} ناموفق بود`);
    assert.equal(miladiToShamsi(utc), sample);
  }
});

test("shamsiDateTimeToUtc ورودی نامعتبر را رد می‌کند", () => {
  const invalid = [
    "1404/12/30 10:00", // اسفند ۱۴۰۴ سی روز ندارد
    "1404/13/01 10:00",
    "1404/09/08 25:00",
    "2025-11-29", // فرمت میلادی پذیرفته نیست
    "abc",
    "",
    null,
    undefined,
  ];

  for (const value of invalid) {
    assert.equal(shamsiDateTimeToUtc(value), null, `باید رد می‌شد: ${value}`);
  }
});
