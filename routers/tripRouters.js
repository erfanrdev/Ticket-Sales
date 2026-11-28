const express = require("express");
const router = express.Router();
const tripControllers = require("../controllers/tripController");
const { validatePassengers } = require("../utils/validatorFieldes");
router.get("/", tripControllers.getTrips);

router.post("/", validatePassengers, tripControllers.postTripAndGetPayment);

router.get("/checkPayment", validatePassengers, tripControllers.checkPayment);

module.exports = router;
