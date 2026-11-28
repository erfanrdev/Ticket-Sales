import { createContext, useContext, useEffect, useState } from "react";
import { login as apiLogin, verifySession } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(
    () => localStorage.getItem("ticketban_token") || "",
  );
  const [admin, setAdmin] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("ticketban_admin") || "null");
    } catch {
      return null;
    }
  });

  // تا پیش از اعتبارسنجی توکنِ ذخیره‌شده، وضعیت «در حال بررسی» است تا
  // داشبورد با توکن منقضی لحظه‌ای رندر نشود و بعد به /login پرتاب شود.
  const [checkingStoredSession, setCheckingStoredSession] = useState(
    () => Boolean(localStorage.getItem("ticketban_token")),
  );

  // توکن localStorage ممکن است منقضی یا نامعتبر باشد؛ باید سمت سرور سنجیده شود
  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      try {
        const storedToken = localStorage.getItem("ticketban_token");
        if (!storedToken) return;

        const validAdmin = await verifySession();

        if (cancelled) return;

        if (!validAdmin) {
          localStorage.removeItem("ticketban_token");
          localStorage.removeItem("ticketban_admin");
          setToken("");
          setAdmin(null);
        } else {
          setAdmin(validAdmin);
        }
      } catch {
        // خطای غیرمنتظره (مثلاً ۵۰۰) نباید کاربر را بیرون بیندازد؛
        // داشبورد هنگام دریافت داده دوباره ۴۰۱ را بررسی می‌کند.
      } finally {
        if (!cancelled) setCheckingStoredSession(false);
      }
    };

    check();

    return () => {
      cancelled = true;
    };
  }, []);

  const login = async (username, password) => {
    const body = await apiLogin(username, password);
    const newToken = body?.data?.token;
    const newAdmin = body?.data?.admin;

    // اگر سرور پاسخ 200 بدهد ولی توکن نفرستد، نباید وضعیت «واردشده» جعل شود
    if (!newToken) {
      const err = new Error("پاسخ سرور معتبر نبود: توکن ورود دریافت نشد.");
      err.status = 502;
      throw err;
    }

    localStorage.setItem("ticketban_token", newToken);
    localStorage.setItem("ticketban_admin", JSON.stringify(newAdmin || null));
    setToken(newToken);
    setAdmin(newAdmin || null);
    setCheckingStoredSession(false);
    return newAdmin || null;
  };

  const logout = () => {
    localStorage.removeItem("ticketban_token");
    localStorage.removeItem("ticketban_admin");
    setToken("");
    setAdmin(null);
    setCheckingStoredSession(false);
  };

  return (
    <AuthContext.Provider
      value={{
        token,
        admin,
        isAuthenticated: Boolean(token),
        checkingStoredSession,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
