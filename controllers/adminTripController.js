const Trip = require("../models/trip");
const { validationResult } = require("express-validator");

exports.postAddTrip = async (req, res) => {
  const { totalSeats, origin, destination, departureTime, price, busNumber } =
    req.body;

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
  const seats = Array.from({ length: totalSeats }, (_, index) => ({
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
    message: "Create trip",
  });
};
