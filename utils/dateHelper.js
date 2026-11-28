const moment = require("moment-jalaali");

exports.miladiToShamsi = (date) => {
  return moment.utc(date).format("jYYYY/jMM/jDD HH:mm:ss");
};

exports.shamsiToMiladi = (date) => {
  const jDate = moment(date, "jYYYY/jMM/jDD").format("YYYY-MM-DD");
  return jDate;
};
