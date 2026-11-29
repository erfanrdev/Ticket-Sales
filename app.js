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

// Behind a reverse proxy (nginx and similar), req.ip is the proxy's own
// address unless this is set, so every user would share one rate-limit bucket.
// Set TRUST_PROXY to true or a hop count when deployed behind a proxy.
const trustProxy = process.env.TRUST_PROXY;

if (trustProxy) {
  const asNumber = Number(trustProxy);
  app.set(
    "trust proxy",
    Number.isNaN(asNumber) ? trustProxy === "true" : asNumber,
  );
}

// Every origin is allowed in development; restrict with CORS_ORIGIN in production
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

// An unknown path must return JSON, not Express' default HTML page
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `مسیر ${req.method} ${req.originalUrl} پیدا نشد.`,
  });
});

// Global error handler so no unhandled error ends up as HTML
app.use((error, req, res, next) => {
  console.error(error);

  if (res.headersSent) return next(error);

  // Malformed JSON body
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

// Connect to the database and start the scheduler only when the app is run
// directly (npm start). This keeps it requireable in tests without leaving a
// timer or a connection open.
const start = async () => {
  startExpirationScheduler();

  try {
    await mongoose.connect(MONGO_URI);
  } catch (err) {
    // A failed connection used to be logged only, so the server never came up
    console.error("❌ اتصال به MongoDB ناموفق بود:");
    console.error(err.message);
    console.error(
      "   بک‌اند بدون دیتابیس بالا نمی‌آید. آدرس را با MONGO_URI تنظیم کنید.",
    );
    process.exit(1);
  }

  // Seeding the default admin must be reported separately from connecting; both
  // used to fail with the same misleading "MongoDB connection failed" message.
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
