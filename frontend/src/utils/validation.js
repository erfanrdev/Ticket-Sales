// Client-side validation - exactly mirroring the backend rules (utils/validatorFieldes.js)

export const isValidMobile = (mobile) => /^09\d{9}$/.test(String(mobile || "").trim());

// National code checksum (the same algorithm as the backend)
export const isValidNationalCode = (code) => {
  const value = String(code || "").trim();
  if (!/^\d{10}$/.test(value)) return false;
  if (/^(\d)\1{9}$/.test(value)) return false;

  const digits = value.split("").map(Number);
  const sum = digits.slice(0, 9).reduce((total, digit, index) => {
    return total + digit * (10 - index);
  }, 0);
  const remainder = sum % 11;
  const checkDigit = digits[9];

  return remainder < 2 ? checkDigit === remainder : checkDigit === 11 - remainder;
};

// Validate one passenger; returns an errors object { field: message }
export const validatePassenger = (passenger) => {
  const errors = {};
  if (!passenger.fullName?.trim()) errors.fullName = "نام و نام خانوادگی الزامی است.";
  if (!passenger.nationalCode?.trim()) errors.nationalCode = "کد ملی الزامی است.";
  else if (!isValidNationalCode(passenger.nationalCode))
    errors.nationalCode = "کد ملی معتبر نیست.";
  if (!["male", "female"].includes(passenger.gender))
    errors.gender = "جنسیت را انتخاب کنید.";
  if (!passenger.birthDate?.trim()) errors.birthDate = "تاریخ تولد الزامی است.";
  if (!passenger.mobile?.trim()) errors.mobile = "شماره موبایل الزامی است.";
  else if (!isValidMobile(passenger.mobile)) errors.mobile = "شماره موبایل معتبر نیست.";
  return errors;
};

export const validateBuyerMobile = (buyerMobile) => {
  if (!buyerMobile?.trim()) return "شماره موبایل خریدار الزامی است.";
  if (!isValidMobile(buyerMobile)) return "شماره موبایل خریدار معتبر نیست.";
  return "";
};

// Jalali date for search: jYYYY/jMM/jDD such as 1404/09/07
export const isValidShamsiDate = (date) => /^\d{4}\/\d{1,2}\/\d{1,2}$/.test(String(date || "").trim());
