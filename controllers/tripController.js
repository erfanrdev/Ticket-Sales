const mongoose = require("mongoose");
const { validationResult } = require("express-validator");

const Reservation = require("../models/reservation");
const Trip = require("../models/trip");
const Ticket = require("../models/ticket");
const { miladiToShamsi, shamsiDayRange } = require("../utils/dateHelper");
const { zarinpal, isAvailable, describeStatus } = require("../utils/zarinpal");

// How long seats stay locked before they are released automatically
const RESERVATION_TTL_MINUTES = 10;

// Error carrying an HTTP status so it propagates correctly out of a transaction
const httpError = (status, code, message) => {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
};

// The client may send any field in the body; only whitelisted ones are stored
const sanitizeSeats = (seats) => {
  if (!Array.isArray(seats)) return [];
  return seats.map((seat) => ({
    seatNumber: Number(seat?.seatNumber),
    passenger: {
      fullName: String(seat?.passenger?.fullName ?? "").trim(),
      nationalCode: String(seat?.passenger?.nationalCode ?? "").trim(),
      gender: seat?.passenger?.gender,
      birthDate: String(seat?.passenger?.birthDate ?? "").trim(),
      mobile: String(seat?.passenger?.mobile ?? "").trim(),
    },
  }));
};

// User input went straight into $regex; special characters must be neutralised
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// URL of the frontend payment-result page. The gateway must return the user
// there; the previous default pointed at the backend itself, so after paying
// the user saw raw JSON instead of a receipt.
const resultPageUrl = () => {
  const base = String(
    process.env.PAYMENT_RESULT_PAGE_URL || "http://localhost:5173",
  ).replace(/\/+$/, "");
  return `${base}/payment-result`;
};

const callbackUrl = () => process.env.PAYMENT_CALLBACK_URL || resultPageUrl();

// A browser (HTML) request hitting this API directly is redirected to the
// frontend result page so the API URL never shows raw JSON to a user.
// The frontend sends Accept: application/json, so it is not affected.
const wantsHtml = (req) => {
  const accept = String(req.headers?.accept || "");
  return accept.includes("text/html") && !accept.includes("application/json");
};

// Build the receipt payload from a reservation and its trip.
// Shared by the fresh-verification and already-confirmed paths so the two
// responses cannot drift apart. refId comes from the gateway response on a fresh
// verification (it is not set on the outer reservation instance yet) and from
// the stored value on a repeat.
const buildReceiptData = (reservation, trip, refId) => ({
  reservationId: reservation._id,
  refId:
    refId !== undefined && refId !== null
      ? refId
      : reservation.refId ?? "",
  buyerMobile: reservation.buyerMobile,
  totalAmount: reservation.totalAmount,
  seats: (reservation.seats || []).map((seat) => ({
    seatNumber: seat.seatNumber,
    passenger: seat.passenger,
  })),
  trip: trip
    ? {
        origin: trip.origin,
        destination: trip.destination,
        busNumber: trip.busNumber,
        busType: trip.busType,
        departureTimeShamsi: miladiToShamsi(trip.departureTime),
      }
    : null,
});

