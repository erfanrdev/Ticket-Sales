const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const tripRouters = require("./routers/tripRouters");
const adminRouters = require("./routers/adminRouters");
const authRouters = require("./routers/authRouters");
const seedAdmin = require("./utils/seedAdmin");
const { describeStatus } = require("./utils/zarinpal");
const { isUsingDefaultSecret } = require("./utils/jwtConfig");
const { startExpirationScheduler } = require("./utils/expireReservations");

const app = express();

// پشت پروکسی معکوس (nginx و مشابه آن) بدون این تنظیم، req.ip آدرسِ خودِ
// پروکسی می‌شود و همه کاربران در یک سطل محدودسازی نرخ می‌افتند.
// TRUST_PROXY را در استقرار پشت پروکسی روی true یا تعداد هاپ‌ها تنظیم کنید.
const trustProxy = process.env.TRUST_PROXY;

if (trustProxy) {
  const asNumber = Number(trustProxy);
  app.set(
    "trust proxy",
    Number.isNaN(asNumber) ? trustProxy === "true" : asNumber,
  );
}

// در توسعه هر مبدأ مجاز است؛ در پروداکشن با CORS_ORIGIN محدود کنید
const corsOrigin = process.env.CORS_ORIGIN;

app.use(
  cors(corsOrigin ? { origin: corsOrigin.split(",").map((o) => o.trim()) } : {}),
);
app.use(express.json({ limit: "100kb" }));

app.get("/health", (req, res) => {
  res.json({
    success: true,
    status: "ok",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
  });
});

app.use("/trips", tripRouters);
app.use("/admin", adminRouters);
app.use("/auth", authRouters);

// مسیر ناشناخته باید JSON برگرداند، نه صفحه HTML پیش‌فرض اکسپرس
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `مسیر ${req.method} ${req.originalUrl} پیدا نشد.`,
  });
});

// هندلر خطای سراسری تا هیچ خطای مدیریت‌نشده‌ای به HTML ختم نشود
app.use((error, req, res, next) => {
  console.error(error);

  if (res.headersSent) return next(error);

  // خطای بدنه JSON نامعتبر
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      message: "بدنه درخواست JSON معتبر نیست.",
    });
  }

  res.status(error.status || 500).json({
    success: false,
    message: error.message || "خطای داخلی سرور.",
  });
});

const MONGO_URI =
  process.env.MONGO_URI || "mongodb://localhost/trip?replicaSet=rs0";
const PORT = Number(process.env.PORT) || 3000;

// اتصال به دیتابیس و زمان‌بندی فقط وقتی برنامه مستقیم اجرا شود (npm start).
// با این کار می‌توان اپ را در تست‌ها require کرد بدون اینکه تایمر یا اتصال باز بماند.
const start = async () => {
  startExpirationScheduler();

  try {
    await mongoose.connect(MONGO_URI);
  } catch (err) {
    // اتصال ناموفق قبلاً فقط لاگ می‌شد و سرور هرگز بالا نمی‌آمد
    console.error("❌ اتصال به MongoDB ناموفق بود:");
    console.error(err.message);
    console.error(
      "   بک‌اند بدون دیتابیس بالا نمی‌آید. آدرس را با MONGO_URI تنظیم کنید.",
    );
    process.exit(1);
  }

  // خطای ساخت مدیر پیش‌فرض باید از خطای اتصال تفکیک شود؛ پیش‌تر هر دو با
  // پیام «اتصال به MongoDB ناموفق بود» گزارش می‌شدند که گمراه‌کننده بود.
  try {
    await seedAdmin();
  } catch (err) {
    console.error("❌ ساخت مدیر پیش‌فرض ناموفق بود:");
    console.error(err.message);
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log("Connected to database...");
    console.log(`Start app on port ${PORT}...`);
    console.log(`ℹ️  ${describeStatus()}`);

    if (isUsingDefaultSecret()) {
      console.warn(
        "⚠️  JWT_SECRET تنظیم نشده و از کلید پیش‌فرض توسعه استفاده می‌شود. " +
          "در پروداکشن حتماً یک کلید تصادفی طولانی تنظیم کنید.",
      );
    }
  });
};

if (require.main === module) {
  start();
}

module.exports = app;
module.exports.start = start;
