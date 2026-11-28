// کلید JWT در یک نقطه تعریف می‌شود تا میان «صدور توکن» و «اعتبارسنجی توکن»
// اختلاف پیش نیاید (قبلاً در دو فایل جداگانه تکرار شده بود).
const DEV_SECRET = "dev-secret-change-me";

const JWT_SECRET = process.env.JWT_SECRET || DEV_SECRET;

const TOKEN_TTL = process.env.JWT_EXPIRES_IN || "7d";

const isUsingDefaultSecret = () => JWT_SECRET === DEV_SECRET;

module.exports = { JWT_SECRET, TOKEN_TTL, isUsingDefaultSecret };
