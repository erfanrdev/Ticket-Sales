import { useMemo, useState } from "react";
import JalaliDatePicker from "./JalaliDatePicker";
import { isValidShamsiDate } from "../utils/validation";
import {
  formatJalaliDate,
  shiftMonth,
  todayInTehran,
} from "../utils/jalaliCalendar";

export default function SearchForm({ onSearch, loading }) {
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");

  // Not recomputed on every render; today's date is fixed for the whole session
  const today = useMemo(() => todayInTehran(), []);
  // Departures are in the future, so the picker starts at today and reaches a
  // year ahead; the field may stay empty to list every upcoming trip.
  const maxDate = useMemo(() => formatJalaliDate(shiftMonth(today, 12)), [today]);
  const minDate = useMemo(() => formatJalaliDate(today), [today]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError("");
    if (date && !isValidShamsiDate(date)) {
      setError(`فرمت تاریخ شمسی باید مثل ${minDate} باشد.`);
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

        <JalaliDatePicker
          label="تاریخ حرکت (شمسی)"
          value={date}
          onChange={setDate}
          min={minDate}
          max={maxDate}
          placeholder={minDate}
        />

        <button type="submit" className="btn btn-primary search-btn" disabled={loading}>
          {loading ? "در حال جستجو..." : "🔍 جستجو"}
        </button>
      </div>
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}
