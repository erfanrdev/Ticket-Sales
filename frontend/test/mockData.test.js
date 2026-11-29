import test from "node:test";
import assert from "node:assert/strict";

import {
  mockTrips,
  mockSearch,
  addMockTrip,
  removeMockTrip,
} from "../src/api/mockData.js";

test("mockSearch بر اساس مبدا، مقصد و تاریخ فیلتر می‌کند", () => {
  const all = mockSearch({});
  assert.ok(all.length > 0);

  const tehranMashhad = mockSearch({ origin: "تهران", destination: "مشهد" });
  assert.ok(tehranMashhad.length > 0);
  assert.ok(tehranMashhad.every((t) => t.origin === "تهران" && t.destination === "مشهد"));

  const none = mockSearch({ origin: "شهری‌که‌وجود‌ندارد" });
  assert.deepEqual(none, []);
});

test("mockSearch با تاریخ شمسی فقط همان روز را برمی‌گرداند", () => {
  const target = mockTrips[0];
  const day = target.departureTimeShamsi.split(" ")[0];
  const found = mockSearch({ date: day });

  assert.ok(found.some((t) => t._id === target._id));
  assert.ok(found.every((t) => t.departureTimeShamsi.startsWith(day)));
});

test("addMockTrip با departureShamsi سفر می‌سازد و به لیست اضافه می‌کند", () => {
  const before = mockTrips.length;

  const trip = addMockTrip({
    origin: "رشت",
    destination: "تهران",
    busNumber: "تست ۹",
    price: 400000,
    totalSeats: 3,
    departureShamsi: "1405/03/15 21:30",
  });

  assert.equal(mockTrips.length, before + 1);
  assert.equal(trip.departureTimeShamsi, "1405/03/15 21:30:00");
  assert.equal(trip.seats.length, 3);
  assert.equal(trip.availableSeats, 3);
  assert.ok(trip.seats.every((s) => s.status === "available"));

  // so it also shows up in the demo search
  assert.ok(mockSearch({ origin: "رشت" }).some((t) => t._id === trip._id));

  removeMockTrip(trip._id);
  assert.equal(mockTrips.length, before);
});

test("addMockTrip برای سازگاری عقب‌رو departureTime را هم می‌پذیرد", () => {
  const before = mockTrips.length;

  const trip = addMockTrip({
    origin: "یزد",
    destination: "کرمان",
    busNumber: "تست ۱۰",
    price: 300000,
    totalSeats: 2,
    departureTime: new Date(Date.now() + 86400000).toISOString(),
  });

  assert.match(trip.departureTimeShamsi, /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:00$/);

  removeMockTrip(trip._id);
  assert.equal(mockTrips.length, before);
});

test("removeMockTrip برای شناسه ناموجود false می‌دهد", () => {
  assert.equal(removeMockTrip("no-such-trip"), false);
});

test("addMockTrip شناسه یکتا تولید می‌کند", () => {
  const a = addMockTrip({
    origin: "الف",
    destination: "ب",
    busNumber: "۱",
    price: 1000,
    totalSeats: 1,
    departureShamsi: "1405/01/01 10:00",
  });
  const b = addMockTrip({
    origin: "ج",
    destination: "د",
    busNumber: "۲",
    price: 1000,
    totalSeats: 1,
    departureShamsi: "1405/01/01 10:00",
  });

  assert.notEqual(a._id, b._id);

  removeMockTrip(a._id);
  removeMockTrip(b._id);
});
