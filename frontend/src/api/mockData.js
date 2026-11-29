// Sample data for "demo mode" - when the backend is unreachable the frontend
// shows this instead of an error so the whole UI stays testable.
import { toJalaali } from "jalaali-js";

const pad = (n) => String(n).padStart(2, "0");

const makeSeats = (total, booked = [], locked = []) =>
  Array.from({ length: total }, (_, i) => {
    const seatNumber = i + 1;
    return {
      seatNumber,
      status: booked.includes(seatNumber)
        ? "booked"
        : locked.includes(seatNumber)
          ? "locked"
          : "available",
    };
  });

export const mockTrips = [
  {
    _id: "mock-trip-1",
    busNumber: "ایران‌پیما ۴۵",
    busType: "VIP",
    origin: "تهران",
    destination: "مشهد",
    departureTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    departureTimeShamsi: "1404/09/08 21:30:00",
    price: 850000,
    totalSeats: 25,
    seats: makeSeats(25, [3, 4, 7, 11, 12, 18], [9]),
  },
  {
    _id: "mock-trip-2",
    busNumber: "همسفر ۱۲",
    busType: "معمولی",
    origin: "تهران",
    destination: "اصفهان",
    departureTime: new Date(Date.now() + 30 * 3600 * 1000).toISOString(),
    departureTimeShamsi: "1404/09/08 08:00:00",
    price: 520000,
    totalSeats: 30,
    seats: makeSeats(30, [1, 2, 5, 6, 10, 14, 15, 20, 22], []),
  },
  {
    _id: "mock-trip-3",
    busNumber: "رویال‌سفر ۷",
    busType: "VIP",
    origin: "تهران",
    destination: "شیراز",
    departureTime: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    departureTimeShamsi: "1404/09/09 19:45:00",
    price: 780000,
    totalSeats: 25,
    seats: makeSeats(25, [2, 8, 13, 17, 21, 24], [5, 6]),
  },
  {
    _id: "mock-trip-4",
    busNumber: "ایران‌پیما ۲۱",
    busType: "معمولی",
    origin: "اصفهان",
    destination: "تهران",
    departureTime: new Date(Date.now() + 10 * 3600 * 1000).toISOString(),
    departureTimeShamsi: "1404/09/07 23:15:00",
    price: 540000,
    totalSeats: 28,
    seats: makeSeats(28, [4, 9, 10, 16, 19], []),
  },
  {
    _id: "mock-trip-5",
    busNumber: "گیتی‌پیما ۳",
    busType: "VIP",
    origin: "تهران",
    destination: "تبریز",
    departureTime: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
    departureTimeShamsi: "1404/09/10 07:30:00",
    price: 690000,
    totalSeats: 25,
    seats: makeSeats(25, [6, 12, 20], [1]),
  },
];

// In demo mode, adding/deleting a trip really mutates this list so the admin
// dashboard is fully testable without a backend.
let mockSeq = mockTrips.length;

export const addMockTrip = (payload) => {
  mockSeq += 1;
  const totalSeats = Number(payload.totalSeats) || 25;

  // The frontend sends the Iranian wall-clock time in departureShamsi;
  // departureTime is also accepted for compatibility with older clients.
  let departureTimeShamsi;
  if (payload.departureShamsi) {
    const [datePart, timePart = "00:00"] = String(payload.departureShamsi).split(" ");
    departureTimeShamsi = `${datePart} ${timePart}:00`;
  } else {
    const departure = new Date(payload.departureTime);
    const j = toJalaali(departure);
    const timePart = `${pad(departure.getHours())}:${pad(departure.getMinutes())}`;
    departureTimeShamsi = `${j.jy}/${pad(j.jm)}/${pad(j.jd)} ${timePart}:00`;
  }

  const trip = {
    _id: `mock-trip-${mockSeq}`,
    busNumber: payload.busNumber,
    busType: payload.busType || "VIP",
    origin: payload.origin,
    destination: payload.destination,
    departureTime: payload.departureTime || null,
    departureTimeShamsi,
    price: Number(payload.price) || 0,
    totalSeats,
    seats: makeSeats(totalSeats),
    availableSeats: totalSeats,
    bookedSeats: 0,
    lockedSeats: 0,
  };
  mockTrips.push(trip);
  return trip;
};

export const removeMockTrip = (id) => {
  const index = mockTrips.findIndex((t) => t._id === id);
  if (index === -1) return false;
  mockTrips.splice(index, 1);
  return true;
};

export const mockSearch = ({ origin = "", destination = "", date = "" } = {}) =>
  mockTrips.filter((trip) => {
    const matchOrigin = !origin || trip.origin.includes(origin.trim());
    const matchDestination = !destination || trip.destination.includes(destination.trim());
    const matchDate = !date || trip.departureTimeShamsi.startsWith(date.trim());
    return matchOrigin && matchDestination && matchDate;
  });
