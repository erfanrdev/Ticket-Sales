const moment = require("moment-jalaali");

// The whole system runs on the Iranian calendar and clock. Without pinning the
// timezone, displayed departure times and the date search filter were shifted by
// the offset (3:30).
const APP_TIMEZONE = process.env.APP_TIMEZONE || "Asia/Tehran";

// Returns the date and time parts of an instant in the app timezone
const partsInAppTimezone = (date) => {
  // new Date(null) is the epoch, not Invalid Date, so this is checked explicitly
  if (date === null || date === undefined || date === "") return null;

  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;

  // en-CA with hourCycle h23 yields "YYYY-MM-DD, HH:mm:ss" (hours 00-23)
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

// Offset in milliseconds between the app timezone and UTC at a given instant.
// Iran no longer observes DST, but this calculation is correct for any zone.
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

// The UTC instant matching a wall-clock time in the app timezone.
// Iterated twice so it is also correct across a DST transition.
const zonedTimeToUtc = (year, month, day, hour, minute, second, millis = 0) => {
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second, millis);
  let guess = new Date(asUtc - timezoneOffsetMs(new Date(asUtc)));
  guess = new Date(asUtc - timezoneOffsetMs(guess));
  return guess;
};

// Gregorian to Jalali using the real Iranian local time (not UTC)
const miladiToShamsi = (date) => {
  const parts = partsInAppTimezone(date);
  if (!parts) return "";

  // The calendar conversion depends only on the date parts, so building moment
  // from those numbers makes the result independent of the server timezone.
  return moment({
    year: parts.year,
    month: parts.month - 1,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  }).format("jYYYY/jMM/jDD HH:mm:ss");
};

// Convert a Jalali date (jYYYY/jMM/jDD) to a Gregorian YYYY-MM-DD string
const shamsiToMiladi = (date) => {
  const text = String(date ?? "").trim();
  if (!text) return null;

  const jDate = moment(text, "jYYYY/jMM/jDD", true);
  if (!jDate || !jDate.isValid()) return null;
  return jDate.format("YYYY-MM-DD");
};

// A Jalali day as real UTC instants - for filtering departureTime correctly
const shamsiDayRange = (jalaliDate) => {
  const miladiDate = shamsiToMiladi(jalaliDate);
  if (!miladiDate) return null;

  const [year, month, day] = miladiDate.split("-").map(Number);

  return {
    start: zonedTimeToUtc(year, month, day, 0, 0, 0, 0),
    end: zonedTimeToUtc(year, month, day, 23, 59, 59, 999),
  };
};

// Convert a Jalali date and time to a real UTC instant.
// The frontend sends the wall-clock time the admin intended and the server (not
// the browser) resolves it against the app timezone, so the result does not
// depend on where the admin is.
const SHAMSI_DATETIME_FORMATS = [
  "jYYYY/jMM/jDD HH:mm:ss",
  "jYYYY/jMM/jDD HH:mm",
  "jYYYY/jMM/jDD",
];

const shamsiDateTimeToUtc = (value) => {
  const text = String(value ?? "").trim();
  if (!text) return null;

  // Note: with an array of formats in strict mode, moment-jalaali returns
  // undefined for invalid input, so the formats are tried one by one.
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
