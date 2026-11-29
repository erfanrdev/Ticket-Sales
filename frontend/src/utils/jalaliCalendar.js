import jalaali from "jalaali-js";

// Jalali calendar helpers shared by the date picker and the forms.
// Pure functions only (no React, no DOM) so they can be unit-tested with node:test.
//
// Note: jalaali-js is CommonJS and node's ESM loader only exposes its default
// export, so the namespace is imported as a default and used as jalaali.xxx.
// Named imports would work under Vite but break in plain node.

export const JALALI_MONTHS = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
];

// The Persian week starts on Saturday, so the grid columns are ordered from it.
export const WEEKDAYS_SHORT = ["ش", "ی", "د", "س", "چ", "پ", "ج"];

export const pad2 = (n) => String(n).padStart(2, "0");

// "Now" on the Iranian wall clock, not the browser's timezone. Without this,
// anything comparing against "today" is shifted by the offset when the app is
// used from outside Iran. hourCycle h23 keeps midnight as 00 (not 24).
export function nowInTehran() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date())
    .split(", ");

  const [gy, gm, gd] = parts[0].split("-").map(Number);
  const j = jalaali.toJalaali(gy, gm, gd);

  return {
    jy: j.jy,
    jm: j.jm,
    jd: j.jd,
    time: (parts[1] || "00:00:00").slice(0, 5),
  };
}

export function todayInTehran() {
  const { jy, jm, jd } = nowInTehran();
  return { jy, jm, jd };
}

// A single comparable number for a Jalali date, so range checks are trivial.
export const jalaliStamp = ({ jy, jm, jd }) => jy * 10000 + jm * 100 + jd;

export const formatJalaliDate = ({ jy, jm, jd }) =>
  `${jy}/${pad2(jm)}/${pad2(jd)}`;

// Accepts "1404/09/08" (the format used across the app) and tolerates dashes.
// Returns null for anything that is not a real Jalali date, so 1404/12/30 is
// rejected (1404 is not a leap year) while 1403/12/30 is accepted.
export function parseJalaliDate(value) {
  if (!value) return null;
  if (typeof value === "object") {
    if (!value.jy || !value.jm || !value.jd) return null;
    return jalaali.isValidJalaaliDate(value.jy, value.jm, value.jd)
      ? { jy: value.jy, jm: value.jm, jd: value.jd }
      : null;
  }

  const match = String(value)
    .trim()
    .match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (!match) return null;

  const jy = Number(match[1]);
  const jm = Number(match[2]);
  const jd = Number(match[3]);

  return jalaali.isValidJalaaliDate(jy, jm, jd) ? { jy, jm, jd } : null;
}

export const monthLength = (jy, jm) => jalaali.jalaaliMonthLength(jy, jm);

// Weekday of the first day of the month, counted from Saturday (= 0).
// Built through UTC noon so the result never depends on the local timezone.
export function firstWeekdayOffset(jy, jm) {
  const { gy, gm, gd } = jalaali.toGregorian(jy, jm, 1);
  const jsDay = new Date(Date.UTC(gy, gm - 1, gd, 12)).getUTCDay(); // 0 = Sunday
  return (jsDay + 1) % 7; // Saturday -> 0, Friday -> 6
}

// Cells for the month grid: leading/trailing nulls plus the day numbers.
// Always a whole number of weeks so the rows line up.
export function buildCalendarGrid(jy, jm) {
  const cells = [];
  const offset = firstWeekdayOffset(jy, jm);

  for (let i = 0; i < offset; i += 1) cells.push(null);
  for (let d = 1; d <= monthLength(jy, jm); d += 1) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  return cells;
}

// An out-of-range day (e.g. 31 Esfand) moves to the last valid day of the
// month instead of becoming an invalid date.
export function clampDay(jy, jm, jd) {
  if (!jd || jd < 1) return 1;
  return Math.min(jd, monthLength(jy, jm));
}

// Move by a number of months, keeping the day clamped to the target month.
export function shiftMonth(date, delta) {
  let jy = date.jy;
  let jm = date.jm + delta;

  while (jm < 1) {
    jm += 12;
    jy -= 1;
  }
  while (jm > 12) {
    jm -= 12;
    jy += 1;
  }

  return { jy, jm, jd: clampDay(jy, jm, date.jd) };
}

// Inclusive range check; min/max may be omitted, a string or a date object.
export function isInRange(date, min, max) {
  const target = parseJalaliDate(date);
  if (!target) return false;

  const stamp = jalaliStamp(target);

  if (min) {
    const from = parseJalaliDate(min);
    if (from && stamp < jalaliStamp(from)) return false;
  }
  if (max) {
    const to = parseJalaliDate(max);
    if (to && stamp > jalaliStamp(to)) return false;
  }

  return true;
}

// The months selectable for a year, limited by the min/max bounds.
export function selectableMonths(jy, min, max) {
  const from = min ? parseJalaliDate(min) : null;
  const to = max ? parseJalaliDate(max) : null;

  const first = from && from.jy === jy ? from.jm : 1;
  const last = to && to.jy === jy ? to.jm : 12;

  const months = [];
  for (let m = first; m <= last; m += 1) months.push(m);
  return months;
}

// The years selectable between the bounds (inclusive), always including the
// year of the current value so a valid selection is never hidden.
export function selectableYears(min, max, current) {
  const from = min ? parseJalaliDate(min) : null;
  const to = max ? parseJalaliDate(max) : null;

  let firstYear = from ? from.jy : todayInTehran().jy - 1;
  let lastYear = to ? to.jy : todayInTehran().jy + 1;

  if (current) {
    const cur = parseJalaliDate(current);
    if (cur) {
      firstYear = Math.min(firstYear, cur.jy);
      lastYear = Math.max(lastYear, cur.jy);
    }
  }

  const years = [];
  for (let y = firstYear; y <= lastYear; y += 1) years.push(y);
  return years;
}
