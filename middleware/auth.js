const jwt = require("jsonwebtoken");

// محافظت از روت‌های مدیریت: توکن JWT معتبر در هدر Authorization لازم است
exports.protect = (req, res, next) => {
  const header = req.headers.authorization;

  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "برای دسترسی به این بخش باید وارد شوید.",
    });
  }

  const token = header.split(" ")[1];

  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET || "dev-secret-change-me",
    );
    req.admin = decoded;
    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: "توکن نامعتبر است. لطفاً دوباره وارد شوید.",
    });
  }
};
