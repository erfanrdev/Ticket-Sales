import { useMemo, useState } from "react";
import { jalaaliMonthLength, toJalaali } from "jalaali-js";
import { addTrip } from "../api/client";
import { toFaDigits, toFaNumber } from "../utils/format";

const MONTHS = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
];

const pad = (n) => String(n).padStart(2, "0");

// "Now" based on the Iranian wall clock, not the admin's browser timezone.
// Without this, adding a trip from outside Iran was shifted by the offset.
const nowInTehran = () => {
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
  const j = toJalaali(gy, gm, gd);
  return {
    jy: j.jy,
    jm: j.jm,
    jd: j.jd,
    time: (parts[1] || "00:00:00").slice(0, 5),
  };
};

export default function AddTripForm({ onAdded }) {
  const today = nowInTehran();

  const [form, setForm] = useState({
    origin: "",
    destination: "",
    busNumber: "",
    busType: "VIP",
    price: "",
    totalSeats: "25",
    year: String(today.jy),
    month: String(today.jm),
    day: String(today.jd),
    time: "21:00",
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const set = (field) => (e) => {
    const value = e.target.value;
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      // When month/year changes, an invalid selected day moves to the last valid day
      if (field === "month" || field === "year") {
        const maxDay = jalaaliMonthLength(Number(next.year), Number(next.month));
        if (Number(next.day) > maxDay) next.day = String(maxDay);
      }
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    const price = Number(form.price);
    const totalSeats = Number(form.totalSeats);
    if (!form.origin.trim() || !form.destination.trim() || !form.busNumber.trim()) {
      setError("مبدا، مقصد و شماره اتوبوس الزامی است.");
      return;
    }
    if (!price || price <= 0) {
      setError("قیمت باید عددی بزرگ‌تر از صفر باشد.");
      return;
    }
    if (!totalSeats || totalSeats < 1 || totalSeats > 60) {
      setError("تعداد صندلی باید بین ۱ تا ۶۰ باشد.");
      return;
    }

    // The Iranian wall-clock time is sent to the server so the timezone conversion
    // happens on the backend and does not depend on the admin's browser location.
    const departureShamsi = `${form.year}/${pad(Number(form.month))}/${pad(Number(form.day))} ${form.time}`;

    const now = nowInTehran();
    const nowStamp = `${now.jy}/${pad(now.jm)}/${pad(now.jd)} ${now.time}`;

    if (departureShamsi <= nowStamp) {
      setError("زمان حرکت نمی‌تواند در گذشته باشد (مبنای مقایسه: ساعت ایران).");
      return;
    }

    setSubmitting(true);
    try {
      const body = await addTrip({
        origin: form.origin.trim(),
        destination: form.destination.trim(),
        busNumber: form.busNumber.trim(),
        busType: form.busType,
        price,
        totalSeats,
        departureShamsi,
      });
      setSuccess(body.message || "سفر با موفقیت ساخته شد.");
      setForm((prev) => ({ ...prev, origin: "", destination: "", busNumber: "", price: "" }));
      if (onAdded) onAdded();
    } catch (err) {
      if (err.status === 422 && err.body?.errors) {
        setError(err.body.errors.map((e) => e.message).join(" | "));
      } else {
        setError(err.message || "خطا در ساخت سفر");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const years = Array.from({ length: 5 }, (_, i) => today.jy + i);
  // Number of days based on the Jalali month (31, 30, or 29 for Esfand)
  const days = useMemo(() => {
    const len = jalaaliMonthLength(Number(form.year), Number(form.month));
    return Array.from({ length: len }, (_, i) => i + 1);
  }, [form.year, form.month]);

  return (
    <form onSubmit={handleSubmit} className="admin-form">
      <div className="admin-grid">
        <label className="field">
          <span>مبدا *</span>
          <input type="text" value={form.origin} onChange={set("origin")} placeholder="تهران" />
        </label>
        <label className="field">
          <span>مقصد *</span>
          <input type="text" value={form.destination} onChange={set("destination")} placeholder="مشهد" />
        </label>
        <label className="field">
          <span>شماره اتوبوس *</span>
          <input type="text" value={form.busNumber} onChange={set("busNumber")} placeholder="ایران‌پیما ۴۵" />
        </label>
        <label className="field">
          <span>نوع اتوبوس</span>
          <select value={form.busType} onChange={set("busType")}>
            <option value="VIP">VIP</option>
            <option value="معمولی">معمولی</option>
          </select>
        </label>
        <label className="field">
          <span>قیمت هر نفر (تومان) *</span>
          <input type="number" dir="ltr" min="1" value={form.price} onChange={set("price")} placeholder="850000" />
        </label>
        <label className="field">
          <span>تعداد صندلی * (۱ تا ۶۰)</span>
          <input type="number" dir="ltr" min="1" max="60" value={form.totalSeats} onChange={set("totalSeats")} />
        </label>
      </div>

      <fieldset className="field">
        <span>تاریخ و ساعت حرکت (شمسی)</span>
        <div className="datetime-row">
          <select value={form.year} onChange={set("year")}>
            {/* سال با toFaDigits تا جداکننده هزارگان نگیرد («۱٬۴۰۴» اشتباه است) */}
            {years.map((y) => <option key={y} value={y}>{toFaDigits(y)}</option>)}
          </select>
          <select value={form.month} onChange={set("month")}>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
          <select value={form.day} onChange={set("day")}>
            {days.map((d) => <option key={d} value={d}>{toFaNumber(d)}</option>)}
          </select>
          <input type="time" dir="ltr" value={form.time} onChange={set("time")} />
        </div>
      </fieldset>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
        {submitting ? "در حال ثبت..." : "➕ ثبت سفر"}
      </button>
    </form>
  );
}
