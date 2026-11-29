import { useEffect, useMemo, useRef, useState } from "react";
import {
  JALALI_MONTHS,
  WEEKDAYS_SHORT,
  buildCalendarGrid,
  formatJalaliDate,
  isInRange,
  jalaliStamp,
  parseJalaliDate,
  selectableMonths,
  selectableYears,
  shiftMonth,
  todayInTehran,
} from "../utils/jalaliCalendar";
import { toFaDigits } from "../utils/format";

// The popup window itself: month/year selects plus a day grid, so one control
// picks the year, the month and the day together.
// Exported separately from the trigger so the window can be rendered and
// asserted on its own.
export function CalendarDialog({
  view,
  setView,
  selected,
  today,
  min = null,
  max = null,
  onPick,
  onClear,
  onClose,
  label,
}) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };

    document.addEventListener("keydown", onKey);
    // Keep the page behind from scrolling while the window is open
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const grid = useMemo(
    () => buildCalendarGrid(view.jy, view.jm),
    [view.jy, view.jm],
  );
  const years = selectableYears(min, max, view);
  const months = selectableMonths(view.jy, min, max);

  const minStamp = min ? jalaliStamp(parseJalaliDate(min)) : null;
  const maxStamp = max ? jalaliStamp(parseJalaliDate(max)) : null;
  const viewStamp = jalaliStamp(view);
  // Month navigation stops at the bounds so the picker cannot show an empty month
  const canPrev = minStamp === null || viewStamp > minStamp;
  const canNext = maxStamp === null || viewStamp < maxStamp;

  return (
    <div
      className="dp-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="dp-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={label || "انتخاب تاریخ"}
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="dp-header">
          <button
            type="button"
            className="dp-nav"
            onClick={() => setView((v) => shiftMonth(v, 1))}
            disabled={!canNext}
            aria-label="ماه بعد"
          >
            ›
          </button>

          <div className="dp-selects">
            <select
              value={view.jm}
              onChange={(e) =>
                setView((v) => ({ ...v, jm: Number(e.target.value), jd: 1 }))
              }
              aria-label="ماه"
            >
              {months.map((m) => (
                <option key={m} value={m}>
                  {JALALI_MONTHS[m - 1]}
                </option>
              ))}
            </select>

            <select
              value={view.jy}
              onChange={(e) =>
                setView((v) => ({ ...v, jy: Number(e.target.value), jd: 1 }))
              }
              aria-label="سال"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {toFaDigits(y)}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="dp-nav"
            onClick={() => setView((v) => shiftMonth(v, -1))}
            disabled={!canPrev}
            aria-label="ماه قبل"
          >
            ‹
          </button>
        </div>

        <div className="dp-weekdays">
          {WEEKDAYS_SHORT.map((w, i) => (
            <span key={`${w}${i}`}>{w}</span>
          ))}
        </div>

        <div className="dp-grid">
          {grid.map((day, i) => {
            if (!day) return <span key={`blank-${i}`} className="dp-blank" />;

            const date = { jy: view.jy, jm: view.jm, jd: day };
            const isSelected =
              Boolean(selected) && jalaliStamp(selected) === jalaliStamp(date);
            const isToday = jalaliStamp(today) === jalaliStamp(date);
            const enabled = isInRange(date, min, max);

            return (
              <button
                type="button"
                key={day}
                className={[
                  "dp-day",
                  isSelected ? "dp-day-selected" : "",
                  isToday && !isSelected ? "dp-day-today" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => onPick(day)}
                disabled={!enabled}
                aria-current={isSelected ? "date" : undefined}
              >
                {toFaDigits(day)}
              </button>
            );
          })}
        </div>

        <div className="dp-footer">
          {onClear && selected && (
            <button type="button" className="btn btn-ghost dp-clear" onClick={onClear}>
              پاک کردن
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            بستن
          </button>
        </div>
      </div>
    </div>
  );
}

// A popup Jalali date picker: one window that chooses the year, the month and
// the day together, instead of three separate controls or a free-text field the
// user has to type a Jalali date into.
//
// value/onChange use the same "jYYYY/jMM/jDD" string as the rest of the app, so
// nothing downstream (validation, API payloads) had to change.
export default function JalaliDatePicker({
  value,
  onChange,
  label,
  min = null,
  max = null,
  placeholder = "انتخاب تاریخ",
  error = "",
  required = false,
  allowClear = true,
  disabled = false,
}) {
  const [open, setOpen] = useState(false);

  const selected = useMemo(() => parseJalaliDate(value), [value]);
  const today = useMemo(() => todayInTehran(), []);

  // The month shown when the window opens: the selected date, otherwise today
  // pulled inside the allowed range so navigation never starts out of bounds.
  const initialView = () => {
    const base = selected || today;
    const minDate = min ? parseJalaliDate(min) : null;
    const maxDate = max ? parseJalaliDate(max) : null;

    if (minDate && jalaliStamp(base) < jalaliStamp(minDate)) return minDate;
    if (maxDate && jalaliStamp(base) > jalaliStamp(maxDate)) return maxDate;
    return { jy: base.jy, jm: base.jm, jd: base.jd };
  };

  const [view, setView] = useState(initialView);

  useEffect(() => {
    if (open) setView(initialView());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const commit = (day) => {
    onChange(formatJalaliDate({ jy: view.jy, jm: view.jm, jd: day }));
    setOpen(false);
  };

  return (
    <div className="date-picker">
      {label && (
        <span className="dp-label">
          {label}
          {required ? " *" : ""}
        </span>
      )}

      <button
        type="button"
        className={`dp-trigger${selected ? "" : " dp-trigger-empty"}`}
        onClick={() => setOpen(true)}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className="dp-trigger-icon" aria-hidden="true">
          📅
        </span>
        <span dir="ltr">{selected ? toFaDigits(formatJalaliDate(selected)) : placeholder}</span>
      </button>

      {error && <small className="field-error">{error}</small>}

      {open && (
        <CalendarDialog
          view={view}
          setView={setView}
          selected={selected}
          today={today}
          min={min}
          max={max}
          label={label}
          onPick={commit}
          onClear={
            allowClear
              ? () => {
                  onChange("");
                  setOpen(false);
                }
              : null
          }
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
