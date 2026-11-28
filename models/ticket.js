const mongoose = require("mongoose");

const ticketSchema = new mongoose.Schema(
  {
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Trip",
      required: true,
    },

    reservationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Reservation",
      required: true,
    },

    buyerMobile: { type: String, required: true },
    seatNumber: {
      type: Number,
      required: true,
    },
    price: { type: Number, required: true },
    status: { type: String, enum: ["ISSUED", "CANCELLED"], default: "ISSUED" },
  },
  { timestamps: true },
);

ticketSchema.index({ tripId: 1, seatNumber: 1 }, { unique: true });

module.exports = mongoose.model("Ticket", ticketSchema);
