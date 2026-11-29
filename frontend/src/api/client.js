import { mockSearch, mockTrips, addMockTrip, removeMockTrip } from "./mockData";
import { isDemoVerifiable } from "../utils/paymentResult";
import { createSingleFlight } from "../utils/singleFlight";

// API base URL; in dev the Vite proxy is used (empty = same origin)
const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

let demoMode = false;

// Last reservation in demo mode, so the payment result page shows realistic data
let demoReservation = null;

const setDemoMode = () => {
  if (!demoMode) {
    demoMode = true;
    window.dispatchEvent(new Event("ticketban:demo"));
  }
};

export const isDemoMode = () => demoMode;

const networkError = () => {
  const err = new Error("ارتباط با سرور برقرار نشد.");
  err.networkError = true;
  return err;
};

const getAuthHeaders = () => {
  const token = localStorage.getItem("ticketban_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...getAuthHeaders(),
        ...(options.headers || {}),
      },
    });
  } catch {
    throw networkError();
  }

  const text = await res.text();
  let body = {};
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      // The response is not JSON (e.g. a proxy error while the backend is down)
      throw networkError();
    }
  }
  if (!res.ok) {
    // An empty error body means the backend is unreachable (Vite proxy error)
    if (!text) throw networkError();
    const err = new Error(body.message || "خطا در ارتباط با سرور");
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

const toQueryString = (params) => {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      qs.set(key, String(value).trim());
    }
  });
  const str = qs.toString();
  return str ? `?${str}` : "";
};

// GET /trips?origin=&destination=&date=   (date in Jalali format, 1404/09/07)
export async function searchTrips(params = {}) {
  try {
    const body = await request(`/trips${toQueryString(params)}`);
    return body.data || [];
  } catch (err) {
    if (err.networkError) {
      setDemoMode();
      return mockSearch(params);
    }
    throw err;
  }
}

// The backend has no single-trip endpoint, so the list is fetched to refresh seats
export async function getTripById(tripId) {
  const trips = await searchTrips({});
  return trips.find((t) => t._id === tripId) || null;
}

