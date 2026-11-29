const { body, query } = require("express-validator");
const { shamsiDateTimeToUtc } = require("./dateHelper");

const isValidNationalCode = (code) => {
  if (!/^\d{10}$/.test(code)) return false;

  if (/^(\d)\1{9}$/.test(code)) return false;

  const digits = code.split("").map(Number);

  const sum = digits.slice(0, 9).reduce((total, digit, index) => {
    return total + digit * (10 - index);
  }, 0);

  const remainder = sum % 11;
  const checkDigit = digits[9];

  return remainder < 2
    ? checkDigit === remainder
    : checkDigit === 11 - remainder;
};

exports.validatePassengers = [
  body("seats.*.seatNumber")
    .notEmpty()
    .withMessage("شماره صندلی الزامی است.")
    .bail()
    .isInt({ min: 1 })
    .withMessage("شماره صندلی معتبر نیست."),

  body("seats.*.passenger.fullName")
    .trim()
    .notEmpty()
    .withMessage("نام و نام خانوادگی الزامی است."),

  body("seats.*.passenger.nationalCode")
    .trim()
    .notEmpty()
    .withMessage("کد ملی الزامی است.")
    .bail()
    .custom(isValidNationalCode)
    .withMessage("کد ملی معتبر نیست."),

  body("seats.*.passenger.gender")
    .isIn(["male", "female"])
    .withMessage("جنسیت معتبر نیست."),

  body("seats.*.passenger.birthDate")
    .trim()
    .notEmpty()
    .withMessage("تاریخ تولد الزامی است."),

  body("seats.*.passenger.mobile")
    .trim()
    .notEmpty()
    .withMessage("شماره موبایل الزامی است.")
    .bail()
    .matches(/^09\d{9}$/)
    .withMessage("شماره موبایل معتبر نیست."),

  body("buyerMobile")
    .trim()
    .notEmpty()
    .withMessage("شماره موبایل خریدار الزامی است.")
    .bail()
    .matches(/^09\d{9}$/)
    .withMessage("شماره موبایل خریدار معتبر نیست."),

  query("tripId")
    .notEmpty()
    .withMessage("شناسه سفر الزامی است.")
    .bail()
    .isMongoId()
    .withMessage("شناسه سفر معتبر نیست."),
];

exports.validateAddTrip = [
  body("origin").trim().notEmpty().withMessage("وارد کردن مبدا الزامی هست"),

  body("destination")
    .trim()
    .notEmpty()
    .withMessage("وارد کردن مقصد الزامی هست"),

  body("busNumber")
    .trim()
    .notEmpty()
    .withMessage("وارد کردن شماره اتوبوس الزامی هست"),

  // Optional (the model defaults to VIP) but must be valid when provided
  body("busType")
    .optional({ values: "falsy" })
    .trim()
    .isIn(["VIP", "معمولی"])
    .withMessage("نوع اتوبوس باید VIP یا معمولی باشد."),

  body("price")
    .notEmpty()
    .withMessage("قیمت الزامی است.")
    .bail()
    .isFloat({ gt: 0 })
    .withMessage("قیمت باید عددی بزرگ‌تر از صفر باشد."),

  // The departure time can be sent in two shapes:
  //   departureShamsi -> "1404/09/08 21:30" (Iranian wall clock, preferred)
  //   departureTime   -> ISO8601 (compatibility with older clients)
  // "Required" and "not in the past" are checked in the controller because they
  // depend on both fields.
  body("departureShamsi")
    .optional({ values: "falsy" })
    .custom((value) => shamsiDateTimeToUtc(value) !== null)
    .withMessage("تاریخ و ساعت شمسی معتبر نیست. نمونه درست: 1404/09/08 21:30"),

  body("departureTime")
    .optional({ values: "falsy" })
    .isISO8601()
    .withMessage("فرمت تاریخ و ساعت معتبر نیست."),

  body("totalSeats")
    .notEmpty()
    .withMessage("تعداد صندلی الزامی است.")
    .bail()
    .isInt({ min: 1, max: 60 })
    .withMessage("تعداد صندلی باید عددی بین ۱ تا ۶۰ باشد."),
];
