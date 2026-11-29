import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import AddTripForm from "../components/AddTripForm";
import { getAdminTrips, deleteTrip } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { formatPrice, splitShamsiDateTime, toFaNumber } from "../utils/format";

// The backend provides the available count; in demo mode it is derived from seats.
const countByStatus = (trip, status) =>
  (trip.seats || []).filter((s) => s.status === status).length;

const countAvailable = (trip) =>
  typeof trip.availableSeats === "number" ? trip.availableSeats : countByStatus(trip, "available");

const countBooked = (trip) =>
  typeof trip.bookedSeats === "number" ? trip.bookedSeats : countByStatus(trip, "booked");

export default function AdminDashboard() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);

  const loadTrips = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getAdminTrips();
      setTrips(data);
    } catch (err) {
      if (err.status === 401) {
        logout();
        navigate("/login", { replace: true });
        return;
      }
      setError(err.message || "خطا در دریافت سفرها");
    } finally {
      setLoading(false);
    }
  }, [logout, navigate]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  const stats = useMemo(() => {
    const totalSeats = trips.reduce((sum, t) => sum + (t.totalSeats || 0), 0);
    const available = trips.reduce((sum, t) => sum + countAvailable(t), 0);
    const booked = trips.reduce((sum, t) => sum + countBooked(t), 0);
    return { totalTrips: trips.length, totalSeats, available, booked };
  }, [trips]);

  const handleDelete = async (trip) => {
    if (!window.confirm(`سفر «${trip.origin} ← ${trip.destination}» حذف شود؟`)) return;

    setDeletingId(trip._id);
    try {
      await deleteTrip(trip._id);
      setTrips((prev) => prev.filter((t) => t._id !== trip._id));
    } catch (err) {
      if (err.status === 401) {
        logout();
        navigate("/login", { replace: true });
        return;
      }

      // The trip has issued tickets; with the admin's explicit confirmation it is deleted
      if (err.status === 409 && err.body?.data?.requiresForce) {
        const issued = err.body.data.issuedTickets || 0;
        const confirmed = window.confirm(
          `${err.message}\n\n` +
            `برای حذف قطعی سفر و ${toFaNumber(issued)} بلیط مرتبط، «تأیید» را بزنید.`,
        );

        if (!confirmed) return;

        try {
          await deleteTrip(trip._id, { force: true });
          setTrips((prev) => prev.filter((t) => t._id !== trip._id));
        } catch (forceErr) {
          if (forceErr.status === 401) {
            logout();
            navigate("/login", { replace: true });
            return;
          }
          alert(forceErr.message || "خطا در حذف سفر");
        }
        return;
      }

      alert(err.message || "خطا در حذف سفر");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <main className="container">
      <section className="dashboard-head">
        <h2>داشبورد مدیریت سفرها</h2>
        <button type="button" className="btn btn-ghost" onClick={loadTrips} disabled={loading}>
          {loading ? "در حال رفرش..." : "🔄 رفرش"}
        </button>
      </section>

      <section className="stats-grid">
        <div className="stat-card">
          <span className="stat-value">{toFaNumber(stats.totalTrips)}</span>
          <span className="stat-label">سفر فعال</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{toFaNumber(stats.totalSeats)}</span>
          <span className="stat-label">مجموع صندلی‌ها</span>
        </div>
        <div className="stat-card stat-success">
          <span className="stat-value">{toFaNumber(stats.available)}</span>
          <span className="stat-label">صندلی خالی</span>
        </div>
        <div className="stat-card stat-danger">
          <span className="stat-value">{toFaNumber(stats.booked)}</span>
          <span className="stat-label">صندلی فروخته‌شده</span>
        </div>
      </section>

      {error && <div className="alert alert-error">{error}</div>}

      <section className="booking-card">
        <h3>سفرهای ثبت‌شده</h3>
        {loading ? (
          <p className="empty-state">در حال بارگذاری...</p>
        ) : trips.length === 0 ? (
          <p className="empty-state">هنوز سفری ثبت نشده است. از فرم زیر اولین سفر را اضافه کنید.</p>
        ) : (
          <div className="table-wrap">
            <table className="trips-table">
              <thead>
                <tr>
                  <th>مسیر</th>
                  <th>تاریخ و ساعت حرکت</th>
                  <th>اتوبوس</th>
                  <th>قیمت</th>
                  <th>صندلی‌ها</th>
                  <th>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {trips.map((trip) => {
                  const { date, time } = splitShamsiDateTime(trip.departureTimeShamsi);
                  const available = countAvailable(trip);
                  const booked = countBooked(trip);
                  return (
                    <tr key={trip._id}>
                      <td className="route-cell">{trip.origin} ← {trip.destination}</td>
                      <td>{date} — ساعت {time}</td>
                      <td>{trip.busNumber} <span className="badge badge-soft">{trip.busType || "VIP"}</span></td>
                      <td>{formatPrice(trip.price)}</td>
                      <td>
                        <span className="badge badge-success">{toFaNumber(available)} خالی</span>{" "}
                        <span className="badge badge-danger">{toFaNumber(booked)} فروخته</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-danger-sm"
                          disabled={deletingId === trip._id}
                          onClick={() => handleDelete(trip)}
                        >
                          {deletingId === trip._id ? "در حال حذف..." : "🗑 حذف"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="booking-card">
        <h3>افزودن سفر جدید</h3>
        <AddTripForm onAdded={loadTrips} />
      </section>
    </main>
  );
}
