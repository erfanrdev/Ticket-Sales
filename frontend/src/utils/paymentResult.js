// نگاشت پاسخ بک‌اند به یک «مدل نمایش» برای صفحه نتیجه پرداخت.
//
// بک‌اند برای GET /trips/checkPayment چند حالت متفاوت برمی‌گرداند
// (200/400/402/404/409/410/500/503) و هر کدام نیاز به پیام، لحن و اقدام
// متفاوتی دارند. این ماژول خالص است (بدون React و DOM) تا با node:test سنجیده شود.

// تنها در این حالت‌ها کاربر به درگاه رفته و ممکن است پول کسر شده باشد،
// پس راهنمای بازگشت وجه لازم است.
const MAY_HAVE_PAID = new Set([
  "rejected", // 402 — درگاه پرداخت را تأیید نکرد
  "expired", // 410 — پرداخت بعد از پایان مهلت انجام شده
  "gateway-down", // 503 — تأیید پرداخت ممکن نشد
  "server-error", // 500 — خطا در میانه‌ی پردازش
]);

// تلاش دوباره فقط وقتی معنا دارد که رزرو هنوز PENDING مانده باشد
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

// ساخت رسید از پاسخ موفق؛ null اگر داده‌ی کافی برای نمایش سفر نباشد.
// بر خلاف نسخه‌ی پیشین، اطلاعات مسافران هم نگه داشته می‌شود.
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

// تشخیص اینکه آیا کاربر در درگاه پرداخت را لغو کرده است.
// شرط دقیقاً همان شرط بک‌اند است (status !== "OK") تا نبودِ Status هم یکسان
// رفتار شود و درخواست بی‌فایده به سرور نرود.
export function isCancelledAtGateway(status) {
  return status !== "OK";
}

// در حالت نمایشی، علاوه بر DEMO-AUTHORITY هر Authority با شکل واقعی زرین‌پال
// (شروع با A برای درگاه اصلی یا S برای سندباکس، با دست‌کم ۲۰ نویسه) پذیرفته
// می‌شود؛ وگرنه بازگشت از درگاه واقعی بدون بک‌اند «لغو شد» نشان می‌داد.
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

  // بدون کد Authority اصلاً قابل پیگیری نیست
  if (!authority) return make("missing-authority");

  // لغو در درگاه: پولی کسر نشده، پس راهنمای بازگشت وجه نشان داده نمی‌شود
  if (isCancelledAtGateway(status)) return make("cancelled");

  if (httpStatus === 200) {
    const receipt = buildReceipt(body?.data);

    // اگر همین رزرو پیش‌تر تأیید شده باشد (رفرش صفحه، دکمه برگشت، یا فراخوانی
    // دوباره در حالت StrictMode)، بک‌اند همان رسید را idempotent برمی‌گرداند.
    // عبارت «پیش‌تر صادر شده» برای کاربری که همین الان پرداخت کرده گیج‌کننده
    // است، پس رسید با همان پیام استاندارد موفقیت نمایش داده می‌شود.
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
    // اگر رزرو پیش‌تر CONFIRMED شده، بلیط صادر شده و این یک خطا نیست؛
    // کاربر احتمالاً صفحه را رفرش کرده یا دوباره از درگاه برگشته است.
    if (String(data.status || "").toUpperCase() === "CONFIRMED") {
      return make("already-confirmed");
    }
    return make("already-processed");
  }

  if (httpStatus === 503) return make("gateway-down");

  // 400 (بدون Authority یا وضعیت نامعتبر) و هر کد ناشناخته دیگر
  return make("server-error");
}
