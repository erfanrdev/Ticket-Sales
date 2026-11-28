import { useMemo, useState } from "react";
import { jalaaliMonthLength, toGregorian } from "jalaali-js";
import { addTrip } from "../api/client";
import { toFaNumber } from "../utils/format";

const MONTHS = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
];

const currentJalaliYear = () => new Date().getFullYear() - 621;

export default function AddTripForm({ onAdded }) {
  const [form, setForm] = useState({
    origin: "",
    destination: "",
    busNumber: "",
    price: "",
    totalSeats: "25",
    year: String(currentJalaliYear()),
    month: "1",
    day: "1",
    time: "08:00",
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const set = (field) => (e) => {
    const value = e.target.value;
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      // با تغییر ماه/سال، اگر روز انتخابی نامعتبر شد به آخرین روز معتبر منتقل می‌شود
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

    // تبدیل تاریخ شمسی به میلادی برای بک‌اند (ISO8601)
    let departureTime;
    try {
      const g = toGregorian(Number(form.year), Number(form.month), Number(form.day));
      const [hh, mm] = form.time.split(":").map(Number);
      departureTime = new Date(g.gy, g.gm - 1, g.gd, hh, mm).toISOString();
    } catch {
      setError("تاریخ شمسی واردشده معتبر نیست.");
      return;
    }
    if (new Date(departureTime) <= new Date()) {
      setError("زمان حرکت نمی‌تواند در گذشته باشد.");
      return;
    }

    setSubmitting(true);
    try {
      const body = await addTrip({
        origin: form.origin.trim(),
        destination: form.destination.trim(),
        busNumber: form.busNumber.trim(),
        price,
        totalSeats,
        departureTime,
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

  const years = Array.from({ length: 5 }, (_, i) => currentJalaliYear() + i);
  // تعداد روزها بر اساس ماه شمسی (۳۱، ۳۰ یا ۲۹ برای اسفند)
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
            {years.map((y) => <option key={y} value={y}>{toFaNumber(y)}</option>)}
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
