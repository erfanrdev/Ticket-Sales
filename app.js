const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const app = express();
const tripRouters = require("./routers/tripRouters");
const adminRouters = require("./routers/adminRouters");
const authRouters = require("./routers/authRouters");
const seedAdmin = require("./utils/seedAdmin");
require("./utils/expireReservations");

app.use(cors());
app.use(express.json());

app.use("/trips", tripRouters);

app.use("/admin", adminRouters);

app.use("/auth", authRouters);

const MONGO_URI =
  process.env.MONGO_URI || "mongodb://localhost/trip?replicaSet=rs0";
const PORT = Number(process.env.PORT) || 3000;

mongoose
  .connect(MONGO_URI)
  .then(async () => {
    await seedAdmin();
    app.listen(PORT, () => {
      console.log("Connected to database...");
      console.log(`Start app on port ${PORT}...`);
    });
  })
  .catch((err) => {
    // اتصال ناموفق قبلاً فقط لاگ می‌شد و سرور هرگز بالا نمی‌آمد
    console.error("❌ اتصال به MongoDB ناموفق بود:");
    console.error(err.message);
    console.error(
      "   بک‌اند بدون دیتابیس بالا نمی‌آید. آدرس را با MONGO_URI تنظیم کنید.",
    );
    process.exit(1);
  });
