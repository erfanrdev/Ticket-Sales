import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

// فقط مدیر واردشده می‌تواند به این بخش‌ها دسترسی داشته باشد
export default function ProtectedRoute({ children }) {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return children;
}
