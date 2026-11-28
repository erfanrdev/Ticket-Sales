const express = require("express");
const router = express.Router();
const authControllers = require("../controllers/authController");
const { protect } = require("../middleware/auth");
const { loginLimiter } = require("../middleware/rateLimit");

// محدودسازی تلاش‌های ورود برای جلوگیری از brute-force
router.post("/login", loginLimiter, authControllers.login);

// اعتبارسنجی توکن جاری (برای بررسی نشست هنگام بارگذاری اپ)
router.get("/me", protect, authControllers.me);

module.exports = router;
