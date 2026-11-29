// Maps the backend response to a view model for the payment result page.
//
// GET /trips/checkPayment can return several different outcomes
// (200/400/402/404/409/410/500/503) and each needs its own message, tone and
// actions. This module is pure (no React, no DOM) so it can be unit-tested.

// Only in these states did the user reach the gateway, so money may have moved
// and the refund hint is needed.
const MAY_HAVE_PAID = new Set([
  "rejected", // 402 — درگاه پرداخت را تأیید نکرد
  "expired", // 410 — پرداخت بعد از پایان مهلت انجام شده
  "gateway-down", // 503 — تأیید پرداخت ممکن نشد
  "server-error", // 500 — خطا در میانه‌ی پردازش
]);

// A retry only makes sense while the reservation is still PENDING
const RETRYABLE = new Set(["gateway-down", "server-error"]);

const VIEW_BY_KIND = {
  success: {
    tone: "success",
    icon: "✅",
    title: "پرداخت با موفقیت انجام شد",
  },
  "already-confirmed": {
    tone: "info",
    icon: "🎫",
    title: "بلیط شما پیش‌تر صادر شده است",
  },
  cancelled: {
    tone: "info",
    icon: "↩️",
    title: "پرداخت لغو شد",
  },
  expired: {
    tone: "warning",
    icon: "⌛",
    title: "مهلت پرداخت به پایان رسیده است",
  },
  rejected: {
    tone: "danger",
    icon: "❌",
    title: "پرداخت تأیید نشد",
  },
  "already-processed": {
    tone: "warning",
    icon: "⚠️",
    title: "این رزرو قبلاً پردازش شده است",
  },
  "not-found": {
    tone: "warning",
    icon: "🔍",
    title: "رزرو پیدا نشد",
  },
  "gateway-down": {
    tone: "warning",
    icon: "📡",
    title: "درگاه پرداخت در دسترس نیست",
  },
  "missing-authority": {
    tone: "warning",
    icon: "🔗",
    title: "ورود نامعتبر به این صفحه",
  },
  "server-error": {
    tone: "danger",
    icon: "⚠️",
    title: "خطا در پردازش پرداخت",
  },
};

// Build the receipt from a successful response; null when there is not enough
// data to show a trip. Unlike the previous version, passengers are kept.
export function buildReceipt(data = {}) {
  const trip = data.trip || data;
  if (!trip?.origin || !trip?.destination) return null;

  const seats = (data.seats || [])
    .map((seat) => {
      const seatNumber = typeof seat === "number" ? seat : seat?.seatNumber;
      if (typeof seatNumber !== "number") return null;
      return { seatNumber, passenger: seat?.passenger || null };
    })
    .filter(Boolean)
    .sort((a, b) => a.seatNumber - b.seatNumber);

  return {
    origin: trip.origin,
    destination: trip.destination,
    busNumber: trip.busNumber || "",
    busType: trip.busType || "",
    departureTimeShamsi: trip.departureTimeShamsi || "",
    seats,
    totalAmount: Number(data.totalAmount) || 0,
    buyerMobile: data.buyerMobile || "",
    refId: data.refId === undefined || data.refId === null ? "" : String(data.refId),
    reservationId: data.reservationId || "",
  };
}

// Detect whether the user cancelled at the gateway.
// The condition is exactly the backend's (status !== "OK") so a missing Status
// behaves the same and no pointless request is sent.
export function isCancelledAtGateway(status) {
  return status !== "OK";
}

// In demo mode, besides DEMO-AUTHORITY any real-looking Zarinpal Authority is
// accepted (A for live or S for sandbox, at least 20 characters); otherwise a
// return from the real gateway without a backend showed "cancelled".
export function isDemoVerifiable(authority, status) {
  if (status !== "OK") return false;
  if (authority === "DEMO-AUTHORITY") return true;
  return /^[AS][0-9A-Za-z]{20,}$/.test(String(authority || ""));
}

export function resolvePaymentView({ authority, status, httpStatus, body } = {}) {
  const message = body?.message || "";
  const data = body?.data || {};

  const make = (kind, overrides = {}) => {
    const base = VIEW_BY_KIND[kind] || VIEW_BY_KIND["server-error"];
    return {
      kind,
      tone: base.tone,
      icon: base.icon,
      title: base.title,
      message: message || overrides.message || "",
      showRefundHint: MAY_HAVE_PAID.has(kind),
      canRetry: RETRYABLE.has(kind),
      receipt: null,
      ...overrides,
    };
  };

  // Without an Authority code there is nothing to look up at all
  if (!authority) return make("missing-authority");

  // Cancelled at the gateway: no money was taken, so no refund hint is shown
  if (isCancelledAtGateway(status)) return make("cancelled");

  if (httpStatus === 200) {
    const receipt = buildReceipt(body?.data);

    // If this reservation was already confirmed (page refresh, back button, or a
    // second call under StrictMode) the backend returns the same receipt
    // idempotently. "Issued earlier" would confuse a user who just paid, so the
    // receipt is shown with the standard success message.
    if (data.alreadyConfirmed) {
      return make("success", {
        receipt,
        message: "خرید بلیط با موفقیت انجام شد.",
      });
    }

    return make("success", { receipt });
  }

  if (httpStatus === 402) return make("rejected");

  if (httpStatus === 404) return make("not-found");

  if (httpStatus === 410) return make("expired");

  if (httpStatus === 409) {
    // If the reservation was confirmed earlier, the ticket exists and this is not an
    // error; the user probably refreshed or came back from the gateway again.
    if (String(data.status || "").toUpperCase() === "CONFIRMED") {
      return make("already-confirmed");
    }
    return make("already-processed");
  }

  if (httpStatus === 503) return make("gateway-down");

  // 400 (missing Authority or invalid status) and any other unknown code
  return make("server-error");
}
