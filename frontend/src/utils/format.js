// Converts only digit characters; for mixed text such as "21:30"
const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

export const toFaDigits = (value) =>
  String(value ?? "").replace(/\d/g, (d) => FA_DIGITS[Number(d)]);

// Persian number and price formatting (Persian digits + thousands separator)
export const toFaNumber = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  if (Number.isNaN(num)) return toFaDigits(value);
  return num.toLocaleString("fa-IR");
};

export const formatPrice = (price) => `${toFaNumber(price)} تومان`;

// departureTimeShamsi comes from the backend as "jYYYY/jMM/jDD HH:mm:ss".
// toFaDigits is used for the date parts to keep the leading zero of month/day
// (toFaNumber would turn "09" into a single digit).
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

// Identifiers (tracking code, mobile number) must be shown without separators
export const formatId = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  return toFaDigits(String(value));
};

export const countAvailableSeats = (trip) =>
  (trip?.seats || []).filter((s) => s.status === "available").length;

// Gender is stored as male/female on the backend and shown in Persian
export const formatGender = (value) => {
  if (value === "male") return "مرد";
  if (value === "female") return "زن";
  return "";
};
