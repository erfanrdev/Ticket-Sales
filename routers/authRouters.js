const express = require("express");
const router = express.Router();
const authControllers = require("../controllers/authController");
const { protect } = require("../middleware/auth");
const { loginLimiter } = require("../middleware/rateLimit");

// Rate limit login attempts to prevent brute-force
router.post("/login", loginLimiter, authControllers.login);

// Validate the current token (used to check the session on app load)
router.get("/me", protect, authControllers.me);

module.exports = router;