exports.getTrips = async (req, res) => {
  try {
    const { origin, destination, date } = req.query;

    const filter = {};

    if (origin) {
      filter.origin = { $regex: escapeRegex(origin), $options: "i" };
    }

    if (destination) {
      filter.destination = { $regex: escapeRegex(destination), $options: "i" };
    }

    const now = new Date();

    if (date) {
      const range = shamsiDayRange(date);

      if (!range) {
        return res.status(422).json({
          success: false,
          message: "تاریخ شمسی معتبر نیست. نمونه درست: 1404/09/08",
        });
      }

      filter.departureTime = { $gte: range.start, $lte: range.end };
    } else {
      // Without a date filter, trips that already departed are not shown
      filter.departureTime = { $gte: now };
    }

    const trips = await Trip.find(filter)
      .sort({ departureTime: 1 })
      .select(
        "_id busNumber busType origin destination departureTime price totalSeats seats.seatNumber seats.status",
      );

    const formattedTrips = trips.map((trip) => ({
      ...trip.toObject(),
      departureTimeShamsi: miladiToShamsi(trip.departureTime),
    }));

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
  const { tripId } = req.query;
  const buyerMobile = req.body?.buyerMobile;
  const seats = sanitizeSeats(req.body?.seats);

  if (!errors.isEmpty()) {
    return res.status(422).json({
      success: false,
      errors: errors.array().map((error) => ({
        field: error.path,
        message: error.msg,
      })),
    });
  }

  if (seats.length < 1 || seats.length > 4) {
    return res.status(422).json({
      success: false,
      message: "حداقل اطلاعات یک و حداکثر 4 مسافر را وارد کنید",
    });
  }

  const seatNumbers = seats.map((seat) => seat.seatNumber);

  if (new Set(seatNumbers).size !== seatNumbers.length) {
    return res.status(422).json({
      success: false,
      message: "شماره صندلی تکراری ارسال شده است.",
    });
  }

  if (!isAvailable()) {
    return res.status(503).json({
      success: false,
      message: "درگاه پرداخت در دسترس نیست.",
      detail: describeStatus(),
    });
  }

  let session;
  let reservation = null;

  // Step 1: lock the seats in an atomic transaction.
  // Important: the HTTP response must be sent outside withTransaction, because
  // the driver may re-run the function and the response would be sent twice.
  try {
    session = await mongoose.startSession();

    await session.withTransaction(async () => {
      const trip = await Trip.findById(tripId).session(session);

      if (!trip) {
        throw httpError(404, "TRIP_NOT_FOUND", "سفر مورد نظر پیدا نشد.");
      }

      if (trip.departureTime <= new Date()) {
        throw httpError(
          409,
          "TRIP_DEPARTED",
          "زمان حرکت این سفر گذشته است و امکان خرید بلیط وجود ندارد.",
        );
      }

      const totalAmount = trip.price * seats.length;
      const expiresAt = new Date(
        Date.now() + RESERVATION_TTL_MINUTES * 60 * 1000,
      );

      const [created] = await Reservation.create(
        [
          {
            trip: tripId,
            buyerMobile: String(buyerMobile).trim(),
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
              "seats.$.reservationId": created._id,
            },
          },
          { returnDocument: "after", session },
        );

        if (!updatedTrip) {
          throw httpError(
            409,
            "SEAT_UNAVAILABLE",
            `صندلی شماره ${requestedSeat.seatNumber} قبلاً رزرو شده است.`,
          );
        }
      }

      reservation = created;
    });
  } catch (error) {
    const status = error.status || 500;
    return res.status(status).json({
      success: false,
      message: status === 500 ? "خطا در ثبت رزرو." : error.message,
      ...(error.code ? { code: error.code } : {}),
    });
  } finally {
    if (session) await session.endSession();
  }

  // Step 2: request the payment URL, outside the transaction.
  // If the gateway fails, the reservation is cancelled and seats are released.
  try {
    const passengerName = reservation.seats?.[0]?.passenger?.fullName || "مسافر";

    // The library only sends Amount/CallbackURL/Description/Email/Mobile, so the
    // passenger name goes into Description to appear on the gateway receipt.
    const resultPayment = await zarinpal.PaymentRequest({
      Amount: reservation.totalAmount,
      CallbackURL: callbackUrl(),
      Description: `خرید بلیط اتوبوس - ${passengerName}`,
      Mobile: reservation.buyerMobile,
    });

    if (
      !resultPayment ||
      resultPayment.status !== 100 ||
      !resultPayment.authority
    ) {
      throw httpError(
        502,
        "PAYMENT_REQUEST_FAILED",
        "دریافت لینک پرداخت از درگاه با خطا مواجه شد.",
      );
    }

    reservation.authority = resultPayment.authority;
    await reservation.save();

    // The SPA wants the payment URL as JSON so it can redirect the user itself;
    // ordinary requests are redirected as before.
    const wantsJson =
      req.headers.accept?.includes("application/json") ||
      req.get("X-Requested-With") === "XMLHttpRequest";

    if (wantsJson) {
      return res.status(200).json({
        success: true,
        message: "رزرو با موفقیت انجام شد. در حال انتقال به درگاه پرداخت...",
        data: {
          reservationId: reservation._id,
          authority: resultPayment.authority,
          paymentUrl: resultPayment.url,
          totalAmount: reservation.totalAmount,
        },
      });
    }

    return res.redirect(resultPayment.url);
  } catch (paymentError) {
    // Release the seats and cancel the reservation so capacity is not blocked
    try {
      await Trip.updateOne(
        { _id: tripId },
        {
          $set: {
            "seats.$[seat].status": "available",
            "seats.$[seat].reservationId": null,
          },
        },
        {
          arrayFilters: [
            { "seat.reservationId": reservation._id, "seat.status": "locked" },
          ],
        },
      );

      await Reservation.updateOne(
        { _id: reservation._id, status: "PENDING" },
        { $set: { status: "CANCELLED", expiresAt: null } },
      );
    } catch (rollbackError) {
      console.error("خطا در آزادسازی صندلی‌ها:", rollbackError.message);
    }

    const status = paymentError.status || 502;
    console.error("خطای درگاه پرداخت:", paymentError.message);

    return res.status(status).json({
      success: false,
      message:
        status === 502
          ? paymentError.message
          : "خطا در برقراری ارتباط با درگاه پرداخت.",
    });
  }
};

