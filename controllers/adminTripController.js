const mongoose = require("mongoose");
const Trip = require("../models/trip");
const Ticket = require("../models/ticket");
const Reservation = require("../models/reservation");
const { validationResult } = require("express-validator");
const { miladiToShamsi, shamsiDateTimeToUtc } = require("../utils/dateHelper");

// زمان حرکت از departureShamsi (ساعت دیواری ایران) یا departureTime (ISO) خوانده می‌شود.
// خروجی: { date, error }
const resolveDepartureTime = ({ departureShamsi, departureTime }) => {
  if (departureShamsi) {
    const fromShamsi = shamsiDateTimeToUtc(departureShamsi);
    if (!fromShamsi) {
      return {
        error: "تاریخ و ساعت شمسی معتبر نیست. نمونه درست: 1404/09/08 21:30",
      };
    }
    return { date: fromShamsi };
  }

  if (departureTime) {
    const fromIso = new Date(departureTime);
    if (Number.isNaN(fromIso.getTime())) {
      return { error: "فرمت تاریخ و ساعت معتبر نیست." };
    }
    return { date: fromIso };
  }

  return { error: "تاریخ و ساعت حرکت الزامی است." };
};

// لیست همه سفرها برای داشبورد مدیریت
exports.getTrips = async (req, res) => {
  try {
    const trips = await Trip.find().sort({ departureTime: 1 });

    const data = trips.map((trip) => {
      const obj = trip.toObject();
      return {
        ...obj,
        departureTimeShamsi: miladiToShamsi(trip.departureTime),
        availableSeats: trip.seats.filter((s) => s.status === "available").length,
        bookedSeats: trip.seats.filter((s) => s.status === "booked").length,
        lockedSeats: trip.seats.filter((s) => s.status === "locked").length,
      };
    });

    res.status(200).json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "خطا در دریافت لیست سفرها",
      error: error.message,
    });
  }
};

exports.postAddTrip = async (req, res) => {
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    return res.status(422).json({
      success: false,
      errors: errors.array().map((error) => ({
        field: error.path,
        message: error.msg,
      })),
    });
  }

  const { totalSeats, origin, destination, price, busNumber, busType } =
    req.body;

  const resolved = resolveDepartureTime(req.body);

  if (resolved.error) {
    return res.status(422).json({
      success: false,
      errors: [{ field: "departureTime", message: resolved.error }],
    });
  }

  if (resolved.date <= new Date()) {
    return res.status(422).json({
      success: false,
      errors: [
        {
          field: "departureTime",
          message: "زمان حرکت نمی‌تواند در گذشته باشد.",
        },
      ],
    });
  }

  try {
    const seatCount = Number(totalSeats);

    const seats = Array.from({ length: seatCount }, (_, index) => ({
      seatNumber: index + 1,
      status: "available",
    }));

    const trip = await Trip.create({
      totalSeats: seatCount,
      origin: String(origin).trim(),
      destination: String(destination).trim(),
      busNumber: String(busNumber).trim(),
      price: Number(price),
      departureTime: resolved.date,
      seats,
      ...(busType ? { busType: String(busType).trim() } : {}),
    });

    res.status(201).json({
      success: true,
      message: "سفر با موفقیت ساخته شد.",
      data: {
        ...trip.toObject(),
        departureTimeShamsi: miladiToShamsi(trip.departureTime),
        availableSeats: seats.length,
        bookedSeats: 0,
        lockedSeats: 0,
      },
    });
  } catch (error) {
    // خطای اعتبارسنجی mongoose باید 422 باشد نه 500 خام
    if (error.name === "ValidationError") {
      const fields = Object.values(error.errors || {}).map((e) => ({
        field: e.path,
        message: e.message,
      }));

      return res.status(422).json({
        success: false,
        errors: fields.length ? fields : [{ message: error.message }],
      });
    }

    res.status(500).json({
      success: false,
      message: "خطا در ساخت سفر",
      error: error.message,
    });
  }
};

// حذف سفر به همراه بلیط‌ها و رزروهای مرتبط.
// اگر سفر بلیط فروخته‌شده داشته باشد، حذف به‌صورت پیش‌فرض رد می‌شود چون
// رکورد بلیط مسافران از بین می‌رود؛ برای حذف قطعی باید force=true فرستاده شود.
exports.deleteTrip = async (req, res) => {
  try {
    const { id } = req.params;
    const force = String(req.query.force || "").toLowerCase() === "true";

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "شناسه سفر معتبر نیست.",
      });
    }

    const trip = await Trip.findById(id);

    if (!trip) {
      return res.status(404).json({
        success: false,
        message: "سفر پیدا نشد.",
      });
    }

    const issuedTickets = await Ticket.countDocuments({
      tripId: id,
      status: "ISSUED",
    });

    if (issuedTickets > 0 && !force) {
      return res.status(409).json({
        success: false,
        message: `این سفر ${issuedTickets} بلیط صادرشده دارد و حذف آن، بلیط مسافران را از بین می‌برد.`,
        data: { issuedTickets, requiresForce: true },
      });
    }

    await Trip.deleteOne({ _id: id });
    await Ticket.deleteMany({ tripId: id });
    await Reservation.deleteMany({ trip: id });

    res.status(200).json({
      success: true,
      message:
        issuedTickets > 0
          ? `سفر به‌همراه ${issuedTickets} بلیط مرتبط حذف شد.`
          : "سفر حذف شد.",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "خطا در حذف سفر",
      error: error.message,
    });
  }
};
