const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const adminSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true },
    password: { type: String, required: true },
  },
  { timestamps: true },
);

adminSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 10);
});

// comparePassword is deliberately not defined on the model: login is checked in
// controllers/authController.js so a missing admin still costs one bcrypt
// comparison against a dummy hash and response timing cannot reveal whether the
// username exists.

module.exports = mongoose.model("Admin", adminSchema);
