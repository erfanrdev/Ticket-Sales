import { useState } from "react";
import { toJalaali } from "jalaali-js";
import { isValidShamsiDate } from "../utils/validation";

// Today's Jalali date based on Iranian time - a static placeholder went stale
const todayShamsi = () => {
  const [gy, gm, gd] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date())
    .split(", ")[0]
    .split("-")
    .map(Number);

  const j = toJalaali(gy, gm, gd);
  const pad = (n) => String(n).padStart(2, "0");
  return `${j.jy}/${pad(j.jm)}/${pad(j.jd)}`;
};

export default function SearchForm({ onSearch, loading }) {
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");

  // Not recomputed on every render; today's date is fixed for the whole session
  const today = todayShamsi();

  const handleSubmit = (e) => {
    e.preventDefault();
    setError("");
    if (date && !isValidShamsiDate(date)) {
      setError(`فرمت تاریخ شمسی باید مثل ${today} باشد.`);
      return;
    }
    onSearch({ origin, destination, date });
  };

  return (
    <form className="search-card" onSubmit={handleSubmit}>
      <div className="search-grid">
        <label className="field">
          <span>مبدا</span>
          <input
            type="text"
            placeholder="مثلاً: تهران"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
          />
        </label>
        <label className="field">
          <span>مقصد</span>
          <input
            type="text"
            placeholder="مثلاً: مشهد"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
          />
        </label>
        <label className="field">
          <span>تاریخ حرکت (شمسی)</span>
          <input
            type="text"
            dir="ltr"
            placeholder={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <button
            type="button"
            className="link-btn"
            onClick={() => setDate(today)}
          >
            امروز
          </button>
        </label>
        <button type="submit" className="btn btn-primary search-btn" disabled={loading}>
          {loading ? "در حال جستجو..." : "🔍 جستجو"}
        </button>
      </div>
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}
