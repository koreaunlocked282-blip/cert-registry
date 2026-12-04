/**
 * Pending-deployment marker: written BEFORE a deployment transaction is broadcast, so that a
 * crash, a lost response, or a failed record write can never leave the operator unaware that
 * a contract may already exist. Holds public data only (addresses, nonce, fees, tx hash).
 *
 * Rules:
 * - Created with the 'wx' flag: it is never silently overwritten.
 * - While it exists, no new deployment may start (see deployment.js and preflight).
 * - It is removed only after the deployment record has been written successfully.
 */
const fs = require("fs");
const lib = require("./config");

const PENDING_SCHEMA_VERSION = 1;

function pendingPathForRecord(recordPath) {
  return recordPath.replace(/\.json$/, ".pending.json");
}

function pendingExists(pendingPath) {
  return fs.existsSync(pendingPath);
}

/** Creates the marker. Fails if one already exists. */
function createPending(pendingPath, data) {
  fs.mkdirSync(require("path").dirname(pendingPath), { recursive: true });
  const body = JSON.stringify({ schemaVersion: PENDING_SCHEMA_VERSION, ...data }, null, 2) + "\n";
  try {
    fs.writeFileSync(pendingPath, body, { flag: "wx" });
  } catch (err) {
    if (err && err.code === "EEXIST") {
      throw pendingBlockedError(pendingPath);
    }
    throw err;
  }
}

/** Adds fields to the marker this process created. Refuses if the marker is missing. */
function updatePending(pendingPath, patch) {
  const current = readPending(pendingPath);
  if (!current) {
    throw new lib.ConfigError([`Pending marker ${require("path").basename(pendingPath)} is missing; it was not updated.`]);
  }
  fs.writeFileSync(pendingPath, JSON.stringify({ ...current, ...patch }, null, 2) + "\n");
}

/** Returns the parsed marker, or null if none exists. Throws if it exists but is malformed. */
function readPending(pendingPath) {
  if (!fs.existsSync(pendingPath)) return null;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(pendingPath, "utf8"));
  } catch {
    throw new lib.ConfigError([
      `Pending marker ${require("path").basename(pendingPath)} is not valid JSON. It was not modified. Investigate before any deployment.`,
    ]);
  }
  if (!data || data.schemaVersion !== PENDING_SCHEMA_VERSION) {
    throw new lib.ConfigError([`Pending marker ${require("path").basename(pendingPath)} has an unknown schema. It was not modified.`]);
  }
  return data;
}

function removePending(pendingPath) {
  if (fs.existsSync(pendingPath)) fs.unlinkSync(pendingPath);
}

function pendingBlockedError(pendingPath) {
  return new lib.ConfigError([
    `A pending deployment marker exists (${require("path").basename(pendingPath)}). ` +
      "A previous attempt may have broadcast a transaction. Nothing was sent by this run.",
    "Run: npm run recover:sepolia (read-only status). Do not redeploy until it is resolved.",
  ]);
}

module.exports = {
  PENDING_SCHEMA_VERSION,
  pendingPathForRecord,
  pendingExists,
  createPending,
  updatePending,
  readPending,
  removePending,
  pendingBlockedError,
};
