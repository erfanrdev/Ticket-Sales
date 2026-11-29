const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require("../utils/jwtConfig");

// Protects admin routes: requires a valid JWT in the Authorization header
exports.protect = (req, res, next) => {
  const header = req.headers.authorization;

  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "برای دسترسی به این بخش باید وارد شوید.",
    });
  }

  const token = header.split(" ")[1];

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "توکن ارسال نشده است.",
    });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.admin = decoded;
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message:
        error.name === "TokenExpiredError"
          ? "نشست شما منقضی شده است. لطفاً دوباره وارد شوید."
          : "توکن نامعتبر است. لطفاً دوباره وارد شوید.",
    });
  }
};
