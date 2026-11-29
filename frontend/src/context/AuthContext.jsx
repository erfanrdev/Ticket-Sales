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

  // Until the stored token is validated the state is "checking", so the dashboard
  // is not rendered for a moment with an expired token and then bounced to /login.
  const [checkingStoredSession, setCheckingStoredSession] = useState(
    () => Boolean(localStorage.getItem("ticketban_token")),
  );

  // A localStorage token may be expired or invalid; it must be checked server-side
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
        // An unexpected error (e.g. 500) must not log the user out;
        // the dashboard checks for 401 again when it fetches data.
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

    // If the server answers 200 but sends no token, "logged in" must not be faked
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
