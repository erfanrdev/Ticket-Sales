import { useState } from "react";
import { isValidShamsiDate } from "../utils/validation";

export default function SearchForm({ onSearch, loading }) {
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    setError("");
    if (date && !isValidShamsiDate(date)) {
      setError("فرمت تاریخ شمسی باید مثل 1404/09/07 باشد.");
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
            placeholder="1404/09/07"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <button type="submit" className="btn btn-primary search-btn" disabled={loading}>
          {loading ? "در حال جستجو..." : "🔍 جستجو"}
        </button>
      </div>
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}
