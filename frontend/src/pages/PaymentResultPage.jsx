import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { checkPayment } from "../api/client";
import {
  formatGender,
  formatId,
  formatPrice,
  splitShamsiDateTime,
  toFaDigits,
} from "../utils/format";
import {
  isCancelledAtGateway,
  resolvePaymentView,
} from "../utils/paymentResult";

// Each state's tone maps to its CSS class
const TONE_CLASS = {
  success: "result-success",
  danger: "result-failed",
  warning: "result-warning",
  info: "result-info",
};

const REFUND_HINT =
  "اگر مبلغی از حساب شما کسر شده است، حداکثر تا ۷۲ ساعت آینده به‌صورت خودکار به حساب بازمی‌گردد.";

// Ticket receipt: route, departure time, seats with each passenger's details,
// amount and tracking code
function Receipt({ receipt }) {
  // Uses the same shared, tested function as the rest of the app so the date logic
  // cannot diverge in two places (the real API separator is a slash: 1404/09/08)
  const { date, time } = splitShamsiDateTime(receipt.departureTimeShamsi);
  const hasDeparture = Boolean(receipt.departureTimeShamsi);

  return (
    <div className="ticket-summary">
      <div className="ticket-route">
        {receipt.origin} <span className="arrow">←</span> {receipt.destination}
      </div>

      {hasDeparture && (
        <p className="ticket-line">
          🕒 حرکت:{" "}
          <strong dir="ltr">
            {date}
            {time ? ` — ${time}` : ""}
          </strong>
        </p>
      )}

      {(receipt.busNumber || receipt.busType) && (
        <p className="ticket-line">
          🚌 اتوبوس:{" "}
          <strong>
            {receipt.busNumber}
            {receipt.busType ? ` (${receipt.busType})` : ""}
          </strong>
        </p>
      )}

      {receipt.seats.length > 0 && (
        <div className="ticket-passengers">
          <p className="ticket-line">
            💺 صندلی‌ها و مسافران ({toFaDigits(receipt.seats.length)} نفر):
          </p>
          <ul>
            {receipt.seats.map(({ seatNumber, passenger }) => (
              <li key={seatNumber}>
                <span className="seat-chip">صندلی {toFaDigits(seatNumber)}</span>
                <span className="passenger-name">
                  {passenger?.fullName || "مسافر"}
                </span>
                {passenger?.nationalCode && (
                  <span className="passenger-meta" dir="ltr">
                    {formatId(passenger.nationalCode)}
                  </span>
                )}
                {formatGender(passenger?.gender) && (
                  <span className="passenger-meta">
                    {formatGender(passenger.gender)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {receipt.totalAmount > 0 && (
        <p className="ticket-line">
          💳 مبلغ پرداختی: <strong>{formatPrice(receipt.totalAmount)}</strong>
        </p>
      )}

      {receipt.buyerMobile && (
        <p className="ticket-line">
          📱 خریدار: <strong dir="ltr">{formatId(receipt.buyerMobile)}</strong>
        </p>
      )}

      {receipt.refId && (
        <p className="ref-id">
          کد پیگیری: <strong dir="ltr">{formatId(receipt.refId)}</strong>
        </p>
      )}
    </div>
  );
}

// This page is where the payment gateway (Zarinpal) returns the user.
// The return URL is read from PAYMENT_CALLBACK_URL on the backend and defaults
// to this page; if someone opens the API URL directly in a browser the backend
// redirects them here.
export default function PaymentResultPage() {
  const [searchParams] = useSearchParams();
  const authority = searchParams.get("Authority");
  const status = searchParams.get("Status");

  const [state, setState] = useState({ loading: true, view: null });
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      // With no Authority, or when the user cancelled at the gateway, no request is
      // sent: in both cases no ticket is issued and the outcome is already known.
      if (!authority || isCancelledAtGateway(status)) {
        setState({
          loading: false,
          view: resolvePaymentView({ authority, status }),
        });
        return;
      }

      setState({ loading: true, view: null });

      try {
        const body = await checkPayment(authority, status);
        if (cancelled) return;
        setState({
          loading: false,
          view: resolvePaymentView({
            authority,
            status,
            httpStatus: 200,
            body,
          }),
        });
      } catch (err) {
        if (cancelled) return;
        setState({
          loading: false,
          view: resolvePaymentView({
            authority,
            status,
            httpStatus: err?.status,
            body: err?.body || { message: err?.message },
          }),
        });
      }
    };

    run();

    return () => {
      cancelled = true;
    };
  }, [authority, status, attempt]);

  const view = state.view;

  return (
    <main className="container">
      <section className="payment-result">
        {state.loading || !view ? (
          <>
            <div className="result-icon">⏳</div>
            <h2>در حال بررسی پرداخت...</h2>
            <p>لطفاً چند لحظه صبر کنید.</p>
          </>
        ) : (
          <>
            <div className={`result-icon ${TONE_CLASS[view.tone] || ""}`}>
              {view.icon}
            </div>
            <h2>{view.title}</h2>
            {view.message && <p>{view.message}</p>}

            {view.receipt && <Receipt receipt={view.receipt} />}

            {view.kind === "success" && (
              <p className="hint">
                بلیط شما صادر شد و اطلاعات آن برای خریدار پیامک می‌شود.
              </p>
            )}

            {view.kind === "cancelled" && (
              <p className="hint">
                هیچ مبلغی از حساب شما کسر نشده و صندلی‌ها پس از پایان مهلت رزرو
                آزاد می‌شوند.
              </p>
            )}

            {view.showRefundHint && <p className="hint">{REFUND_HINT}</p>}

            <div className="result-actions">
              {view.canRetry && (
                <button type="button" className="btn btn-primary" onClick={retry}>
                  تلاش دوباره
                </button>
              )}

              {view.receipt && (
                <button
                  type="button"
                  className="btn btn-ghost no-print"
                  onClick={() => window.print()}
                >
                  چاپ رسید
                </button>
              )}

              <Link to="/" className="btn btn-primary">
                خرید بلیط جدید
              </Link>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
