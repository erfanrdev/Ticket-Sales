// محدودسازی نرخ تلاش‌های ورود برای جلوگیری از brute-force.
// بدون وابستگی خارجی: یک شمارنده در حافظه با پاک‌سازی دوره‌ای.
//
// فقط تلاش‌های «ناموفق» شمرده می‌شوند و ورود موفق شمارنده را صفر می‌کند،
// پس کاربری که گهگاه رمز را اشتباه می‌زند قفل نمی‌شود.

const createLoginLimiter = ({
  windowMs = 15 * 60 * 1000,
  max = 5,
  cleanupIntervalMs = 60 * 1000,
} = {}) => {
  /** @type {Map<string, { count: number, resetAt: number }>} */
  const hits = new Map();

  // کلید = IP + نام کاربری.
  // اگر فقط IP بود، پشت یک NAT مشترک ۵ تلاش ناموفقِ یک نفر، ورود را برای
  // همه‌ی آن شبکه می‌بست. با افزودن نام کاربری، هر حساب به‌طور مستقل
  // محافظت می‌شود و brute-force روی یک حساب همچنان مسدود می‌ماند.
  const clientKey = (req) => {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const username = String(req.body?.username ?? "").trim().toLowerCase();
    return username ? `${ip}|${username}` : ip;
  };

  const pruneExpired = (now = Date.now()) => {
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  };

  // تایمر پاک‌سازی نباید مانع خروج پروسه شود (مهم برای تست‌ها)
  const timer = setInterval(() => pruneExpired(), cleanupIntervalMs);
  if (typeof timer.unref === "function") timer.unref();

  const recordFailure = (key) => {
    const now = Date.now();
    const entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return 1;
    }

    entry.count += 1;
    return entry.count;
  };

  const recordSuccess = (key) => hits.delete(key);

  const middleware = (req, res, next) => {
    const key = clientKey(req);
    const now = Date.now();
    const entry = hits.get(key);

    if (entry && entry.resetAt <= now) {
      hits.delete(key);
    }

    const current = hits.get(key);

    if (current && current.count >= max) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((current.resetAt - now) / 1000),
      );

      res.set("Retry-After", String(retryAfterSeconds));

      return res.status(429).json({
        success: false,
        message: `تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً ${retryAfterSeconds} ثانیه دیگر دوباره تلاش کنید.`,
        data: { retryAfterSeconds },
      });
    }

    // نتیجه پاسخ را بدون تغییر در کنترلر مشاهده می‌کنیم
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode === 401) recordFailure(key);
      else if (res.statusCode >= 200 && res.statusCode < 300) recordSuccess(key);
      return originalJson(body);
    };

    next();
  };

  // برای تست و استفاده مستقیم
  middleware.recordFailure = recordFailure;
  middleware.recordSuccess = recordSuccess;
  middleware.pruneExpired = pruneExpired;
  middleware.size = () => hits.size;
  middleware.reset = () => hits.clear();
  middleware.stop = () => clearInterval(timer);

  return middleware;
};

const loginLimiter = createLoginLimiter({
  windowMs: Number(process.env.LOGIN_RATE_WINDOW_MS) || 15 * 60 * 1000,
  max: Number(process.env.LOGIN_RATE_MAX) || 5,
});

module.exports = { createLoginLimiter, loginLimiter };
