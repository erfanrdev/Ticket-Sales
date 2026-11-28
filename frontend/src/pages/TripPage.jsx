import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import SeatMap from "../components/SeatMap";
import PassengerForm, { emptyPassenger } from "../components/PassengerForm";
import { getTripById, reserveSeats } from "../api/client";
import { formatPrice, splitShamsiDateTime, toFaNumber } from "../utils/format";
import { validatePassenger, validateBuyerMobile } from "../utils/validation";

export default function TripPage() {
  const { tripId } = useParams();
  const location = useLocation();

  const [trip, setTrip] = useState(location.state?.trip || null);
  const [loadingTrip, setLoadingTrip] = useState(!location.state?.trip);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [passengers, setPassengers] = useState({});
  const [buyerMobile, setBuyerMobile] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // سفر تازه را برمی‌گرداند تا فراخوان‌کننده بتواند بدون وابستگی به
  // state (که در همان لحظه هنوز به‌روز نشده) تصمیم بگیرد.
  const loadTrip = useCallback(async () => {
    setLoadingTrip(true);
    try {
      const fresh = await getTripById(tripId);
      if (fresh) setTrip(fresh);
      return fresh;
    } catch {
      // اگر رفرش ناموفق بود، همان داده قبلی را نگه می‌داریم
      return null;
    } finally {
      setLoadingTrip(false);
    }
  }, [tripId]);

  useEffect(() => {
    if (!location.state?.trip) loadTrip();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId]);

  const toggleSeat = (seatNumber) => {
    setSelectedSeats((prev) =>
      prev.includes(seatNumber) ? prev.filter((n) => n !== seatNumber) : [...prev, seatNumber],
    );
    setPassengers((prev) => {
      const next = { ...prev };
      if (next[seatNumber]) delete next[seatNumber];
      else next[seatNumber] = { ...emptyPassenger };
      return next;
    });
  };

  const totalPrice = useMemo(
    () => (trip ? trip.price * selectedSeats.length : 0),
    [trip, selectedSeats],
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError("");

    // ولیدیشن سمت کلاینت
    const errors = {};
    const buyerError = validateBuyerMobile(buyerMobile);
    if (buyerError) errors.buyerMobile = buyerError;
    selectedSeats.forEach((seatNumber) => {
      errors[seatNumber] = validatePassenger(passengers[seatNumber] || emptyPassenger);
    });
    setFieldErrors(errors);

    const hasError =
      errors.buyerMobile || Object.values(errors).some((v) => v && Object.keys(v).length > 0);
    if (hasError) return;

    const payload = {
      buyerMobile: buyerMobile.trim(),
      seats: selectedSeats.map((seatNumber) => ({
        seatNumber,
        passenger: {
          fullName: passengers[seatNumber].fullName.trim(),
          nationalCode: passengers[seatNumber].nationalCode.trim(),
          gender: passengers[seatNumber].gender,
          birthDate: passengers[seatNumber].birthDate.trim(),
          mobile: passengers[seatNumber].mobile.trim(),
        },
      })),
    };

    setSubmitting(true);
    try {
      const body = await reserveSeats(trip._id, payload);
      const paymentUrl = body?.data?.paymentUrl;
      if (!paymentUrl) throw new Error("لینک پرداخت از سرور دریافت نشد.");
      // انتقال به درگاه پرداخت (زرین‌پال)
      window.location.href = paymentUrl;
    } catch (err) {
      if (err.status === 409) {
        setServerError(`${err.message} لطفاً صندلی‌ها را دوباره بررسی کنید.`);
        // از داده تازه استفاده می‌کنیم، نه state کهنه‌ی این closure
        const fresh = await loadTrip();
        const seatsNow = fresh?.seats || trip?.seats || [];
        setSelectedSeats((prev) => {
          const stillAvailable = prev.filter(
            (n) => seatsNow.find((s) => s.seatNumber === n)?.status === "available",
          );
          // فرم مسافران صندلی‌های حذف‌شده هم پاک شود
          setPassengers((p) => {
            const next = { ...p };
            prev.forEach((n) => {
              if (!stillAvailable.includes(n)) delete next[n];
            });
            return next;
          });
          return stillAvailable;
        });
      } else if (err.status === 422 && err.body?.errors) {
        setServerError(err.body.errors.map((e) => e.message).join(" | "));
      } else {
        setServerError(err.message || "خطا در ثبت رزرو");
      }
      setSubmitting(false);
    }
  };

  if (loadingTrip && !trip) return <main className="container"><p className="empty-state">در حال بارگذاری سفر...</p></main>;
  if (!trip) {
    return (
      <main className="container">
        <div className="alert alert-error">این سفر پیدا نشد.</div>
        <Link to="/" className="btn btn-primary">بازگشت به جستجو</Link>
      </main>
    );
  }

  const { date, time } = splitShamsiDateTime(trip.departureTimeShamsi);

  return (
    <main className="container">
      <Link to="/" className="back-link">← بازگشت به نتایج</Link>

      <section className="trip-summary">
        <h2>{trip.origin} ← {trip.destination}</h2>
        <div className="trip-summary-meta">
          <span>📅 {date}</span>
          <span>🕐 ساعت {time}</span>
          <span className="badge">{trip.busType || "VIP"}</span>
          <span className="badge badge-soft">اتوبوس {trip.busNumber}</span>
          <span className="badge badge-soft">{formatPrice(trip.price)} / نفر</span>
        </div>
        <button type="button" className="btn btn-ghost" onClick={loadTrip} disabled={loadingTrip}>
          {loadingTrip ? "در حال رفرش..." : "🔄 رفرش وضعیت صندلی‌ها"}
        </button>
      </section>

      <form onSubmit={handleSubmit} className="booking-layout">
        <section className="booking-card">
          <h3>انتخاب صندلی (حداکثر ۴ نفر)</h3>
          <SeatMap trip={trip} selected={selectedSeats} onToggle={toggleSeat} />
          {selectedSeats.length > 0 && (
            <p className="selected-info">
              صندلی‌های انتخاب‌شده: {selectedSeats.map(toFaNumber).join("، ")}
            </p>
          )}
        </section>

        {selectedSeats.length > 0 && (
          <section className="booking-card">
            <h3>اطلاعات مسافران</h3>
            {selectedSeats.map((seatNumber) => (
              <PassengerForm
                key={seatNumber}
                seatNumber={seatNumber}
                value={passengers[seatNumber] || emptyPassenger}
                onChange={(val) => setPassengers((prev) => ({ ...prev, [seatNumber]: val }))}
                errors={fieldErrors[seatNumber] || {}}
              />
            ))}

            <label className="field buyer-field">
              <span>شماره موبایل خریدار * (برای اطلاع‌رسانی بلیط)</span>
              <input
                type="tel"
                dir="ltr"
                inputMode="numeric"
                value={buyerMobile}
                onChange={(e) => setBuyerMobile(e.target.value)}
                placeholder="09123456789"
              />
              {fieldErrors.buyerMobile && <small className="field-error">{fieldErrors.buyerMobile}</small>}
            </label>

            {serverError && <div className="alert alert-error">{serverError}</div>}

            <div className="booking-footer">
              <div className="booking-total">
                <span>مبلغ قابل پرداخت:</span>
                <strong>{formatPrice(totalPrice)}</strong>
              </div>
              <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
                {submitting ? "در حال انتقال به درگاه..." : "پرداخت و صدور بلیط 💳"}
              </button>
            </div>
            <p className="hint">پس از پرداخت، صندلی‌ها به‌مدت ۱۰ دقیقه برای شما رزرو می‌مانند.</p>
          </section>
        )}
      </form>
    </main>
  );
}
