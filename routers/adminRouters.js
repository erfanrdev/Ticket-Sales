const express = require("express");
const router = express.Router();
const adminControllers = require("../controllers/adminTripController");
const { validateAddTrip } = require("../utils/validatorFieldes");



router.post("/add", validateAddTrip, adminControllers.postAddTrip);

module.exports = router;
