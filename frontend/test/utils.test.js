import test from "node:test";
import assert from "node:assert/strict";

import {
  toFaDigits,
  toFaNumber,
  formatId,
  formatPrice,
  splitShamsiDateTime,
  countAvailableSeats,
} from "../src/utils/format.js";

import {
  isValidMobile,
  isValidNationalCode,
  validatePassenger,
  validateBuyerMobile,
  isValidShamsiDate,
} from "../src/utils/validation.js";

// ---------- format ----------

test("toFaNumber اعداد را با جداکننده هزارگان فارسی می‌کند", () => {
  assert.equal(toFaNumber(850000), "۸۵۰٬۰۰۰");
  assert.equal(toFaNumber(0), "۰");
});

test("toFaNumber برای مقدار خالی خط تیره می‌دهد", () => {
  assert.equal(toFaNumber(""), "—");
  assert.equal(toFaNumber(null), "—");
  assert.equal(toFaNumber(undefined), "—");
});

test("toFaDigits فقط رقم‌ها را فارسی می‌کند و ساختار متن را نگه می‌دارد", () => {
  assert.equal(toFaDigits("21:30"), "۲۱:۳۰");
  assert.equal(toFaDigits("1404/09/08"), "۱۴۰۴/۰۹/۰۸");
  assert.equal(toFaDigits("abc"), "abc");
});

test("formatId شناسه‌ها را بدون جداکننده هزارگان و با حفظ صفر اول نشان می‌دهد", () => {
  // Previous bug: toFaNumber turned a mobile number into a thousands-separated value
  assert.equal(formatId("09123456789"), "۰۹۱۲۳۴۵۶۷۸۹");
  assert.equal(formatId("123456789012"), "۱۲۳۴۵۶۷۸۹۰۱۲");
  assert.equal(formatId(""), "—");
});

test("formatPrice واحد تومان را اضافه می‌کند", () => {
  assert.equal(formatPrice(850000), "۸۵۰٬۰۰۰ تومان");
});

test("splitShamsiDateTime صفر اول ماه و روز را حفظ می‌کند", () => {
  // Previous bug: "1404/09/08" lost its leading zeros and became "1404 / 9 / 8"
  const { date, time } = splitShamsiDateTime("1404/09/08 21:30:00");
  assert.equal(date, "۱۴۰۴/۰۹/۰۸");
  assert.equal(time, "۲۱:۳۰");
});

test("splitShamsiDateTime برای ورودی خالی جای‌نما می‌دهد", () => {
  assert.deepEqual(splitShamsiDateTime(""), { date: "—", time: "" });
  assert.deepEqual(splitShamsiDateTime(null), { date: "—", time: "" });
});

test("countAvailableSeats فقط صندلی‌های خالی را می‌شمارد", () => {
  const trip = {
    seats: [
      { seatNumber: 1, status: "available" },
      { seatNumber: 2, status: "booked" },
      { seatNumber: 3, status: "locked" },
      { seatNumber: 4, status: "available" },
    ],
  };
  assert.equal(countAvailableSeats(trip), 2);
  assert.equal(countAvailableSeats(null), 0);
});

// ---------- validation ----------

test("isValidMobile فقط شماره ۰۹ یازده‌رقمی را می‌پذیرد", () => {
  assert.equal(isValidMobile("09121234567"), true);
  assert.equal(isValidMobile("02112345678"), false);
  assert.equal(isValidMobile("+989121234567"), false);
  assert.equal(isValidMobile("0912123456"), false);
  assert.equal(isValidMobile(""), false);
});

test("isValidNationalCode با الگوریسم بک‌اند هم‌خوان است", () => {
  assert.equal(isValidNationalCode("0013542419"), true);
  assert.equal(isValidNationalCode("0013542410"), false); // رقم کنترل غلط
  assert.equal(isValidNationalCode("1111111111"), false); // رقم تکراری
  assert.equal(isValidNationalCode("12345"), false);
  assert.equal(isValidNationalCode(""), false);
});

test("validatePassenger همه خطاها را با هم برمی‌گرداند", () => {
  const errors = validatePassenger({
    fullName: "",
    nationalCode: "bad",
    gender: "",
    birthDate: "",
    mobile: "123",
  });

  assert.ok(errors.fullName);
  assert.ok(errors.nationalCode);
  assert.ok(errors.gender);
  assert.ok(errors.birthDate);
  assert.ok(errors.mobile);
});

test("validatePassenger برای ورودی درست خطایی نمی‌دهد", () => {
  const errors = validatePassenger({
    fullName: "علی رضایی",
    nationalCode: "0013542419",
    gender: "male",
    birthDate: "1370/05/12",
    mobile: "09121234567",
  });

  assert.deepEqual(errors, {});
});

test("validateBuyerMobile رشته خطا یا تهی برمی‌گرداند", () => {
  assert.equal(validateBuyerMobile("09121234567"), "");
  assert.ok(validateBuyerMobile("").length > 0);
  assert.ok(validateBuyerMobile("123").length > 0);
});

test("isValidShamsiDate فرمت تاریخ شمسی را می‌سنجد", () => {
  assert.equal(isValidShamsiDate("1404/09/08"), true);
  assert.equal(isValidShamsiDate("1404/9/8"), true);
  assert.equal(isValidShamsiDate("2025-11-29"), false);
  assert.equal(isValidShamsiDate(""), false);
});
