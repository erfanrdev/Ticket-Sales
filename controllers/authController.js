const jwt = require("jsonwebtoken");
const Admin = require("../models/admin");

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

    if (!admin || !(await admin.comparePassword(password))) {
      return res.status(401).json({
        success: false,
        message: "نام کاربری یا رمز عبور اشتباه است.",
      });
    }

    const token = jwt.sign(
      { id: admin._id, username: admin.username },
      process.env.JWT_SECRET || "dev-secret-change-me",
      { expiresIn: "7d" },
    );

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
