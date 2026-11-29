const ZarinpalCheckout = require("zarinpal-checkout");

// The merchant ID comes from the environment; the default is for development
// only and must be replaced with ZARINPAL_MERCHANT_ID in production.
const PLACEHOLDER_MERCHANT_ID = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx";

const merchantId =
  process.env.ZARINPAL_MERCHANT_ID || PLACEHOLDER_MERCHANT_ID;

// "sandbox" means the test gateway; it must be off in production
const isSandbox =
  String(process.env.ZARINPAL_SANDBOX ?? "true").toLowerCase() !== "false";

// If the merchant ID has an invalid length the library throws at construction.
// It is checked here so the server stops with a clear message, not an obscure one.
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
