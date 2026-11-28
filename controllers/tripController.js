const { shamsiToMiladi, miladiToShamsi } = require("../utils/dateHelper");
const { validationResult } = require("express-validator");
const mongoose = require("mongoose");
const Reservation = require("../models/reservation");
const Trip = require("../models/trip");
const Ticket = require("../models/ticket");
ZarinpalCheckout = require("zarinpal-checkout");
var zarinpal = ZarinpalCheckout.create(
  "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  true,
);

exports.getTrips = async (req, res) => {
  try {
    const { origin, destination, date } = req.query;

    const filter = {};

    if (origin) {
      filter.origin = { $regex: origin, $options: "i" };
    }

    if (destination) {
      filter.destination = { $regex: destination, $options: "i" };
    }

    if (date) {
      const miladiDate = shamsiToMiladi(date);
      if (miladiDate) {
        const startDate = new Date(miladiDate);

        const endDate = new Date(`${miladiDate}T00:00:00`);
        endDate.setHours(27, 29, 59, 999);

        filter.departureTime = {
          $gte: startDate,
          $lte: endDate,
        };
      }
    }

    const trips = await Trip.find(filter)
      .sort({ departureTime: 1 })
      .select(
        "_id busNumber busType origin destination departureTime price totalSeats seats.seatNumber seats.status",
      );

    const formattedTrips = trips.map((trip) => {
      return {
        ...trip.toObject(),
        departureTimeShamsi: miladiToShamsi(trip.departureTime),
      };
    });

    res.status(200).json({
      success: true,
      count: formattedTrips.length,
      data: formattedTrips,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "خطا در دریافت لیست سفرها",
      error: error.message,
    });
  }
};

exports.postTripAndGetPayment = async (req, res) => {
  const errors = validationResult(req);
  const { buyerMobile, seats } = req.body;
  const { tripId } = req.query;

  let session;
  let reservation;

  try {
    if (!Array.isArray(seats) || seats.length < 1 || seats.length > 4) {
      return res.status(422).json({
        success: false,
        message: "حداقل اطلاعات یک و حداکثر 4 مسافر را وارد کنید",
      });
    }

    if (!errors.isEmpty()) {
      return res.status(422).json({
        success: false,
        errors: errors.array().map((error) => ({
          field: error.path,
          message: error.msg,
        })),
      });
    }

    const seatNumbers = seats.map((seat) => seat.seatNumber);

    if (new Set(seatNumbers).size !== seatNumbers.length) {
      return res.status(422).json({
        success: false,
        message: "شماره صندلی تکراری ارسال شده است.",
      });
    }

    session = await mongoose.startSession();

    await session.withTransaction(async () => {
      const trip = await Trip.findById(tripId).session(session);

      if (!trip) {
        throw new Error("TRIP_NOT_FOUND");
      }

      const totalAmount = trip.price * seats.length;
      console.log(totalAmount);

      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

      let reservation = await Reservation.create(
        [
          {
            trip: tripId,
            buyerMobile,
            seats,
            totalAmount,
            expiresAt,
          },
        ],
        { session },
      );

      for (const requestedSeat of seats) {
        const updatedTrip = await Trip.findOneAndUpdate(
          {
            _id: tripId,
            seats: {
              $elemMatch: {
                seatNumber: requestedSeat.seatNumber,
                status: "available",
              },
            },
          },
          {
            $set: {
              "seats.$.status": "locked",
              "seats.$.reservationId": reservation[0]._id,
            },
          },
          {
            returnDocument: "after",
            session,
          },
        );

        if (!updatedTrip) {
          const error = new Error(
            `صندلی شماره ${requestedSeat.seatNumber} قبلاً رزرو شده است.`,
          );

          error.code = "SEAT_UNAVAILABLE";
          throw error;
        }
      }

      const passengerName =
        reservation[0]?.seats?.[0]?.passenger?.fullName || "مسافر";

      const resultPayment = await zarinpal.PaymentRequest({
        Amount: reservation[0].totalAmount,
        CallbackURL:
          process.env.PAYMENT_CALLBACK_URL ||
          "http://localhost:3000/trips/checkPayment",
        Description: "خرید بلیط اتوبوس",
        Name: passengerName,

        Mobile: reservation[0].buyerMobile,
      });
      if (!resultPayment || !resultPayment.url || !resultPayment.authority) {
        return res.status(502).json({
          success: false,
          message: "دریافت لینک پرداخت از درگاه با خطا مواجه شد.",
        });
      }

      const doc = Array.isArray(reservation) ? reservation[0] : reservation;

      doc.authority = resultPayment.authority;
      await doc.save({ session });

      console.log(resultPayment.url);

      // فرانت‌اند (SPA) لینک پرداخت را به‌صورت JSON می‌خواهد تا خودش
      // کاربر را به درگاه هدایت کند؛ درخواست‌های معمولی مثل قبل ریدایرکت می‌شوند.
      if (req.accepts("json") && req.headers.accept?.includes("application/json")) {
        return res.status(200).json({
          success: true,
          message: "رزرو با موفقیت انجام شد. در حال انتقال به درگاه پرداخت...",
          data: {
            reservationId: reservation[0]._id,
            authority: resultPayment.authority,
            paymentUrl: resultPayment.url,
            totalAmount: reservation[0].totalAmount,
          },
        });
      }

      return res.redirect(resultPayment.url);
    });
  } catch (error) {
    if (error.code === "SEAT_UNAVAILABLE") {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "خطا در سمت سرور.",
    });
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};

