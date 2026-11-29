import test from "node:test";
import assert from "node:assert/strict";
import jalaali from "jalaali-js";

import {
  JALALI_MONTHS,
  WEEKDAYS_SHORT,
  buildCalendarGrid,
  clampDay,
  formatJalaliDate,
  isInRange,
  jalaliStamp,
  monthLength,
  nowInTehran,
  parseJalaliDate,
  selectableMonths,
  selectableYears,
  shiftMonth,
  todayInTehran,
  firstWeekdayOffset,
} from "../src/utils/jalaliCalendar.js";

test("طول ماه‌های شمسی درست است (۳۱، ۳۰ و اسفند کبیسه/غیرکبیسه)", () => {
  assert.equal(monthLength(1404, 1), 31);
  assert.equal(monthLength(1404, 6), 31);
  assert.equal(monthLength(1404, 7), 30);
  assert.equal(monthLength(1404, 9), 30);
  // 1404 is not a Jalaali leap year, 1403 is
  assert.equal(monthLength(1404, 12), 29);
  assert.equal(monthLength(1403, 12), 30);
});

test("parseJalaliDate هر دو جداکننده را می‌پذیرد و تاریخ نامعتبر را رد می‌کند", () => {
  assert.deepEqual(parseJalaliDate("1404/09/08"), { jy: 1404, jm: 9, jd: 8 });
  assert.deepEqual(parseJalaliDate("1404-09-08"), { jy: 1404, jm: 9, jd: 8 });
  assert.deepEqual(parseJalaliDate("1404/9/8"), { jy: 1404, jm: 9, jd: 8 });

  // 1404/12/30 does not exist
  assert.equal(parseJalaliDate("1404/12/30"), null);
  assert.deepEqual(parseJalaliDate("1403/12/30"), { jy: 1403, jm: 12, jd: 30 });

  assert.equal(parseJalaliDate("1404/13/01"), null);
  assert.equal(parseJalaliDate("1404/00/10"), null);
  assert.equal(parseJalaliDate("abc"), null);
  assert.equal(parseJalaliDate(""), null);
  assert.equal(parseJalaliDate(null), null);
  assert.equal(parseJalaliDate("09/08/1404"), null);
});

test("formatJalaliDate صفر اول ماه و روز را حفظ می‌کند", () => {
  assert.equal(formatJalaliDate({ jy: 1404, jm: 9, jd: 8 }), "1404/09/08");
  assert.equal(formatJalaliDate({ jy: 1404, jm: 12, jd: 1 }), "1404/12/01");
  // Round-trips without losing information
  assert.deepEqual(parseJalaliDate(formatJalaliDate({ jy: 1405, jm: 1, jd: 31 })), {
    jy: 1405,
    jm: 1,
    jd: 31,
  });
});

test("اولین روز هفته با شنبه شروع می‌شود (لنگرهای تقویمی راستی‌آزمایی‌شده)", () => {
  // 1 Farvardin 1404 == 2025-03-21 == Friday, so the seventh column
  assert.equal(firstWeekdayOffset(1404, 1), 6);
  // 1 Farvardin 1403 == 2024-03-20 == Wednesday
  assert.equal(firstWeekdayOffset(1403, 1), 4);
  // 1 Azar 1404 == 2025-11-22 == Saturday, so the first column
  assert.equal(firstWeekdayOffset(1404, 9), 0);
  // 1 Farvardin 1405 == 2026-03-21 == Saturday
  assert.equal(firstWeekdayOffset(1405, 1), 0);
});

test("جدول روزها تعداد هفته کامل و همه روزها را به ترتیب دارد", () => {
  for (const [jy, jm, expectedDays] of [
    [1404, 1, 31],
    [1404, 9, 30],
    [1404, 12, 29],
    [1403, 12, 30],
  ]) {
    const grid = buildCalendarGrid(jy, jm);
    const days = grid.filter((c) => c !== null);

    assert.equal(grid.length % 7, 0, `طول جدول ${jy}/${jm} باید مضرب ۷ باشد`);
    assert.equal(days.length, expectedDays);
    assert.deepEqual(days, Array.from({ length: expectedDays }, (_, i) => i + 1));

    // The leading blanks must be exactly the offset of the first day
    const offset = firstWeekdayOffset(jy, jm);
    assert.deepEqual(grid.slice(0, offset), new Array(offset).fill(null));
    assert.equal(grid[offset], 1);
  }
});

test("clampDay روز نامعتبر را به آخرین روز معتبر ماه منتقل می‌کند", () => {
  assert.equal(clampDay(1404, 12, 31), 29);
  assert.equal(clampDay(1403, 12, 31), 30);
  assert.equal(clampDay(1404, 7, 31), 30);
  assert.equal(clampDay(1404, 1, 31), 31);
  assert.equal(clampDay(1404, 1, 0), 1);
  assert.equal(clampDay(1404, 1, -5), 1);
});

