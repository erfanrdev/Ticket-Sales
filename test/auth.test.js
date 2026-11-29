const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

const { protect } = require("../middleware/auth");
const { JWT_SECRET, TOKEN_TTL } = require("../utils/jwtConfig");

// Fake response object to capture statusCode and the JSON body
const mockResponse = () => {
  const res = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
};

const runProtect = (req) => {
  const res = mockResponse();
  let nextCalled = false;
  protect(req, res, () => {
    nextCalled = true;
  });
  return { res, nextCalled };
};

test("protect توکن معتبر را می‌پذیرد و اطلاعات مدیر را روی req می‌گذارد", () => {
  const token = jwt.sign({ id: "abc123", username: "admin" }, JWT_SECRET, {
    expiresIn: TOKEN_TTL,
  });

  const req = { headers: { authorization: `Bearer ${token}` } };
  const { res, nextCalled } = runProtect(req);

  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, null);
  assert.equal(req.admin.username, "admin");
});

test("protect درخواست بدون هدر Authorization را با 401 رد می‌کند", () => {
  const { res, nextCalled } = runProtect({ headers: {} });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.success, false);
});

test("protect هدر بدون پیشوند Bearer را با 401 رد می‌کند", () => {
  const { res, nextCalled } = runProtect({
    headers: { authorization: "Token abc" },
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
});

test("protect توکن امضاشده با کلید اشتباه را رد می‌کند", () => {
  const forged = jwt.sign({ id: "x", username: "hacker" }, "wrong-secret");
  const { res, nextCalled } = runProtect({
    headers: { authorization: `Bearer ${forged}` },
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
});

test("protect توکن منقضی‌شده را با پیام اختصاصی رد می‌کند", () => {
  const expired = jwt.sign({ id: "x", username: "admin" }, JWT_SECRET, {
    expiresIn: "-1s",
  });
  const { res, nextCalled } = runProtect({
    headers: { authorization: `Bearer ${expired}` },
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
  assert.match(res.body.message, /منقضی/);
});

test("protect توکن بی‌محتوا بعد از Bearer را رد می‌کند", () => {
  const { res, nextCalled } = runProtect({ headers: { authorization: "Bearer " } });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
});

test("کلید JWT میان صدور و اعتبارسنجی مشترک است", () => {
  // If these two ever diverge, admin login always fails
  const authControllerSource = require("node:fs").readFileSync(
    require.resolve("../controllers/authController"),
    "utf8",
  );
  const middlewareSource = require("node:fs").readFileSync(
    require.resolve("../middleware/auth"),
    "utf8",
  );

  assert.match(authControllerSource, /require\("\.\.\/utils\/jwtConfig"\)/);
  assert.match(middlewareSource, /require\("\.\.\/utils\/jwtConfig"\)/);
  assert.ok(!authControllerSource.includes("dev-secret-change-me"));
  assert.ok(!middlewareSource.includes("dev-secret-change-me"));
});

test("bcrypt هش و مقایسه رمز به‌درستی کار می‌کند", async () => {
  const bcrypt = require("bcryptjs");
  const hash = await bcrypt.hash("admin123", 10);

  assert.notEqual(hash, "admin123");
  assert.equal(await bcrypt.compare("admin123", hash), true);
  assert.equal(await bcrypt.compare("wrong", hash), false);
});
