import { toFaNumber } from "../utils/format";

const MAX_SEATS = 4;

// چیدمان صندلی‌ها: ردیف‌های ۴تایی (۲ صندلی + راهرو + ۲ صندلی)
export default function SeatMap({ trip, selected, onToggle }) {
  const seats = [...(trip.seats || [])].sort((a, b) => a.seatNumber - b.seatNumber);
  const rows = [];
  for (let i = 0; i < seats.length; i += 4) rows.push(seats.slice(i, i + 4));

  const handleClick = (seat) => {
    if (seat.status !== "available") return;
    if (!selected.includes(seat.seatNumber) && selected.length >= MAX_SEATS) {
      alert(`حداکثر ${toFaNumber(MAX_SEATS)} صندلی می‌توانید انتخاب کنید.`);
      return;
    }
    onToggle(seat.seatNumber);
  };

  return (
    <div className="seatmap-wrap">
      <div className="bus-body">
        <div className="bus-front">
          <span>راننده 🧑‍✈️</span>
        </div>
        <div className="seat-grid">
          {rows.map((row, rowIndex) => (
            <div className="seat-row" key={rowIndex}>
              {row.map((seat, colIndex) => {
                const isSelected = selected.includes(seat.seatNumber);
                return (
                  <button
                    key={seat.seatNumber}
                    type="button"
                    className={`seat seat-${seat.status} ${isSelected ? "seat-selected" : ""} ${
                      colIndex === 2 ? "seat-aisle" : ""
                    }`}
                    disabled={seat.status !== "available"}
                    onClick={() => handleClick(seat)}
                    title={`صندلی ${toFaNumber(seat.seatNumber)}`}
                  >
                    {toFaNumber(seat.seatNumber)}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="seat-legend">
        <span><i className="legend-dot legend-available" /> خالی</span>
        <span><i className="legend-dot legend-selected" /> انتخاب‌شده</span>
        <span><i className="legend-dot legend-locked" /> در حال رزرو</span>
        <span><i className="legend-dot legend-booked" /> فروخته‌شده</span>
      </div>
    </div>
  );
}
