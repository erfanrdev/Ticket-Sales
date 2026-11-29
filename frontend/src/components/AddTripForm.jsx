import { useMemo, useState } from "react";
import JalaliDatePicker from "./JalaliDatePicker";
import { addTrip } from "../api/client";
import {
  formatJalaliDate,
  nowInTehran,
  shiftMonth,
} from "../utils/jalaliCalendar";

// A trip is created for a future departure, so the picker starts at today on the
// Iranian wall clock and reaches five years ahead.
const MAX_MONTHS_AHEAD = 60;

export default function AddTripForm({ onAdded }) {
  // "Now" on the Iranian wall clock, not the admin's browser timezone. Without
  // this, adding a trip from outside Iran was shifted by the offset.
  const today = nowInTehran();

  const minDate = useMemo(() => formatJalaliDate(today), [today]);
  const maxDate = useMemo(
    () => formatJalaliDate(shiftMonth(today, MAX_MONTHS_AHEAD)),
    [today],
  );

  const [form, setForm] = useState({
    origin: "",
    destination: "",
    busNumber: "",
    busType: "VIP",
    price: "",
    totalSeats: "25",
    date: minDate,
    time: "21:00",
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const set = (field) => (e) => {
    const value = e.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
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
    if (!form.date) {
      setError("تاریخ حرکت الزامی است.");
      return;
    }

    // The Iranian wall-clock time is sent to the server so the timezone conversion
    // happens on the backend and does not depend on the admin's browser location.
    const departureShamsi = `${form.date} ${form.time}`;

    const now = nowInTehran();
    const nowStamp = `${formatJalaliDate(now)} ${now.time}`;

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
          <JalaliDatePicker
            value={form.date}
            onChange={(next) => setForm((prev) => ({ ...prev, date: next }))}
            min={minDate}
            max={maxDate}
            placeholder={minDate}
            allowClear={false}
          />
          <input
            type="time"
            dir="ltr"
            value={form.time}
            onChange={set("time")}
            aria-label="ساعت حرکت"
          />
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
