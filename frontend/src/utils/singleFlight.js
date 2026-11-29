// Run an async function at most once per key while a call is in flight.
//
// Payment verification is a one-shot operation: it confirms the reservation and
// issues tickets. React 18 StrictMode deliberately runs effects twice, so without
// this guard two requests would be sent; the second would find the reservation
// already confirmed and the page would show an error instead of the receipt.
//
// Two concurrent calls with the same key get the very same Promise; once it
// settles the key is released so a real user retry works.
export function createSingleFlight() {
  const inflight = new Map();

  const run = (key, fn) => {
    if (inflight.has(key)) return inflight.get(key);

    const promise = Promise.resolve()
      .then(fn)
      .finally(() => {
        inflight.delete(key);
      });

    inflight.set(key, promise);
    return promise;
  };

  run.size = () => inflight.size;

  return run;
}
