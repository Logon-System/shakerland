// The message of anything thrown, for an error answer or a report.
const errorMessage = (e) => String((e && e.message) || e);

module.exports = { errorMessage };
