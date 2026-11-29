import test from "node:test";
import assert from "node:assert/strict";

import {
  buildReceipt,
  isCancelledAtGateway,
  isDemoVerifiable,
  resolvePaymentView,
} from "../src/utils/paymentResult.js";

const SUCCESS_BODY = {
  success: true,
  message: "خرید بلیط با موفقیت انجام شد.",
  data: {
    reservationId: "res-1",
    refId: "9876543210",
    buyerMobile: "09123456789",
    totalAmount: 1700000,
    seats: [
      {
        seatNumber: 6,
        passenger: { fullName: "رضا کریمی", nationalCode: "0084573120", gender: "male" },
      },
      {
        seatNumber: 5,
        passenger: { fullName: "سارا محمدی", nationalCode: "0013542419", gender: "female" },
      },
    ],
    trip: {
      origin: "تهران",
      destination: "مشهد",
      busNumber: "ایران‌پیما ۴۵",
      busType: "VIP",
      departureTimeShamsi: "1404-09-08 21:30:00",
    },
  },
};

const ok = "S000000000000000000000000000000yqerd";

// ---------- Success ----------

test("پاسخ 200 رسید کامل با مسافران می‌سازد", () => {
  const view = resolvePaymentView({
    authority: ok,
    status: "OK",
    httpStatus: 200,
    body: SUCCESS_BODY,
  });

  assert.equal(view.kind, "success");
  assert.equal(view.tone, "success");
  assert.equal(view.showRefundHint, false);
  assert.equal(view.canRetry, false);

  // Passengers must be kept and seats sorted
  assert.deepEqual(
    view.receipt.seats.map((s) => s.seatNumber),
    [5, 6],
  );
  assert.equal(view.receipt.seats[0].passenger.fullName, "سارا محمدی");
  assert.equal(view.receipt.seats[0].passenger.gender, "female");
  assert.equal(view.receipt.origin, "تهران");
  assert.equal(view.receipt.destination, "مشهد");
  assert.equal(view.receipt.busType, "VIP");
  assert.equal(view.receipt.totalAmount, 1700000);
  assert.equal(view.receipt.refId, "9876543210");
});

test("تأیید تکراری (200 + alreadyConfirmed) رسید را با پیام موفقیت نشان می‌دهد", () => {
  // Reported bug: the ticket had been issued correctly, but the page showed
  // "your ticket was issued earlier" with no receipt at all.
  const view = resolvePaymentView({
    authority: ok,
    status: "OK",
    httpStatus: 200,
    body: {
      success: true,
      message: "بلیط شما پیش‌تر صادر شده است.",
      data: { ...SUCCESS_BODY.data, alreadyConfirmed: true, status: "CONFIRMED" },
    },
  });

  assert.equal(view.kind, "success");
  assert.equal(view.tone, "success");
  // The receipt must be shown in full
  assert.ok(view.receipt, "رسید نباید خالی باشد");
  assert.deepEqual(
    view.receipt.seats.map((s) => s.seatNumber),
    [5, 6],
  );
  assert.equal(view.receipt.refId, "9876543210");
  // The confusing "earlier" wording is not shown to a user who just paid
  assert.doesNotMatch(view.message, /پیش‌تر/);
  assert.equal(view.message, "خرید بلیط با موفقیت انجام شد.");
  assert.equal(view.showRefundHint, false);
});

test("refId برابر صفر به رشته «0» تبدیل می‌شود نه رشته خالی", () => {
  const receipt = buildReceipt({
    ...SUCCESS_BODY.data,
    refId: 0,
  });
  assert.equal(receipt.refId, "0");
});

test("بدون مبدا/مقصد، رسید ساخته نمی‌شود", () => {
  assert.equal(buildReceipt({ seats: [], totalAmount: 100 }), null);
});

test("صندلی‌های عددی (شکل قدیمی) هم پذیرفته می‌شوند", () => {
  const receipt = buildReceipt({
    seats: [7, 2],
    totalAmount: 500,
    trip: { origin: "تهران", destination: "شیراز" },
  });

  assert.deepEqual(
    receipt.seats.map((s) => s.seatNumber),
    [2, 7],
  );
  assert.equal(receipt.seats[0].passenger, null);
});

// ---------- Cancelled by the user ----------

test("لغو در درگاه بدون درخواست به سرور تشخیص داده می‌شود", () => {
  assert.equal(isCancelledAtGateway("NOK"), true);
  assert.equal(isCancelledAtGateway("OK"), false);
  // A missing Status counts as cancelled, exactly like on the backend
  assert.equal(isCancelledAtGateway(null), true);
});

test("لغو توسط کاربر راهنمای بازگشت وجه نشان نمی‌دهد", () => {
  const view = resolvePaymentView({ authority: ok, status: "NOK" });

  assert.equal(view.kind, "cancelled");
  assert.equal(view.tone, "info");
  // Bug guard: a user who cancelled and paid nothing used to be shown
  // "the money will be returned within 72 hours"
  assert.equal(view.showRefundHint, false);
  assert.equal(view.canRetry, false);
});

