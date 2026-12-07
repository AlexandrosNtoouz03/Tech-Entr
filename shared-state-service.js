"use strict";

// Data the pages keep in localStorage that should be the same on every device
// (posted jobs, availability, employee roles, team settings). The server keeps the
// latest copy in the app-state store, puts it into every HTML page it serves, and
// shared-state.js sends each change back.

const SHARED_KEYS = [
  "fieldwork-employment-listings-v1",
  "fieldwork-employee-unavailability-v1",
  "fieldwork-employee-scheduling-roles-v1",
  "fieldwork-team-scheduling-settings-v1",
];
const STORE_PREFIX = "browser:";
const MAXIMUM_VALUE_CHARACTERS = 500_000;

class SharedStateError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = "SharedStateError";
    this.statusCode = statusCode;
  }
}

function validateUpdate(body) {
  if (typeof body !== "object" || body === null) {
    throw new SharedStateError(400, "Send the update as JSON.");
  }
  const { key, value } = body;
  if (!SHARED_KEYS.includes(key)) {
    throw new SharedStateError(400, "That data can't be shared.");
  }
  if (value !== null) {
    if (typeof value !== "string" || value.length > MAXIMUM_VALUE_CHARACTERS) {
      throw new SharedStateError(400, "The shared value must be text under 500,000 characters.");
    }
    try {
      JSON.parse(value);
    } catch {
      throw new SharedStateError(400, "The shared value must be valid JSON.");
    }
  }
  return { key, value };
}

function serializeForScript(value) {
  // Escape "<" and the two JavaScript line separators so the JSON is safe inside a <script> tag.
  const lineSeparator = String.fromCharCode(0x2028);
  const paragraphSeparator = String.fromCharCode(0x2029);
  return JSON.stringify(value)
    .split("<").join("\\u003c")
    .split(lineSeparator).join("\\u2028")
    .split(paragraphSeparator).join("\\u2029");
}

function createSharedStateService({ store }) {
  const cache = new Map();

  async function initialize() {
    const stored = await store.getAll(STORE_PREFIX);
    for (const [storeKey, value] of stored) {
      const key = storeKey.slice(STORE_PREFIX.length);
      if (SHARED_KEYS.includes(key) && (value === null || typeof value === "string")) {
        cache.set(key, value);
      }
    }
  }

  async function update(body) {
    const { key, value } = validateUpdate(body);
    await store.set(`${STORE_PREFIX}${key}`, value);
    cache.set(key, value);
  }

  function snapshot() {
    return Object.fromEntries(cache);
  }

  // Script tags placed at the start of <head>, before any page script runs.
  function headScripts() {
    return (
      `<script>window.__SHIFTMATCH_SHARED_KEYS__=${serializeForScript(SHARED_KEYS)};` +
      `window.__SHIFTMATCH_SHARED_STATE__=${serializeForScript(snapshot())};</script>` +
      `<script src="shared-state.js?v=1"></script>`
    );
  }

  return { initialize, update, snapshot, headScripts };
}

module.exports = { SHARED_KEYS, SharedStateError, createSharedStateService, validateUpdate };
