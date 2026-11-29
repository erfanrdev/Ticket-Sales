// Rate limiting for login attempts to prevent brute-force attacks.
// No external dependency: an in-memory counter with periodic pruning.
//
// Only failed attempts are counted and a successful login resets the counter,
// so a user who mistypes a password now and then is not locked out.

const createLoginLimiter = ({
  windowMs = 15 * 60 * 1000,
  max = 5,
  cleanupIntervalMs = 60 * 1000,
} = {}) => {
  /** @type {Map<string, { count: number, resetAt: number }>} */
  const hits = new Map();

  // Key = IP + username.
  // With the IP alone, five failed attempts by one person behind a shared NAT
  // would lock out login for that whole network. Including the username protects
  // each account independently while still blocking brute-force on one account.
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

  // The prune timer must not keep the process alive (matters for tests)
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

    // Observe the response outcome without touching the controller
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode === 401) recordFailure(key);
      else if (res.statusCode >= 200 && res.statusCode < 300) recordSuccess(key);
      return originalJson(body);
    };

    next();
  };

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