test("shiftMonth از مرز سال عبور می‌کند و روز را clamp می‌کند", () => {
  assert.deepEqual(shiftMonth({ jy: 1404, jm: 12, jd: 15 }, 1), {
    jy: 1405,
    jm: 1,
    jd: 15,
  });
  assert.deepEqual(shiftMonth({ jy: 1404, jm: 1, jd: 15 }, -1), {
    jy: 1403,
    jm: 12,
    jd: 15,
  });
  // 30 Bahman plus one month lands on 29 Esfand 1404, a non-leap Esfand
  assert.deepEqual(shiftMonth({ jy: 1404, jm: 11, jd: 30 }, 1), {
    jy: 1404,
    jm: 12,
    jd: 29,
  });
  assert.deepEqual(shiftMonth({ jy: 1404, jm: 9, jd: 8 }, 12), {
    jy: 1405,
    jm: 9,
    jd: 8,
  });
  assert.deepEqual(shiftMonth({ jy: 1404, jm: 9, jd: 8 }, -12), {
    jy: 1403,
    jm: 9,
    jd: 8,
  });
});

test("isInRange بازه را بسته (inclusive) می‌سنجد", () => {
  const date = { jy: 1404, jm: 9, jd: 8 };

  assert.equal(isInRange(date, "1404/09/08", "1404/09/08"), true);
  assert.equal(isInRange(date, "1404/09/01", "1404/09/30"), true);
  assert.equal(isInRange(date, "1404/09/09", null), false);
  assert.equal(isInRange(date, null, "1404/09/07"), false);
  assert.equal(isInRange(date, null, null), true);
  // Invalid input is always out of range
  assert.equal(isInRange(null, null, null), false);
  assert.equal(isInRange("1404/12/30", null, null), false);
});

test("jalaliStamp ترتیب تاریخ‌ها را درست می‌سازد", () => {
  assert.ok(jalaliStamp({ jy: 1404, jm: 9, jd: 8 }) < jalaliStamp({ jy: 1404, jm: 9, jd: 9 }));
  assert.ok(jalaliStamp({ jy: 1404, jm: 9, jd: 30 }) < jalaliStamp({ jy: 1404, jm: 10, jd: 1 }));
  assert.ok(jalaliStamp({ jy: 1404, jm: 12, jd: 29 }) < jalaliStamp({ jy: 1405, jm: 1, jd: 1 }));
});

test("selectableYears و selectableMonths به کران‌ها احترام می‌گذارند", () => {
  assert.deepEqual(selectableYears("1404/09/08", "1406/09/08"), [1404, 1405, 1406]);

  // In the lower bound year the months start at that month
  assert.deepEqual(selectableMonths(1405, "1405/09/07", "1406/09/07"), [9, 10, 11, 12]);
  // In the upper bound year the months end at that month
  assert.deepEqual(selectableMonths(1406, "1405/09/07", "1406/09/07"), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  // A middle year offers all twelve months
  assert.equal(selectableMonths(1405, null, null).length, 12);
});

test("nowInTehran ساعت ایران را با hourCycle h23 برمی‌گرداند", () => {
  const now = nowInTehran();

  assert.ok(Number.isInteger(now.jy) && now.jy > 1400);
  assert.ok(now.jm >= 1 && now.jm <= 12);
  assert.ok(now.jd >= 1 && now.jd <= monthLength(now.jy, now.jm));
  assert.match(now.time, /^([01]\d|2[0-3]):[0-5]\d$/);

  // The date must match an independent path (Intl for Tehran plus a direct conversion)
  const [gy, gm, gd] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(new Date())
    .split("-")
    .map(Number);

  const expected = jalaali.toJalaali(gy, gm, gd);
  assert.equal(now.jy, expected.jy);
  assert.equal(now.jm, expected.jm);
  assert.equal(now.jd, expected.jd);

  // The reference must be Iran, not the server or browser time zone
  const utcDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  assert.match(utcDate, /^\d{4}-\d{2}-\d{2}$/);

  // todayInTehran returns the date parts only
  const today = todayInTehran();
  assert.deepEqual(Object.keys(today).sort(), ["jd", "jm", "jy"]);
  assert.equal(today.jy, now.jy);
  assert.equal(today.jm, now.jm);
  assert.equal(today.jd, now.jd);
});

test("نام ماه‌ها و روزهای هفته فارسی و کامل است", () => {
  assert.equal(JALALI_MONTHS.length, 12);
  assert.equal(JALALI_MONTHS[0], "فروردین");
  assert.equal(JALALI_MONTHS[11], "اسفند");
  assert.equal(WEEKDAYS_SHORT.length, 7);
  assert.equal(WEEKDAYS_SHORT[0], "ش");
  assert.equal(WEEKDAYS_SHORT[6], "ج");
});