exports.checkPayment = async (req, res) => {
  const authority = req.query.Authority;
  const status = req.query.Status;

  // If the user reached this URL with a browser (for example because the callback
  // was configured to point at the backend), redirect to the frontend payment
  // result page so they see a receipt instead of raw JSON. Query params are kept.
  if (wantsHtml(req)) {
    const qs = new URLSearchParams();
    if (authority) qs.set("Authority", String(authority));
    if (status) qs.set("Status", String(status));
    const query = qs.toString();
    return res.redirect(302, `${resultPageUrl()}${query ? `?${query}` : ""}`);
  }

  let session;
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
        { $set: { status: "EXPIRED", expiresAt: null } },
      );

      return res.status(410).json({
        success: false,
        message: "مهلت پرداخت رزرو تمام شده است.",
      });
    }

    if (reservation.status !== "PENDING") {
      // This reservation was already confirmed and its tickets issued. That is not an
      // error: the user may have refreshed, come back via the browser back button, or
      // the frontend may have called this endpoint twice (React StrictMode runs effects
      // twice in development). Returning the same receipt makes the endpoint
      // idempotent and a repeated request issues no extra ticket.
      if (reservation.status === "CONFIRMED") {
        const trip = await Trip.findById(reservation.trip);

        return res.status(200).json({
          success: true,
          message: "بلیط شما پیش‌تر صادر شده است.",
          data: {
            ...buildReceiptData(reservation, trip),
            status: reservation.status,
            alreadyConfirmed: true,
          },
        });
      }

      return res.status(409).json({
        success: false,
        message: `این رزرو در وضعیت "${reservation.status}" است.`,
        // The status is also returned in data so the frontend can tell a cancelled or
        // expired reservation apart from a successful one
        data: {
          reservationId: reservation._id,
          status: reservation.status,
        },
      });
    }

    if (!isAvailable()) {
      return res.status(503).json({
        success: false,
        message: "درگاه پرداخت در دسترس نیست.",
        detail: describeStatus(),
      });
    }

    const resultCheckPayment = await zarinpal.PaymentVerification({
      Amount: reservation.totalAmount,
      Authority: authority,
    });

    // The library always returns an object; only status 100 means the payment
    // succeeded. Without this check a failed payment still issued tickets.
    if (!resultCheckPayment || resultCheckPayment.status !== 100) {
      await releaseReservation(reservation, "CANCELLED");

      return res.status(402).json({
        success: false,
        message:
          resultCheckPayment?.message ||
          "پرداخت توسط درگاه تأیید نشد و بلیطی صادر نگردید.",
        data: {
          reservationId: reservation._id,
          status: "CANCELLED",
        },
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
      currentReservation.refId = String(resultCheckPayment.refId ?? "");
      if (resultCheckPayment.cardPan) {
        currentReservation.cardPan = String(resultCheckPayment.cardPan);
      }
      currentReservation.paidAt = new Date();

      await currentReservation.save({ session });

      // Each ticket's price is one seat's share, not the whole reservation total
      const pricePerSeat = Math.round(
        currentReservation.totalAmount / currentReservation.seats.length,
      );

      const tickets = currentReservation.seats.map((seat) => ({
        tripId: currentReservation.trip,
        reservationId: currentReservation._id,
        buyerMobile: currentReservation.buyerMobile,
        seatNumber: seat.seatNumber,
        price: pricePerSeat,
        status: "ISSUED",
      }));

      await Ticket.insertMany(tickets, { session });

      const seatNumbers = currentReservation.seats.map(
        (seat) => seat.seatNumber,
      );

      const updatedTrip = await Trip.findOneAndUpdate(
        {
          _id: currentReservation.trip,
          seats: {
            $elemMatch: {
              seatNumber: { $in: seatNumbers },
              status: "locked",
              reservationId: currentReservation._id,
            },
          },
        },
        { $set: { "seats.$[seat].status": "booked" } },
        {
          session,
          returnDocument: "after",
          arrayFilters: [
            {
              "seat.seatNumber": { $in: seatNumbers },
              "seat.reservationId": currentReservation._id,
            },
          ],
        },
      );

      if (!updatedTrip) {
        throw new Error("TRIP_SEATS_NOT_AVAILABLE");
      }

      confirmedTrip = updatedTrip;
    });

    return res.status(200).json({
      success: true,
      message: "خرید بلیط با موفقیت انجام شد.",
      // Trip summary so the frontend can render the receipt without another request;
      // same builder as the already-confirmed path
      data: buildReceiptData(reservation, confirmedTrip, resultCheckPayment.refId),
    });
  } catch (err) {
    console.error(err);

    const errors = {
      RESERVATION_NOT_FOUND: [404, "رزرو پیدا نشد."],
      RESERVATION_ALREADY_PROCESSED: [409, "این رزرو قبلاً پردازش شده است."],
      RESERVATION_EXPIRED: [410, "مهلت رزرو به پایان رسیده است."],
      TRIP_NOT_FOUND: [404, "سفر مورد نظر پیدا نشد."],
      TRIP_SEATS_NOT_AVAILABLE: [
        409,
        "صندلی‌های این رزرو دیگر در دسترس نیستند.",
      ],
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

// Cancel the reservation and release its locked seats
async function releaseReservation(reservation, newStatus = "CANCELLED") {
  try {
    await Trip.updateOne(
      { _id: reservation.trip },
      {
        $set: {
          "seats.$[seat].status": "available",
          "seats.$[seat].reservationId": null,
        },
      },
      {
        arrayFilters: [
          { "seat.reservationId": reservation._id, "seat.status": "locked" },
        ],
      },
    );

    await Reservation.updateOne(
      { _id: reservation._id, status: "PENDING" },
      { $set: { status: newStatus, expiresAt: null } },
    );
  } catch (error) {
    console.error("خطا در آزادسازی رزرو:", error.message);
  }
}
