const test = require("node:test");
const assert = require("node:assert/strict");

const app = require("../app");
const Admin = require("../models/admin");
const { createLoginLimiter } = require("../middleware/rateLimit");

const startServer = () =>
  new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });

const stopServer = (server) => new Promise((resolve) => server.close(resolve));

const postLogin = (server, body = { username: "admin", password: "wrong" }) =>
  fetch(`http://127.0.0.1:${server.address().port}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

test("createLoginLimiter تا رسیدن به آستانه اجازه می‌دهد و سپس 429 می‌دهد", (t) => {
  const limiter = createLoginLimiter({ max: 3, windowMs: 60_000 });
  t.after(() => limiter.stop());

  const makeRes = () => {
    const res = {
      statusCode: 200,
      headers: {},
      set(k, v) {
        this.headers[k] = v;
        return this;
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    return res;
  };

  const attempt = (key, statusCode = 401) => {
    const req = { ip: key };
    const res = makeRes();
    let nextCalled = false;
    limiter(req, res, () => {
      nextCalled = true;
    });
    if (nextCalled) {
      res.statusCode = statusCode;
      res.json({ success: statusCode < 400 });
    }
    return { res, nextCalled };
  };

  // Three failed attempts are allowed
  for (let i = 0; i < 3; i += 1) {
    const { nextCalled, res } = attempt("1.2.3.4");
    assert.equal(nextCalled, true, `تلاش ${i + 1} باید اجازه می‌گرفت`);
    assert.equal(res.statusCode, 401);
  }

  // The fourth attempt must be blocked
  const blocked = attempt("1.2.3.4");
  assert.equal(blocked.nextCalled, false, "باید مسدود می‌شد");
  assert.equal(blocked.res.statusCode, 429);
  assert.ok(blocked.res.headers["Retry-After"]);
  assert.match(blocked.res.body.message, /تلاش‌های ناموفق/);
});

test("ورود موفق شمارنده را صفر می‌کند", (t) => {
  const limiter = createLoginLimiter({ max: 2, windowMs: 60_000 });
  t.after(() => limiter.stop());

  limiter.recordFailure("5.6.7.8");
  assert.equal(limiter.size(), 1);

  limiter.recordSuccess("5.6.7.8");
  assert.equal(limiter.size(), 0, "ورود موفق باید شمارنده را پاک کند");
});

test("کلیدهای مختلف مستقل از هم شمرده می‌شوند", (t) => {
  const limiter = createLoginLimiter({ max: 1, windowMs: 60_000 });
  t.after(() => limiter.stop());

  limiter.recordFailure("a");
  limiter.recordFailure("b");

  assert.equal(limiter.size(), 2);
});

test("پس از انقضای پنجره، دسترسی دوباره باز می‌شود", async (t) => {
  const limiter = createLoginLimiter({ max: 1, windowMs: 40 });
  t.after(() => limiter.stop());

  const req = { ip: "9.9.9.9" };
  const makeRes = () => ({
    statusCode: 200,
    headers: {},
    set() {
      return this;
    },
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  });

  let blocked = false;
  const run = () => {
    const res = makeRes();
    let nextCalled = false;
    limiter(req, res, () => {
      nextCalled = true;
    });
    if (nextCalled) {
      res.statusCode = 401;
      res.json({});
    } else {
      blocked = true;
    }
    return nextCalled;
  };

  assert.equal(run(), true, "تلاش اول باید اجازه بگیرد");
  assert.equal(run(), false, "تلاش دوم باید مسدود شود");
  assert.equal(blocked, true);

  await new Promise((r) => setTimeout(r, 60));

  assert.equal(run(), true, "پس از انقضای پنجره باید باز شود");
});

test("POST /auth/login با رمز اشتباه 401 می‌دهد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  // Admin is not found; the dummy-hash comparison path is taken
  t.mock.method(Admin, "findOne", () => Promise.resolve(null));

  const res = await postLogin(server);
  const body = await res.json();

  assert.equal(res.status, 401);
  assert.equal(body.success, false);
  assert.match(body.message, /نام کاربری یا رمز عبور اشتباه/);
});

test("POST /auth/login پس از تلاش‌های زیاد 429 می‌دهد", async (t) => {
  const server = await startServer();
  t.after(() => stopServer(server));

  t.mock.method(Admin, "findOne", () => Promise.resolve(null));

  // Reset the shared limiter instance so the previous test does not leak in
  const { loginLimiter } = require("../middleware/rateLimit");
  loginLimiter.reset();
  t.after(() => loginLimiter.reset());

  // The default threshold is 5, so six attempts are made
  let lastStatus = null;
  for (let i = 0; i < 6; i += 1) {
    const res = await postLogin(server);
    lastStatus = res.status;
    await res.json();
  }

  assert.equal(lastStatus, 429, "تلاش ششم باید مسدود می‌شد");
});

test("پشت NAT مشترک، تلاش‌های ناموفق یک کاربر دیگری را قفل نمی‌کند", (t) => {
  const limiter = createLoginLimiter({ max: 2, windowMs: 60_000 });
  t.after(() => limiter.stop());

  const makeRes = () => ({
    statusCode: 200,
    headers: {},
    set() {
      return this;
    },
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  });

  const attempt = (username) => {
    const req = { ip: "10.0.0.1", body: { username } };
    const res = makeRes();
    let nextCalled = false;
    limiter(req, res, () => {
      nextCalled = true;
    });
    if (nextCalled) {
      res.statusCode = 401;
      res.json({ success: false });
    }
    return nextCalled;
  };

  // Two failed attempts for alice (threshold = 2)
  assert.equal(attempt("alice"), true);
  assert.equal(attempt("alice"), true);
  // alice's third attempt is blocked
  assert.equal(attempt("alice"), false, "alice باید قفل می‌شد");

  // but bob from the same IP can still try
  assert.equal(attempt("bob"), true, "bob نباید به‌خاطر alice قفل شود");
});

test("brute-force روی یک حساب از یک IP همچنان مسدود می‌شود", (t) => {
  const limiter = createLoginLimiter({ max: 3, windowMs: 60_000 });
  t.after(() => limiter.stop());

  const makeRes = () => ({
    statusCode: 200,
    headers: {},
    set() {
      return this;
    },
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  });

  const attempt = () => {
    const req = { ip: "1.2.3.4", body: { username: "ADMIN" } };
    const res = makeRes();
    let nextCalled = false;
    limiter(req, res, () => {
      nextCalled = true;
    });
    if (nextCalled) {
      res.statusCode = 401;
      res.json({ success: false });
    }
    return nextCalled;
  };

  for (let i = 0; i < 3; i += 1) assert.equal(attempt(), true);
  assert.equal(attempt(), false, "تلاش چهارم باید مسدود شود");
});

test("نام کاربری با تفاوت بزرگی/کوچکی حروف یکسان شمرده می‌شود", (t) => {
  const limiter = createLoginLimiter({ max: 1, windowMs: 60_000 });
  t.after(() => limiter.stop());

  const makeRes = () => ({
    statusCode: 200,
    headers: {},
    set() {
      return this;
    },
    status(c) {
      this.statusCode = c;
      return this;
    },
    json() {
      return this;
    },
  });

  const attempt = (username) => {
    const req = { ip: "1.1.1.1", body: { username } };
    const res = makeRes();
    let nextCalled = false;
    limiter(req, res, () => {
      nextCalled = true;
    });
    if (nextCalled) {
      res.statusCode = 401;
      res.json({});
    }
    return nextCalled;
  };

  assert.equal(attempt("Admin"), true);
  assert.equal(attempt("admin"), false, "باید همان حساب شمرده شود");
  assert.equal(attempt("ADMIN"), false);
});

test("pruneExpired رکوردهای منقضی را پاک می‌کند", async (t) => {
  const limiter = createLoginLimiter({ max: 2, windowMs: 20 });
  t.after(() => limiter.stop());

  limiter.recordFailure("x");
  limiter.recordFailure("y");
  assert.equal(limiter.size(), 2);

  await new Promise((r) => setTimeout(r, 40));
  limiter.pruneExpired();

  assert.equal(limiter.size(), 0);
});
