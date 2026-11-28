import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

// فقط مدیر واردشده می‌تواند به این بخش‌ها دسترسی داشته باشد
export default function ProtectedRoute({ children }) {
  const { isAuthenticated, checkingStoredSession } = useAuth();

  // تا زمانی که توکن ذخیره‌شده اعتبارسنجی نشده، داشبورد رندر نمی‌شود
  if (checkingStoredSession) {
    return (
      <main className="container">
        <p className="empty-state">در حال بررسی نشست کاربری...</p>
      </main>
    );
  }

  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return children;
}