// ---------- Error states ----------

test("پرداخت ردشده (402) راهنمای بازگشت وجه دارد ولی تلاش دوباره ندارد", () => {
  const view = resolvePaymentView({
    authority: ok,
    status: "OK",
    httpStatus: 402,
    body: { message: "پرداخت توسط درگاه تأیید نشد.", data: { status: "CANCELLED" } },
  });

  assert.equal(view.kind, "rejected");
  assert.equal(view.tone, "danger");
  assert.equal(view.message, "پرداخت توسط درگاه تأیید نشد.");
  assert.equal(view.showRefundHint, true);
  // The reservation is CANCELLED, so repeating the request is pointless
  assert.equal(view.canRetry, false);
});

test("اتمام مهلت (410) راهنمای بازگشت وجه دارد", () => {
  const view = resolvePaymentView({
    authority: ok,
    status: "OK",
    httpStatus: 410,
    body: { message: "مهلت پرداخت رزرو تمام شده است." },
  });

  assert.equal(view.kind, "expired");
  assert.equal(view.tone, "warning");
  // The user may have paid after the deadline, so money was in flight
  assert.equal(view.showRefundHint, true);
});

test("در دسترس نبودن درگاه (503) قابل تلاش دوباره است", () => {
  const view = resolvePaymentView({
    authority: ok,
    status: "OK",
    httpStatus: 503,
    body: { message: "درگاه پرداخت در دسترس نیست." },
  });

  assert.equal(view.kind, "gateway-down");
  assert.equal(view.canRetry, true);
  assert.equal(view.showRefundHint, true);
});

test("خطای سرور (500) و کد ناشناخته قابل تلاش دوباره‌اند", () => {
  for (const httpStatus of [500, 502, undefined]) {
    const view = resolvePaymentView({
      authority: ok,
      status: "OK",
      httpStatus,
      body: { message: "خطا در پردازش پرداخت." },
    });

    assert.equal(view.kind, "server-error");
    assert.equal(view.tone, "danger");
    assert.equal(view.canRetry, true);
  }
});

test("رزرو پیدا نشده (404) راهنمای بازگشت وجه ندارد", () => {
  const view = resolvePaymentView({
    authority: "unknown",
    status: "OK",
    httpStatus: 404,
    body: { message: "رزرو مورد نظر پیدا نشد." },
  });

  assert.equal(view.kind, "not-found");
  assert.equal(view.showRefundHint, false);
});

test("بدون Authority صفحه ورود نامعتبر نشان می‌دهد", () => {
  const view = resolvePaymentView({ authority: null, status: "OK" });

  assert.equal(view.kind, "missing-authority");
  assert.equal(view.tone, "warning");
  assert.equal(view.showRefundHint, false);
});

// ---------- 409: confirmed vs cancelled ----------

test("رزرو پیش‌تر تأییدشده (409 + CONFIRMED) خطا نیست", () => {
  const view = resolvePaymentView({
    authority: ok,
    status: "OK",
    httpStatus: 409,
    body: { message: 'این رزرو در وضعیت "CONFIRMED" است.', data: { status: "CONFIRMED" } },
  });

  assert.equal(view.kind, "already-confirmed");
  assert.equal(view.tone, "info");
  assert.equal(view.showRefundHint, false);
});

test("رزرو لغوشده با 409 هشدار می‌گیرد", () => {
  const view = resolvePaymentView({
    authority: ok,
    status: "OK",
    httpStatus: 409,
    body: { message: 'این رزرو در وضعیت "CANCELLED" است.', data: { status: "CANCELLED" } },
  });

  assert.equal(view.kind, "already-processed");
  assert.equal(view.tone, "warning");
});

// ---------- Demo mode ----------

test("حالت نمایشی Authority سندباکس زرین‌پال را می‌پذیرد", () => {
  // The same Authority seen on a real return from the sandbox
  assert.equal(isDemoVerifiable(ok, "OK"), true);
  assert.equal(isDemoVerifiable("DEMO-AUTHORITY", "OK"), true);
  assert.equal(isDemoVerifiable("A00000000000000000000000000000abcd", "OK"), true);
});

test("حالت نمایشی مقدار نامعتبر یا لغوشده را نمی‌پذیرد", () => {
  assert.equal(isDemoVerifiable(ok, "NOK"), false);
  assert.equal(isDemoVerifiable("abc", "OK"), false);
  assert.equal(isDemoVerifiable("", "OK"), false);
  assert.equal(isDemoVerifiable(null, "OK"), false);
  // B is not a valid Zarinpal prefix
  assert.equal(isDemoVerifiable("B00000000000000000000000000000abcd", "OK"), false);
});
