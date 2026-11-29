import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(username.trim(), password);
      navigate("/admin", { replace: true });
    } catch (err) {
      setError(err.message || "خطا در ورود به سیستم");
    } finally {
      setLoading(false);
    }
  };

  // An authenticated user does not need to see the login form
  if (isAuthenticated) return <Navigate to="/admin" replace />;

  return (
    <main className="container">
      <section className="login-wrap">
        <div className="login-card">
          <div className="login-icon">🔐</div>
          <h2>ورود مدیر</h2>
          <p className="hint">برای مدیریت سفرها وارد حساب خود شوید.</p>

          <form onSubmit={handleSubmit} className="login-form">
            <label className="field">
              <span>نام کاربری</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                autoComplete="username"
              />
            </label>
            <label className="field">
              <span>رمز عبور</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
              />
            </label>

            {error && <div className="alert alert-error">{error}</div>}

            <button type="submit" className="btn btn-primary btn-lg" disabled={loading}>
              {loading ? "در حال ورود..." : "ورود"}
            </button>
          </form>

          <p className="hint demo-hint">
            💡 در حالت نمایشی (بدون بک‌اند): نام کاربری <code dir="ltr">admin</code> و رمز عبور <code dir="ltr">admin123</code>
          </p>
        </div>
      </section>
    </main>
  );
}
