import { useEffect, useState } from "react";
import SearchForm from "../components/SearchForm";
import TripCard from "../components/TripCard";
import { searchTrips } from "../api/client";

export default function HomePage() {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);

  const runSearch = async (params) => {
    setLoading(true);
    setError("");
    try {
      const data = await searchTrips(params);
      setTrips(data);
      setSearched(true);
    } catch (err) {
      setError(err.message || "خطا در دریافت سفرها");
    } finally {
      setLoading(false);
    }
  };

  // در بارگذاری اولیه همه سفرها را نشان بده
  useEffect(() => {
    runSearch({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="container">
      <section className="hero">
        <h1>بلیط اتوبوس را آنلاین بخرید</h1>
        <p>مبدا و مقصد را انتخاب کنید و در چند قدم بلیط خود را رزرو کنید.</p>
      </section>

      <SearchForm onSearch={runSearch} loading={loading} />

      {error && <div className="alert alert-error">{error}</div>}

      <section className="results">
        {loading ? (
          <p className="empty-state">در حال جستجو...</p>
        ) : searched && trips.length === 0 ? (
          <p className="empty-state">سفری برای این جستجو پیدا نشد. مبدا، مقصد یا تاریخ را تغییر دهید.</p>
        ) : (
          <>
            {searched && <h2 className="results-title">سفرهای موجود</h2>}
            <div className="trips-list">
              {trips.map((trip) => (
                <TripCard key={trip._id} trip={trip} />
              ))}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
