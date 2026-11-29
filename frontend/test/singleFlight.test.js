import test from "node:test";
import assert from "node:assert/strict";

import { createSingleFlight } from "../src/utils/singleFlight.js";

test("دو فراخوانی هم‌زمان با کلید یکسان، تابع را فقط یک‌بار اجرا می‌کند", async () => {
  const run = createSingleFlight();
  let calls = 0;

  // Simulating React StrictMode: two effects back to back, both with the same key
  const [a, b] = await Promise.all([
    run("AUTH-1|OK", async () => {
      calls += 1;
      return { ok: true };
    }),
    run("AUTH-1|OK", async () => {
      calls += 1;
      return { ok: "دوباره اجرا شد" };
    }),
  ]);

  assert.equal(calls, 1, "تابع باید دقیقاً یک‌بار اجرا می‌شد");
  assert.deepEqual(a, { ok: true });
  assert.deepEqual(b, { ok: true }, "هر دو باید همان نتیجه نخست را بگیرند");
});

test("هر دو فراخوانی همان نمونه Promise را دریافت می‌کنند", () => {
  const run = createSingleFlight();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });

  const first = run("k", () => gate);
  const second = run("k", () => gate);

  assert.equal(first, second);
  assert.equal(run.size(), 1);

  release("done");
  return first;
});

test("پس از پایان کار، کلید آزاد می‌شود تا تلاش دوباره واقعی ممکن باشد", async () => {
  const run = createSingleFlight();
  let calls = 0;
  const fn = async () => ++calls;

  assert.equal(await run("k", fn), 1);
  assert.equal(run.size(), 0, "کلید باید پس از settle پاک شود");

  // The "retry" button on the payment result page depends on this behaviour
  assert.equal(await run("k", fn), 2);
  assert.equal(calls, 2);
});

test("کلیدهای مختلف مستقل از هم اجرا می‌شوند", async () => {
  const run = createSingleFlight();
  const seen = [];

  await Promise.all([
    run("A|OK", async () => seen.push("A")),
    run("B|OK", async () => seen.push("B")),
    run("A|OK", async () => seen.push("A-دوباره")),
  ]);

  assert.deepEqual(seen.sort(), ["A", "B"]);
});

test("خطا به هر دو فراخوانی هم‌زمان می‌رسد و کلید آزاد می‌شود", async () => {
  const run = createSingleFlight();
  let calls = 0;

  const fn = async () => {
    calls += 1;
    const err = new Error("درگاه در دسترس نیست");
    err.status = 503;
    throw err;
  };

  const results = await Promise.allSettled([run("k", fn), run("k", fn)]);

  assert.equal(calls, 1, "حتی در حالت خطا نباید دوبار اجرا می‌شد");
  assert.equal(results[0].status, "rejected");
  assert.equal(results[1].status, "rejected");
  assert.equal(results[0].reason.status, 503);
  assert.equal(run.size(), 0);

  // After an error, a retry must still be possible
  await assert.rejects(run("k", fn), /درگاه در دسترس نیست/);
  assert.equal(calls, 2);
});
