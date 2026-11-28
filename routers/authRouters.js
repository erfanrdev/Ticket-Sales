const express = require("express");
const router = express.Router();
const authControllers = require("../controllers/authController");
const { loginLimiter } = require("../middleware/rateLimit");

// محدودسازی تلاش‌های ورود برای جلوگیری از brute-force
router.post("/login", loginLimiter, authControllers.login);

module.exports = router;
