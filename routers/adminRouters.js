const express = require("express");
const router = express.Router();
const adminControllers = require("../controllers/adminTripController");
const { validateAddTrip } = require("../utils/validatorFieldes");
const { protect } = require("../middleware/auth");

// همه روت‌های مدیریت نیاز به ورود مدیر دارند
router.get("/trips", protect, adminControllers.getTrips);

router.post("/add", protect, validateAddTrip, adminControllers.postAddTrip);

router.delete("/trips/:id", protect, adminControllers.deleteTrip);

module.exports = router;