// POST /trips?tripId=...  -> returns paymentUrl on success
export async function reserveSeats(tripId, payload) {
  try {
    const body = await request(`/trips?tripId=${encodeURIComponent(tripId)}`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return body;
  } catch (err) {
    if (err.networkError) {
      setDemoMode();
      const trip = mockTrips.find((t) => t._id === tripId);
      const seats = payload.seats || [];
      const totalAmount = (trip?.price || 0) * seats.length;

      // The selected seats become "booked" in the sample data
      if (trip) {
        seats.forEach((s) => {
          const seat = (trip.seats || []).find((x) => x.seatNumber === s.seatNumber);
          if (seat) seat.status = "booked";
        });
        if (typeof trip.availableSeats === "number") {
          trip.availableSeats = Math.max(0, trip.availableSeats - seats.length);
        }
        if (typeof trip.bookedSeats === "number") {
          trip.bookedSeats += seats.length;
        }
      }

      demoReservation = {
        tripId,
        // seats has exactly the shape of the backend response (seat number + passenger
        // details) so the demo receipt shows passenger names too
        seats: seats.map((s) => ({
          seatNumber: s.seatNumber,
          passenger: s.passenger || null,
        })),
        totalAmount,
        buyerMobile: payload.buyerMobile || "",
        trip: {
          origin: trip?.origin || "",
          destination: trip?.destination || "",
          busNumber: trip?.busNumber || "",
          busType: trip?.busType || "",
          departureTimeShamsi: trip?.departureTimeShamsi || "",
        },
      };

      return {
        success: true,
        message: "در حالت نمایشی، پرداخت شبیه‌سازی شد.",
        data: {
          reservationId: "demo-reservation",
          authority: "DEMO-AUTHORITY",
          paymentUrl: "/payment-result?Authority=DEMO-AUTHORITY&Status=OK",
          totalAmount,
        },
      };
    }
    throw err;
  }
}

// Sample receipt: if a reservation was made in this session its real data is
// used, otherwise a complete sample so the page is viewable without a backend.
const buildDemoReceiptData = () => {
  if (demoReservation) {
    return {
      reservationId: "demo-reservation",
      refId: "123456789012",
      ...demoReservation,
    };
  }

  const trip = mockTrips[0] || {};
  const price = trip.price || 850000;

  return {
    reservationId: "demo-reservation",
    refId: "123456789012",
    totalAmount: price * 2,
    buyerMobile: "09123456789",
    seats: [
      {
        seatNumber: 5,
        passenger: {
          fullName: "سارا محمدی",
          nationalCode: "0013542419",
          gender: "female",
          birthDate: "1375-04-12",
          mobile: "09123456789",
        },
      },
      {
        seatNumber: 6,
        passenger: {
          fullName: "رضا کریمی",
          nationalCode: "0084573120",
          gender: "male",
          birthDate: "1372-11-03",
          mobile: "09123456789",
        },
      },
    ],
    trip: {
      origin: trip.origin || "تهران",
      destination: trip.destination || "مشهد",
      busNumber: trip.busNumber || "ایران‌پیما ۴۵",
      busType: trip.busType || "VIP",
      departureTimeShamsi: trip.departureTimeShamsi || "1404-09-08 21:30:00",
    },
  };
};

// GET /trips/checkPayment?Authority=...&Status=...
// Payment verification is a one-shot operation (it confirms the reservation and
// issues tickets). React 18 StrictMode runs effects twice, so without this guard
// two requests would be sent and the second would get "already issued".
const verifyPaymentOnce = createSingleFlight();

export function checkPayment(authority, status) {
  return verifyPaymentOnce(`${authority}|${status}`, () =>
    runCheckPayment(authority, status),
  );
}

async function runCheckPayment(authority, status) {
  try {
    const body = await request(
      `/trips/checkPayment${toQueryString({ Authority: authority, Status: status })}`,
    );
    return body;
  } catch (err) {
    if (err.networkError) {
      setDemoMode();
      if (isDemoVerifiable(authority, status)) {
        return {
          success: true,
          message: "خرید بلیط با موفقیت انجام شد.",
          data: buildDemoReceiptData(),
        };
      }
      const demoErr = new Error("پرداخت توسط کاربر لغو شد یا در درگاه ناموفق بود.");
      demoErr.status = 400;
      demoErr.body = { success: false, message: demoErr.message };
      throw demoErr;
    }
    throw err;
  }
}

// POST /admin/add  (requires an authenticated admin)
export async function addTrip(payload) {
  try {
    const body = await request("/admin/add", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return body;
  } catch (err) {
    if (err.networkError) {
      setDemoMode();
      const trip = addMockTrip(payload);
      return {
        success: true,
        message: "سفر در حالت نمایشی ساخته شد.",
        data: trip,
      };
    }
    throw err;
  }
}

// POST /auth/login
export async function login(username, password) {
  try {
    return await request("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
  } catch (err) {
    if (err.networkError) {
      setDemoMode();
      if (username === "admin" && password === "admin123") {
        return {
          success: true,
          message: "ورود با موفقیت انجام شد.",
          data: {
            token: "demo-token",
            admin: { id: "demo-admin", username: "admin" },
          },
        };
      }
      const demoErr = new Error("نام کاربری یا رمز عبور اشتباه است.");
      demoErr.status = 401;
      demoErr.body = { success: false, message: demoErr.message };
      throw demoErr;
    }
    throw err;
  }
}

// GET /auth/me - validate the stored token when the app loads.
// In demo mode any token is considered valid so the demo login works.
export async function verifySession() {
  const token = localStorage.getItem("ticketban_token");
  if (!token) return null;

  try {
    const body = await request("/auth/me");
    return body?.data?.admin || { username: "admin" };
  } catch (err) {
    if (err.networkError) {
      setDemoMode();
      try {
        return JSON.parse(localStorage.getItem("ticketban_admin") || "null");
      } catch {
        return null;
      }
    }
    if (err.status === 401) return null; // توکن منقضی یا نامعتبر
    throw err;
  }
}

// GET /admin/trips  (requires an authenticated admin)
export async function getAdminTrips() {
  try {
    const body = await request("/admin/trips");
    return body.data || [];
  } catch (err) {
    if (err.networkError) {
      setDemoMode();
      // A copy is returned so later mutations (add/delete) do not break re-rendering
      return [...mockTrips];
    }
    throw err;
  }
}

// DELETE /admin/trips/:id  (requires an authenticated admin)
// If the trip has issued tickets the backend returns 409 with requiresForce;
// it must then be called again with force=true.
export async function deleteTrip(id, { force = false } = {}) {
  const suffix = force ? "?force=true" : "";
  try {
    return await request(
      `/admin/trips/${encodeURIComponent(id)}${suffix}`,
      { method: "DELETE" },
    );
  } catch (err) {
    if (err.networkError) {
      setDemoMode();
      removeMockTrip(id);
      return { success: true, message: "سفر در حالت نمایشی حذف شد." };
    }
    throw err;
  }
}

export { mockTrips };
