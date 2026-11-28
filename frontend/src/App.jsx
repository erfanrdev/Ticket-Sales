import { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Header from "./components/Header";
import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider } from "./context/AuthContext";
import HomePage from "./pages/HomePage";
import TripPage from "./pages/TripPage";
import PaymentResultPage from "./pages/PaymentResultPage";
import LoginPage from "./pages/LoginPage";
import AdminDashboard from "./pages/AdminDashboard";
import { isDemoMode } from "./api/client";

function DemoBanner() {
  const [show, setShow] = useState(isDemoMode());

  useEffect(() => {
    const handler = () => setShow(true);
    window.addEventListener("ticketban:demo", handler);
    return () => window.removeEventListener("ticketban:demo", handler);
  }, []);

  if (!show) return null;
  return (
    <div className="demo-banner">
      ⚠️ حالت نمایشی: بک‌اند در دسترس نیست و داده‌های نمونه نمایش داده می‌شود. برای اتصال واقعی، بک‌اند را روی پورت ۳۰۰۰ اجرا کنید.
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <div className="app">
          <Header />
          <DemoBanner />
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/trip/:tripId" element={<TripPage />} />
            <Route path="/payment-result" element={<PaymentResultPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/admin"
              element={
                <ProtectedRoute>
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />
          </Routes>
          <footer className="app-footer">
            <div className="container">بلیط‌بان — خرید آنلاین بلیط اتوبوس</div>
          </footer>
        </div>
      </BrowserRouter>
    </AuthProvider>
  );
}
