const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const Admin = require("../models/admin");
const { JWT_SECRET, TOKEN_TTL } = require("../utils/jwtConfig");

// Dummy hash so a missing user still costs one bcrypt comparison;
// otherwise responses were distinguishable by timing (username enumeration).
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", 10);

exports.login = async (req, res) => {
  try {
    const { username, password } = req.body || {};

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: "نام کاربری و رمز عبور الزامی است.",
      });
    }

    const admin = await Admin.findOne({ username: String(username).trim() });

    const passwordMatches = await bcrypt.compare(
      String(password),
      admin ? admin.password : DUMMY_HASH,
    );

    if (!admin || !passwordMatches) {
      return res.status(401).json({
        success: false,
        message: "نام کاربری یا رمز عبور اشتباه است.",
      });
    }

    const token = jwt.sign({ id: admin._id, username: admin.username }, JWT_SECRET, {
      expiresIn: TOKEN_TTL,
    });

    res.status(200).json({
      success: true,
      message: "ورود با موفقیت انجام شد.",
      data: {
        token,
        admin: { id: admin._id, username: admin.username },
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "خطا در ورود به سیستم",
      error: error.message,
    });
  }
};

// Validate the token stored in the browser; a 401 means expired or invalid
exports.me = async (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      admin: { id: req.admin?.id, username: req.admin?.username },
    },
  });
};
