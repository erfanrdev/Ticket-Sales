import { createContext, useContext, useState } from "react";
import { login as apiLogin } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem("ticketban_token") || "");
  const [admin, setAdmin] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("ticketban_admin") || "null");
    } catch {
      return null;
    }
  });

  const login = async (username, password) => {
    const body = await apiLogin(username, password);
    const { token: newToken, admin: newAdmin } = body.data;
    localStorage.setItem("ticketban_token", newToken);
    localStorage.setItem("ticketban_admin", JSON.stringify(newAdmin));
    setToken(newToken);
    setAdmin(newAdmin);
    return newAdmin;
  };

  const logout = () => {
    localStorage.removeItem("ticketban_token");
    localStorage.removeItem("ticketban_admin");
    setToken("");
    setAdmin(null);
  };

  return (
    <AuthContext.Provider
      value={{ token, admin, isAuthenticated: Boolean(token), login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
