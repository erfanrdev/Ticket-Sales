// فقط نویسه‌های رقم را فارسی می‌کند؛ برای متن‌های ترکیبی مثل «21:30»
const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

export const toFaDigits = (value) =>
  String(value ?? "").replace(/\d/g, (d) => FA_DIGITS[Number(d)]);

// فرمت اعداد و قیمت به فارسی (ارقام فارسی + جداکننده هزارگان)
export const toFaNumber = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  if (Number.isNaN(num)) return toFaDigits(value);
  return num.toLocaleString("fa-IR");
};

export const formatPrice = (price) => `${toFaNumber(price)} تومان`;

// departureTimeShamsi از بک‌اند به شکل "jYYYY/jMM/jDD HH:mm:ss" می‌آید.
// برای اجزای تاریخ از toFaDigits استفاده می‌شود تا صفر اول ماه/روز حفظ شود
// (toFaNumber مقدار «09» را به «۹» تبدیل می‌کند).
export const splitShamsiDateTime = (shamsi) => {
  if (!shamsi) return { date: "—", time: "" };
  const [datePart, timePart = ""] = String(shamsi).split(" ");
  const [y, m, d] = datePart.split("/");
  const faDate =
    y && m && d
      ? `${toFaDigits(y)}/${toFaDigits(m)}/${toFaDigits(d)}`
      : toFaDigits(datePart);
  const time = timePart ? timePart.slice(0, 5) : "";
  return { date: faDate, time: time ? toFaDigits(time) : "" };
};

// شناسه‌ها (کد پیگیری، شماره موبایل) باید بدون جداکننده هزارگان نمایش داده شوند
export const formatId = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  return toFaDigits(String(value));
};

export const countAvailableSeats = (trip) =>
  (trip?.seats || []).filter((s) => s.status === "available").length;

// جنسیت در بک‌اند به‌صورت male/female ذخیره می‌شود و باید فارسی نمایش داده شود
export const formatGender = (value) => {
  if (value === "male") return "مرد";
  if (value === "female") return "زن";
  return "";
};
