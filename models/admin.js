const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const adminSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true },
    password: { type: String, required: true },
  },
  { timestamps: true },
);

// هش کردن رمز عبور قبل از ذخیره
adminSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 10);
});

// مقایسه رمز عمداً روی مدل تعریف نشده است: بررسی ورود در
// controllers/authController.js انجام می‌شود تا در نبود مدیر هم یک مقایسه
// bcrypt با هش ساختگی صورت گیرد و زمان پاسخ، وجود نام کاربری را لو ندهد.

module.exports = mongoose.model("Admin", adminSchema);
