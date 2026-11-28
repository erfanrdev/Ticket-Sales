const cron = require("node-cron");
const mongoose = require("mongoose");

const Reservation = require("../models/reservation");
const Trip = require("../models/trip");

// اگر یک اجرا بیش از یک دقیقه طول بکشد، اجرای بعدی هم‌پوشانی نکند
let isRunning = false;

const expireReservations = async () => {
  if (isRunning) return;
  isRunning = true;

  try {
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

          await Trip.updateOne(
            { _id: reservation.trip },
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

          reservation.status = "EXPIRED";
          reservation.expiresAt = null;

          await reservation.save({ session });
        });

        console.log(`✅ Reservation ${item._id} expired successfully`);
      } catch (err) {
        console.error(`Failed to expire reservation ${item._id}:`, err.message);
      } finally {
        await session.endSession();
      }
    }
  } catch (error) {
    console.error("خطا در اجرای زمان‌بندی انقضای رزروها:", error.message);
  } finally {
    isRunning = false;
  }
};

// زمان‌بندی از اینجا جدا شده تا در تست‌ها تایمر فعال نماند
const startExpirationScheduler = () => cron.schedule("* * * * *", expireReservations);

module.exports = expireReservations;
module.exports.expireReservations = expireReservations;
module.exports.startExpirationScheduler = startExpirationScheduler;
