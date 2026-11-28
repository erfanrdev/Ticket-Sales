const ZarinpalCheckout = require("zarinpal-checkout");

// شناسه پذیرنده از محیط خوانده می‌شود؛ مقدار پیش‌فرض فقط برای توسعه است
// و در پروداکشن حتماً باید با ZARINPAL_MERCHANT_ID جایگزین شود.
const PLACEHOLDER_MERCHANT_ID = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx";

const merchantId =
  process.env.ZARINPAL_MERCHANT_ID || PLACEHOLDER_MERCHANT_ID;

// «sandbox» یعنی درگاه آزمایشی. در پروداکشن باید غیرفعال باشد.
const isSandbox =
  String(process.env.ZARINPAL_SANDBOX ?? "true").toLowerCase() !== "false";

// اگر شناسه پذیرنده طول نامعتبر داشته باشد، کتابخانه در زمان ساخت خطا می‌دهد.
// اینجا آن را کنترل می‌کنیم تا سرور با پیام روشن متوقف شود نه با خطای مبهم.
let zarinpal = null;
let configError = "";

if (merchantId.length !== 36) {
  configError = `ZARINPAL_MERCHANT_ID باید ۳۶ نویسه باشد (طول فعلی: ${merchantId.length}).`;
} else {
  try {
    zarinpal = ZarinpalCheckout.create(merchantId, isSandbox);
  } catch (error) {
    configError = error.message;
  }
}

const isConfigured = () => Boolean(zarinpal) && merchantId !== PLACEHOLDER_MERCHANT_ID;

const isAvailable = () => Boolean(zarinpal);

const describeStatus = () => {
  if (configError) return `درگاه پرداخت پیکربندی نشده: ${configError}`;
  if (merchantId === PLACEHOLDER_MERCHANT_ID) {
    return `درگاه پرداخت با شناسه نمونه (${isSandbox ? "sandbox" : "production"}) فعال است؛ برای پرداخت واقعی ZARINPAL_MERCHANT_ID را تنظیم کنید.`;
  }
  return `درگاه پرداخت فعال است (حالت: ${isSandbox ? "sandbox" : "production"}).`;
};

module.exports = {
  zarinpal,
  isConfigured,
  isAvailable,
  describeStatus,
  isSandbox,
};
