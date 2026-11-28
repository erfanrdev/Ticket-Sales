const Admin = require("../models/admin");

// اگر هیچ مدیری وجود نداشته باشد، یک مدیر پیش‌فرض می‌سازد.
// نام کاربری و رمز عبور از متغیرهای محیطی خوانده می‌شوند:
//   ADMIN_USERNAME (پیش‌فرض: admin) و ADMIN_PASSWORD (پیش‌فرض: admin123)
const seedAdmin = async () => {
  const count = await Admin.countDocuments();
  if (count === 0) {
    await Admin.create({
      username: process.env.ADMIN_USERNAME || "admin",
      password: process.env.ADMIN_PASSWORD || "admin123",
    });
    console.log(
      "✅ مدیر پیش‌فرض ساخته شد (نام کاربری: %s). در پروداکشن حتماً رمز را تغییر دهید.",
      process.env.ADMIN_USERNAME || "admin",
    );
  }
};

module.exports = seedAdmin;
