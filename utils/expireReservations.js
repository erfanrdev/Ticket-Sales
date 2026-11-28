const cron = require("node-cron");
const mongoose = require("mongoose");

const Reservation = require("../models/reservation");
const Trip = require("../models/trip");

const expireReservations = async () => {
  const now = new Date();

  const reservations = await Reservation.find({
    status: "PENDING",
    expiresAt: { $lte: now },
  }).select("_id");

  for (const item of reservations) {
    const session = await mongoose.startSession();

    try {
      await session.withTransaction(async () => {
        const reservation = await Reservation.findOne({
          _id: item._id,
          status: "PENDING",
          expiresAt: { $lte: new Date() },
        }).session(session);

        if (!reservation) return;

        const seatNumbers = reservation.seats.map((seat) => seat.seatNumber);

        const trip = await Trip.findById(reservation.trip).session(session);

        if (!trip) {
          throw new Error("TRIP_NOT_FOUND");
        }

        const allSeatsLocked = seatNumbers.every((seatNumber) =>
          trip.seats.some(
            (seat) =>
              seat.seatNumber === seatNumber &&
              seat.status === "locked" &&
              seat.reservationId?.toString() === reservation._id.toString(),
          ),
        );

        if (!allSeatsLocked) {
          throw new Error("RESERVATION_SEATS_MISMATCH");
        }

        const updatedTrip = await Trip.updateOne(
          {
            _id: reservation.trip,
          },
          {
            $set: {
              "seats.$[seat].status": "available",
              "seats.$[seat].reservationId": null,
            },
          },
          {
            session,
            arrayFilters: [
              {
                "seat.reservationId": reservation._id,
                "seat.status": "locked",
              },
            ],
          },
        );

        console.log("Trip update result:", updatedTrip);

        reservation.status = "EXPIRED";
        reservation.expiresAt = null;

        await reservation.save({ session });
      });
      console.log(`✅ Reservation ${item._id} expired successfully`);
    } catch (err) {
      console.error(`Failed to expire reservation ${item._id}:`, err);
    } finally {
      await session.endSession();
    }
  }
};

cron.schedule("* * * * *", expireReservations);

module.exports = expireReservations;
