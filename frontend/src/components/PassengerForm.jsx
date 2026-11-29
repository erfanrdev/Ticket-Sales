import { useMemo } from "react";
import JalaliDatePicker from "./JalaliDatePicker";
import { toFaNumber } from "../utils/format";
import { formatJalaliDate, todayInTehran } from "../utils/jalaliCalendar";

const emptyPassenger = {
  fullName: "",
  nationalCode: "",
  gender: "",
  birthDate: "",
  mobile: "",
};

export { emptyPassenger };

// A birth date cannot be in the future, and nobody booking a bus ticket is older
// than about a century, so the picker is bounded to that window.
const MIN_BIRTH_DATE = "1300/01/01";

export default function PassengerForm({ seatNumber, value, onChange, errors = {} }) {
  const set = (field) => (e) => onChange({ ...value, [field]: e.target.value });

  const maxBirthDate = useMemo(() => formatJalaliDate(todayInTehran()), []);

  return (
    <div className="passenger-card">
      <h4>مسافر صندلی {toFaNumber(seatNumber)}</h4>
      <div className="passenger-grid">
        <label className="field">
          <span>نام و نام خانوادگی *</span>
          <input type="text" value={value.fullName} onChange={set("fullName")} placeholder="مثلاً: علی رضایی" />
          {errors.fullName && <small className="field-error">{errors.fullName}</small>}
        </label>
        <label className="field">
          <span>کد ملی *</span>
          <input type="text" dir="ltr" inputMode="numeric" value={value.nationalCode} onChange={set("nationalCode")} placeholder="0012345678" />
          {errors.nationalCode && <small className="field-error">{errors.nationalCode}</small>}
        </label>
        <label className="field">
          <span>جنسیت *</span>
          <select value={value.gender} onChange={set("gender")}>
            <option value="">انتخاب کنید</option>
            <option value="male">مرد</option>
            <option value="female">زن</option>
          </select>
          {errors.gender && <small className="field-error">{errors.gender}</small>}
        </label>
        <JalaliDatePicker
          label="تاریخ تولد"
          required
          value={value.birthDate}
          onChange={(next) => onChange({ ...value, birthDate: next })}
          min={MIN_BIRTH_DATE}
          max={maxBirthDate}
          placeholder="1370/05/12"
          error={errors.birthDate}
          allowClear={false}
        />
        <label className="field">
          <span>شماره موبایل مسافر *</span>
          <input type="tel" dir="ltr" inputMode="numeric" value={value.mobile} onChange={set("mobile")} placeholder="09123456789" />
          {errors.mobile && <small className="field-error">{errors.mobile}</small>}
        </label>
      </div>
    </div>
  );
}
