const express = require("express");
const mongoose = require("mongoose");
const app = express();
const tripRouters = require("./routers/tripRouters");
const adminRouters = require("./routers/adminRouters");
require("./utils/expireReservations");

app.use(express.json());

app.use("/trips", tripRouters);

app.use("/admin", adminRouters);

mongoose
  .connect("mongodb://localhost/trip?replicaSet=rs0")
  .then(() =>
    app.listen(3000, () => {
      console.log("Connected to database...");
      console.log("Start app...");
    }),
  )
  .catch((err) => console.log(err));
