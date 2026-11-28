const mongoose = require("mongoose");
const Trip = require("../models/trip");
const Ticket = require("../models/ticket");
const Reservation = require("../models/reservation");
const { validationResult } = require("express-validator");
const { miladiToShamsi } = require("../utils/dateHelper");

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

  const { totalSeats, origin, destination, departureTime, price, busNumber } =
    req.body;

  try {
    const seats = Array.from({ length: Number(totalSeats) }, (_, index) => ({
      seatNumber: index + 1,
      status: "available",
    }));

    const trip = await Trip.create({
      totalSeats,
      origin,
      destination,
      departureTime,
      price,
      busNumber,
      seats,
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
    res.status(500).json({
      success: false,
      message: "خطا در ساخت سفر",
      error: error.message,
    });
  }
};

// حذف سفر به همراه بلیط‌ها و رزروهای مرتبط
exports.deleteTrip = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "شناسه سفر معتبر نیست.",
      });
    }

    const trip = await Trip.findByIdAndDelete(id);

    if (!trip) {
      return res.status(404).json({
        success: false,
        message: "سفر پیدا نشد.",
      });
    }

    await Ticket.deleteMany({ tripId: id });
    await Reservation.deleteMany({ trip: id });

    res.status(200).json({
      success: true,
      message: "سفر حذف شد.",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "خطا در حذف سفر",
      error: error.message,
    });
  }
};
