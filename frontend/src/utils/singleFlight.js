// اجرای یک‌بارمصرفِ یک تابع ناهمگام برای یک کلید مشخص.
//
// تأیید پرداخت یک عملیات «یک‌بار مصرف» است: رزرو را CONFIRMED و بلیط صادر
// می‌کند. در حالت StrictMode ری‌اکت ۱۸، افکت‌ها عمداً دوبار اجرا می‌شوند و
// بدون این محافظ دو درخواست به سرور می‌رفت که دومی رزرو را «پیش‌تر تأییدشده»
// پیدا می‌کرد و صفحه به‌جای رسید، پیام خطا نشان می‌داد.
//
// دو فراخوانی هم‌زمان با کلید یکسان، همان یک Promise را دریافت می‌کنند؛
// پس از settle شدن، کلید پاک می‌شود تا تلاش دوباره‌ی واقعی کاربر کار کند.
export function createSingleFlight() {
  const inflight = new Map();

  const run = (key, fn) => {
    if (inflight.has(key)) return inflight.get(key);

    const promise = Promise.resolve()
      .then(fn)
      .finally(() => {
        inflight.delete(key);
      });

    inflight.set(key, promise);
    return promise;
  };

  run.size = () => inflight.size;

  return run;
}
