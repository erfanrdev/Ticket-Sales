import { Link } from "react-router-dom";
import { formatPrice, splitShamsiDateTime, countAvailableSeats, toFaNumber } from "../utils/format";

export default function TripCard({ trip }) {
  const { date, time } = splitShamsiDateTime(trip.departureTimeShamsi);
  const available = countAvailableSeats(trip);
  const soldOut = available === 0;

  return (
    <article className="trip-card">
      <div className="trip-route">
        <div className="trip-city">
          <span className="trip-city-name">{trip.origin}</span>
          <span className="trip-city-time">{time}</span>
        </div>
        <div className="trip-path">
          <span className="trip-dot" />
          <span className="trip-line" />
          <span className="trip-bus">🚌</span>
          <span className="trip-line" />
          <span className="trip-dot" />
        </div>
        <div className="trip-city">
          <span className="trip-city-name">{trip.destination}</span>
          <span className="trip-city-date">{date}</span>
        </div>
      </div>

      <div className="trip-meta">
        <span className="badge">{trip.busType || "VIP"}</span>
        <span className="badge badge-soft">اتوبوس {trip.busNumber}</span>
        <span className={`badge ${soldOut ? "badge-danger" : "badge-success"}`}>
          {soldOut ? "تکمیل ظرفیت" : `${toFaNumber(available)} صندلی خالی`}
        </span>
      </div>

      <div className="trip-footer">
        <div className="trip-price">
          <strong>{formatPrice(trip.price)}</strong>
          <small>برای هر نفر</small>
        </div>
        <Link
          to={`/trip/${trip._id}`}
          state={{ trip }}
          className={`btn ${soldOut ? "btn-disabled" : "btn-primary"}`}
          aria-disabled={soldOut}
          onClick={soldOut ? (e) => e.preventDefault() : undefined}
        >
          انتخاب صندلی
        </Link>
      </div>
    </article>
  );
}
