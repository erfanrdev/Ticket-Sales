const moment = require("moment-jalaali");

// کل سامانه بر پایه تقویم و ساعت ایران کار می‌کند. بدون ثابت کردن منطقه زمانی،
// نمایش ساعت حرکت و فیلتر جستجوی تاریخ به اندازه اختلاف ساعت (۳:۳۰) جابه‌جا می‌شد.
const APP_TIMEZONE = process.env.APP_TIMEZONE || "Asia/Tehran";

// اجزای تاریخ و ساعتِ یک لحظه را در منطقه زمانی برنامه برمی‌گرداند
const partsInAppTimezone = (date) => {
  // new Date(null) برابر epoch می‌شود نه Invalid Date، پس صراحتاً بررسی می‌کنیم
  if (date === null || date === undefined || date === "") return null;

  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;

  // en-CA با hourCycle h23 خروجی «YYYY-MM-DD, HH:mm:ss» می‌دهد (ساعت ۰۰ تا ۲۳)
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(d);

  const [datePart, timePart] = formatted.split(", ");
  const [year, month, day] = datePart.split("-").map(Number);
  const [hour, minute, second] = (timePart || "00:00:00").split(":").map(Number);

  return { year, month, day, hour, minute, second };
};

// اختلاف (به میلی‌ثانیه) بین منطقه زمانی برنامه و UTC در یک لحظه مشخص.
// ایران دیگر ساعت تابستانی ندارد، ولی این محاسبه برای هر منطقه زمانی درست است.
const timezoneOffsetMs = (atMoment) => {
  const parts = partsInAppTimezone(atMoment);
  if (!parts) return 0;
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  const withoutMillis = Math.floor(atMoment.getTime() / 1000) * 1000;
  return asUtc - withoutMillis;
};

// لحظه UTC متناظر با یک ساعت دیواری در منطقه زمانی برنامه.
// دو بار تکرار می‌شود تا در مرز تغییر ساعت تابستانی هم درست باشد.
const zonedTimeToUtc = (year, month, day, hour, minute, second, millis = 0) => {
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second, millis);
  let guess = new Date(asUtc - timezoneOffsetMs(new Date(asUtc)));
  guess = new Date(asUtc - timezoneOffsetMs(guess));
  return guess;
};

// تبدیل میلادی به شمسی با ساعت واقعی ایران (نه UTC)
const miladiToShamsi = (date) => {
  const parts = partsInAppTimezone(date);
  if (!parts) return "";

  // تبدیل تقویمی صرفاً به اجزای تاریخ بستگی دارد، پس ساختن moment از
  // همین اعداد نتیجه را مستقل از منطقه زمانی سرور می‌کند.
  return moment({
    year: parts.year,
    month: parts.month - 1,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  }).format("jYYYY/jMM/jDD HH:mm:ss");
};

// تبدیل تاریخ شمسی (jYYYY/jMM/jDD) به رشته میلادی YYYY-MM-DD
const shamsiToMiladi = (date) => {
  const text = String(date ?? "").trim();
  if (!text) return null;

  const jDate = moment(text, "jYYYY/jMM/jDD", true);
  if (!jDate || !jDate.isValid()) return null;
  return jDate.format("YYYY-MM-DD");
};

// بازه یک روز شمسی به‌صورت لحظه‌های واقعی UTC — برای فیلتر درست روی departureTime
const shamsiDayRange = (jalaliDate) => {
  const miladiDate = shamsiToMiladi(jalaliDate);
  if (!miladiDate) return null;

  const [year, month, day] = miladiDate.split("-").map(Number);

  return {
    start: zonedTimeToUtc(year, month, day, 0, 0, 0, 0),
    end: zonedTimeToUtc(year, month, day, 23, 59, 59, 999),
  };
};

// تبدیل «تاریخ و ساعت شمسی» به لحظه واقعی UTC.
// فرانت ساعت دیواری موردنظر مدیر را می‌فرستد و سرور (نه مرورگر) آن را
// به منطقه زمانی برنامه نسبت می‌دهد؛ بنابراین نتیجه به مکان مدیر وابسته نیست.
const SHAMSI_DATETIME_FORMATS = [
  "jYYYY/jMM/jDD HH:mm:ss",
  "jYYYY/jMM/jDD HH:mm",
  "jYYYY/jMM/jDD",
];

const shamsiDateTimeToUtc = (value) => {
  const text = String(value ?? "").trim();
  if (!text) return null;

  // نکته: moment-jalaali با «آرایه» فرمت‌ها در حالت strict برای ورودی نامعتبر
  // مقدار undefined برمی‌گرداند، پس فرمت‌ها را یکی‌یکی آزمایش می‌کنیم.
  let parsed = null;
  for (const format of SHAMSI_DATETIME_FORMATS) {
    const candidate = moment(text, format, true);
    if (candidate && candidate.isValid()) {
      parsed = candidate;
      break;
    }
  }

  if (!parsed) return null;

  return zonedTimeToUtc(
    parsed.year(),
    parsed.month() + 1,
    parsed.date(),
    parsed.hour(),
    parsed.minute(),
    parsed.second(),
  );
};

module.exports = {
  APP_TIMEZONE,
  miladiToShamsi,
  shamsiToMiladi,
  shamsiDayRange,
  shamsiDateTimeToUtc,
};
