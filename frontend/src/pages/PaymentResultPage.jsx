import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { checkPayment } from "../api/client";
import { formatId, formatPrice, toFaDigits } from "../utils/format";

// پاسخ بک‌اند و پاسخ حالت نمایشی هر دو به یک شکل خلاصه تبدیل می‌شوند
function buildSummary(data = {}) {
  const trip = data.trip || data;
  const origin = trip.origin;
  const destination = trip.destination;
  if (!origin || !destination) return null;

  const seats = (data.seats || [])
    .map((s) => (typeof s === "number" ? s : s?.seatNumber))
    .filter((n) => typeof n === "number");

  return {
    origin,
    destination,
    busNumber: trip.busNumber || "",
    departureTimeShamsi: trip.departureTimeShamsi || "",
    seats,
    totalAmount: data.totalAmount || 0,
    buyerMobile: data.buyerMobile || "",
  };
}

// این صفحه بعد از بازگشت از درگاه پرداخت (زرین‌پال) نمایش داده می‌شود.
// آدرس برگشت در بک‌اند از متغیر PAYMENT_CALLBACK_URL خوانده می‌شود و باید
// به همین صفحه (مثلاً http://localhost:5173/payment-result) اشاره کند.
export default function PaymentResultPage() {
  const [searchParams] = useSearchParams();
  const authority = searchParams.get("Authority");
  const status = searchParams.get("Status");

  const [state, setState] = useState({
    loading: true,
    success: false,
    message: "",
    refId: "",
    summary: null,
  });


  useEffect(() => {
    const verify = async () => {
      if (!authority) {
        setState({
          loading: false,
          success: false,
          message: "کد Authority در آدرس یافت نشد. لطفاً از طریق درگاه پرداخت وارد شوید.",
        });
        return;
      }
      try {
        const body = await checkPayment(authority, status);
        setState({
          loading: false,
          success: true,
          message: body.message || "خرید بلیط با موفقیت انجام شد.",
          refId: body.data?.refId || "",
          summary: buildSummary(body.data),
        });
      } catch (err) {
        setState({
          loading: false,
          success: false,
          message: err.message || "پرداخت انجام نشد.",
        });
      }
    };
    verify();
  }, [authority, status]);

  return (
    <main className="container">
      <section className="payment-result">
        {state.loading ? (
          <>
            <div className="result-icon">⏳</div>
            <h2>در حال بررسی پرداخت...</h2>
            <p>لطفاً چند لحظه صبر کنید.</p>
          </>
        ) : state.success ? (
          <>
            <div className="result-icon result-success">✅</div>
            <h2>پرداخت با موفقیت انجام شد!</h2>
            <p>{state.message}</p>
            {state.refId && (
              <p className="ref-id">کد پیگیری: <strong dir="ltr">{formatId(state.refId)}</strong></p>
            )}

            {state.summary && (
              <div className="ticket-summary">
                <div className="ticket-route">
                  {state.summary.origin} <span className="arrow">←</span> {state.summary.destination}
                </div>
                {state.summary.departureTimeShamsi && (
                  <p className="ticket-line">🕒 حرکت: <strong dir="ltr">{state.summary.departureTimeShamsi}</strong></p>
                )}
                {state.summary.busNumber && (
                  <p className="ticket-line">🚌 اتوبوس: {state.summary.busNumber}</p>
                )}
                {state.summary.seats.length > 0 && (
                  <p className="ticket-line">
                    💺 صندلی‌ها:{" "}
                    <strong>
                      {[...state.summary.seats]
                        .sort((a, b) => a - b)
                        .map((n) => toFaDigits(n))
                        .join("، ")}
                    </strong>
                  </p>
                )}
                {state.summary.totalAmount > 0 && (
                  <p className="ticket-line">💳 مبلغ پرداختی: <strong>{formatPrice(state.summary.totalAmount)}</strong></p>
                )}
                {state.summary.buyerMobile && (
                  <p className="ticket-line">📱 خریدار: <strong dir="ltr">{formatId(state.summary.buyerMobile)}</strong></p>
                )}
              </div>
            )}

            <p className="hint">بلیط شما صادر شد و اطلاعات آن برای خریدار پیامک می‌شود.</p>
          </>
        ) : (
          <>
            <div className="result-icon result-failed">❌</div>
            <h2>پرداخت انجام نشد</h2>
            <p>{state.message}</p>
            <p className="hint">اگر مبلغی از حساب شما کسر شده، حداکثر تا ۷۲ ساعت آینده به‌صورت خودکار برگردانده می‌شود.</p>
          </>
        )}
        <Link to="/" className="btn btn-primary">خرید بلیط جدید</Link>
      </section>
    </main>
  );
}
