import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

// Only an authenticated admin can reach these sections
export default function ProtectedRoute({ children }) {
  const { isAuthenticated, checkingStoredSession } = useAuth();

  // The dashboard is not rendered until the stored token has been validated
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
