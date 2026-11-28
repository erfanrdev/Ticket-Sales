import { mockSearch, mockTrips, addMockTrip, removeMockTrip } from "./mockData";

// آدرس پایه API؛ در dev از پروکسی Vite استفاده می‌شود (خالی = همان دامنه)
const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

let demoMode = false;

// آخرین رزرو در حالت نمایشی، تا صفحه نتیجه پرداخت اطلاعات واقعی‌تری نشان دهد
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
      // پاسخ JSON نیست (مثلاً خطای پروکسی وقتی بک‌اند پایین است)
      throw networkError();
    }
  }
  if (!res.ok) {
    // پاسخ خطای خالی = بک‌اند در دسترس نیست (خطای پروکسی Vite)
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

// GET /trips?origin=&destination=&date=   (date با فرمت شمسی 1404/09/07)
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

// چون بک‌اند اندپوینت تکی برای یک سفر ندارد، برای رفرش صندلی‌ها لیست را می‌گیریم
export async function getTripById(tripId) {
  const trips = await searchTrips({});
  return trips.find((t) => t._id === tripId) || null;
}

// POST /trips?tripId=...  -> در صورت موفقیت paymentUrl برمی‌گردد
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

      // صندلی‌های انتخابی در داده نمونه «فروخته‌شده» می‌شوند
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
        seats: seats.map((s) => s.seatNumber),
        totalAmount,
        origin: trip?.origin || "",
        destination: trip?.destination || "",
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

// GET /trips/checkPayment?Authority=...&Status=...
export async function checkPayment(authority, status) {
  try {
    const body = await request(
      `/trips/checkPayment${toQueryString({ Authority: authority, Status: status })}`,
    );
    return body;
  } catch (err) {
    if (err.networkError) {
      setDemoMode();
      if (authority === "DEMO-AUTHORITY" && status === "OK") {
        return {
          success: true,
          message: "خرید بلیط با موفقیت انجام شد.",
          data: {
            reservationId: "demo-reservation",
            refId: "123456789012",
            ...(demoReservation || {}),
          },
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

// POST /admin/add  (نیاز به ورود مدیر دارد)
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

// GET /auth/me — اعتبارسنجی توکن ذخیره‌شده هنگام بارگذاری اپ.
// در حالت نمایشی هر توکنی معتبر فرض می‌شود تا ورود دمو کار کند.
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

// GET /admin/trips  (نیاز به ورود مدیر دارد)
export async function getAdminTrips() {
  try {
    const body = await request("/admin/trips");
    return body.data || [];
  } catch (err) {
    if (err.networkError) {
      setDemoMode();
      // کپی برمی‌گردانیم تا تغییرات بعدی (افزودن/حذف) رندر مجدد را خراب نکند
      return [...mockTrips];
    }
    throw err;
  }
}

// DELETE /admin/trips/:id  (نیاز به ورود مدیر دارد)
// اگر سفر بلیط صادرشده داشته باشد، بک‌اند 409 با requiresForce می‌دهد؛
// در آن صورت باید با force=true دوباره صدا زده شود.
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
