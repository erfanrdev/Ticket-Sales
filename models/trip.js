const mongoose = require("mongoose");

const seatSchema = new mongoose.Schema({
  seatNumber: { type: Number, required: true },
  reservationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Reservation",
    default: null,
  },

  status: {
    type: String,
    enum: ["available", "locked", "booked"],
    default: "available",
  },
});

const tripSchema = new mongoose.Schema(
  {
    busNumber: { type: String, required: true },
    busType: { type: String, default: "VIP" },
    origin: { type: String, required: true },
    destination: { type: String, required: true },
    departureTime: { type: Date, required: true },
    price: { type: Number, required: true, min: 1 },
    totalSeats: { type: Number, default: 25 },
    seats: [seatSchema],
  },
  { timestamps: true },
);

module.exports = mongoose.model("Trip", tripSchema);