exports.checkPayment = async (req, res) => {
  const authority = req.query.Authority;
  const status = req.query.Status;

  let session;
  let confirmedReservation = null;
  let confirmedTrip = null;

  try {
    if (!authority) {
      return res.status(400).json({
        success: false,
        message: "کد Authority ارسال نشده است.",
      });
    }

    const reservation = await Reservation.findOne({ authority });

    if (!reservation) {
      return res.status(404).json({
        success: false,
        message: "رزرو مورد نظر پیدا نشد.",
      });
    }

    if (status !== "OK") {
      return res.status(400).json({
        success: false,
        message: "پرداخت توسط کاربر لغو شد یا در درگاه ناموفق بود.",
        data: {
          reservationId: reservation._id,
          status: reservation.status,
        },
      });
    }

    const now = new Date();

    if (
      reservation.status === "PENDING" &&
      (!reservation.expiresAt || reservation.expiresAt <= now)
    ) {
      await Reservation.updateOne(
        { _id: reservation._id, status: "PENDING" },
        { $set: { status: "EXPIRED" } },
      );

      return res.status(410).json({
        success: false,
        message: "مهلت پرداخت رزرو تمام شده است.",
      });
    }

    if (reservation.status !== "PENDING") {
      return res.status(409).json({
        success: false,
        message: `این رزرو در وضعیت "${reservation.status}" است.`,
      });
    }

    const resultCheckPayment = await zarinpal.PaymentVerification({
      Amount: reservation.totalAmount,
      Authority: authority,
    });

    console.log(resultCheckPayment);

    if (!resultCheckPayment) {
      return res.status(400).json({
        success: false,
        message: "پرداخت معتبر نیست.",
      });
    }

    session = await mongoose.startSession();

    await session.withTransaction(async () => {
      const currentReservation = await Reservation.findById(
        reservation._id,
      ).session(session);

      if (!currentReservation) {
        throw new Error("RESERVATION_NOT_FOUND");
      }

      if (currentReservation.status !== "PENDING") {
        throw new Error("RESERVATION_ALREADY_PROCESSED");
      }

      if (
        !currentReservation.expiresAt ||
        currentReservation.expiresAt <= new Date()
      ) {
        throw new Error("RESERVATION_EXPIRED");
      }

      currentReservation.status = "CONFIRMED";
      currentReservation.expiresAt = null;

      await currentReservation.save({ session });

      const tickets = currentReservation.seats.map((seat) => ({
        tripId: currentReservation.trip,
        reservationId: currentReservation._id,
        buyerMobile: currentReservation.buyerMobile,
        seatNumber: seat.seatNumber,
        price: currentReservation.totalAmount,
        status: "ISSUED",
      }));

      await Ticket.insertMany(tickets, { session });

      const updatedTrip = await Trip.findOneAndUpdate(
        {
          _id: currentReservation.trip,
          seats: {
            $elemMatch: {
              seatNumber: {
                $in: currentReservation.seats.map((seat) => seat.seatNumber),
              },
              status: "locked",
              reservationId: currentReservation._id,
            },
          },
        },
        {
          $set: {
            "seats.$[seat].status": "booked",
          },
        },
        {
          session,
          new: true,
          arrayFilters: [
            {
              "seat.seatNumber": {
                $in: currentReservation.seats.map((seat) => seat.seatNumber),
              },
              "seat.reservationId": currentReservation._id,
            },
          ],
        },
      );

      if (!updatedTrip) {
        throw new Error("TRIP_SEATS_NOT_AVAILABLE");
      }

      // برای نمایش خلاصه سفر در صفحه نتیجه پرداخت
      confirmedReservation = currentReservation;
      confirmedTrip = updatedTrip;
    });

    return res.status(200).json({
      success: true,
      message: "خرید بلیط با موفقیت انجام شد.",
      data: {
        reservationId: reservation._id,
        refId: resultCheckPayment.refId,
        buyerMobile: reservation.buyerMobile,
        totalAmount: reservation.totalAmount,
        seats: reservation.seats.map((seat) => ({
          seatNumber: seat.seatNumber,
          passenger: seat.passenger,
        })),
        // خلاصه سفر تا فرانت بتواند رسید را بدون درخواست اضافه نمایش دهد
        trip: confirmedTrip
          ? {
              origin: confirmedTrip.origin,
              destination: confirmedTrip.destination,
              busNumber: confirmedTrip.busNumber,
              departureTimeShamsi: miladiToShamsi(confirmedTrip.departureTime),
            }
          : null,
      },
    });
  } catch (err) {
    console.error(err);

    const errors = {
      RESERVATION_NOT_FOUND: [404, "رزرو پیدا نشد."],
      RESERVATION_ALREADY_PROCESSED: [409, "این رزرو قبلاً پردازش شده است."],
      RESERVATION_EXPIRED: [410, "مهلت رزرو به پایان رسیده است."],
      TRIP_NOT_FOUND: [404, "سفر مورد نظر پیدا نشد."],
    };

    if (errors[err.message]) {
      const [code, message] = errors[err.message];

      return res.status(code).json({
        success: false,
        message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "خطا در پردازش پرداخت.",
    });
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};

