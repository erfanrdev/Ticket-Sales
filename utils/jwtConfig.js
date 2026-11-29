// The JWT secret is defined in one place so token issuing and verification
// cannot drift apart (it used to be duplicated in two files).
const DEV_SECRET = "dev-secret-change-me";

const JWT_SECRET = process.env.JWT_SECRET || DEV_SECRET;

const TOKEN_TTL = process.env.JWT_EXPIRES_IN || "7d";

const isUsingDefaultSecret = () => JWT_SECRET === DEV_SECRET;

module.exports = { JWT_SECRET, TOKEN_TTL, isUsingDefaultSecret };
