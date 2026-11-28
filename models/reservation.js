const mongoose = require("mongoose");

const reservationSchema = new mongoose.Schema(
  {
    trip: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Trip",
      required: true,
    },
    buyerMobile: {
      type: String,
      required: true,
    },
    seats: [
      {
        seatNumber: {
          type: Number,
          required: true,
        },
        passenger: {
          fullName: String,
          nationalCode: String,
          gender: String,
          birthDate: String,
          mobile: String,
        },
      },
    ],
    totalAmount: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: ["PENDING", "CONFIRMED", "EXPIRED", "CANCELLED"],
      default: "PENDING",
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    authority: {
      type: String,
      trim: true,
      index: true,
      default: null,
    },
    refId: {
      type: String,
    },
    cardPan: {
      type: String,
    },
    paidAt: { type: Date },
  },
  { timestamps: true },
);
module.exports = mongoose.model("Reservation", reservationSchema);
