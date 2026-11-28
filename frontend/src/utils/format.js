// فرمت اعداد و قیمت به فارسی (ارقام فارسی + جداکننده هزارگان)
export const toFaNumber = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return num.toLocaleString("fa-IR");
};

export const formatPrice = (price) => `${toFaNumber(price)} تومان`;

// departureTimeShamsi از بک‌اند به شکل "jYYYY/jMM/jDD HH:mm:ss" می‌آید
export const splitShamsiDateTime = (shamsi) => {
  if (!shamsi) return { date: "—", time: "" };
  const [datePart, timePart = ""] = String(shamsi).split(" ");
  const [y, m, d] = datePart.split("/");
  const faDate =
    y && m && d ? `${toFaNumber(y)} / ${toFaNumber(m)} / ${toFaNumber(d)}` : datePart;
  const time = timePart ? timePart.slice(0, 5) : "";
  return { date: faDate, time: time ? toFaNumber(time) : "" };
};

export const countAvailableSeats = (trip) =>
  (trip?.seats || []).filter((s) => s.status === "available").length;
