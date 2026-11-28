import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Header() {
  const { isAuthenticated, admin, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  return (
    <header className="app-header">
      <div className="container header-inner">
        <Link to="/" className="logo">
          <span className="logo-icon">🚌</span>
          <span className="logo-text">بلیط‌بان</span>
        </Link>
        <nav className="main-nav">
          <NavLink to="/" end>
            جستجوی سفر
          </NavLink>
          {isAuthenticated ? (
            <>
              <NavLink to="/admin">داشبورد مدیریت</NavLink>
              <button type="button" className="btn btn-logout" onClick={handleLogout}>
                خروج ({admin?.username})
              </button>
            </>
          ) : (
            <NavLink to="/login">ورود مدیر</NavLink>
          )}
        </nav>
      </div>
    </header>
  );
}
