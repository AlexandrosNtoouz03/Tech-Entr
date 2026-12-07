"use strict";

// Key-value storage for data that must survive server restarts.
// Uses the Supabase table public.app_state (see supabase-shiftmatch.sql) when
// SUPABASE_URL and SUPABASE_SECRET_KEY are set, otherwise a local JSON file.

const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

function supabaseConfig({
  supabaseUrl = process.env.SUPABASE_URL,
  secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
} = {}) {
  const baseUrl = typeof supabaseUrl === "string" ? supabaseUrl.trim().replace(/\/+$/, "") : "";
  return baseUrl && secretKey ? { baseUrl, secretKey } : null;
}

function createSupabaseStore({ baseUrl, secretKey, fetchImpl = fetch }) {
  let writeQueue = Promise.resolve();

  function headers(extra = {}) {
    const result = { apikey: secretKey, Accept: "application/json", ...extra };
    if (!secretKey.startsWith("sb_secret_")) {
      result.Authorization = `Bearer ${secretKey}`;
    }
    return result;
  }

  async function failure(response, action) {
    let detail = "";
    try {
      const payload = await response.json();
      detail = payload?.message || payload?.msg || "";
    } catch {
      // ignore unreadable error bodies
    }
    const error = new Error(`Supabase could not ${action} app state (${response.status}). ${detail}`.trim());
    error.statusCode = 502;
    return error;
  }

  async function getAll(prefix = "") {
    const query = new URLSearchParams({ select: "key,value" });
    if (prefix) {
      query.set("key", `like.${prefix}*`);
    }
    const response = await fetchImpl(`${baseUrl}/rest/v1/app_state?${query}`, { headers: headers() });
    if (!response.ok) {
      throw await failure(response, "load");
    }
    const rows = await response.json();
    return new Map(rows.map((row) => [row.key, row.value]));
  }

  async function get(key) {
    const query = new URLSearchParams({ select: "value", key: `eq.${key}` });
    const response = await fetchImpl(`${baseUrl}/rest/v1/app_state?${query}`, { headers: headers() });
    if (!response.ok) {
      throw await failure(response, "load");
    }
    const rows = await response.json();
    return rows.length === 0 ? null : rows[0].value;
  }

  function set(key, value) {
    const body = JSON.stringify({ key, value, updated_at: new Date().toISOString() });
    const write = writeQueue.then(async () => {
      const response = await fetchImpl(`${baseUrl}/rest/v1/app_state?on_conflict=key`, {
        method: "POST",
        headers: headers({
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        }),
        body,
      });
      if (!response.ok) {
        throw await failure(response, "save");
      }
    });
    writeQueue = write.catch(() => {});
    return write;
  }

  return { kind: "supabase", get, getAll, set };
}

// Stores every key in one JSON file.
function createFileStore(filePath) {
  let data = null;
  let writeQueue = Promise.resolve();

  async function load() {
    if (data) {
      return data;
    }
    try {
      const parsed = JSON.parse(await fs.readFile(filePath, "utf8"));
      data = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
      if (error.code !== "ENOENT") {
        throw error;
      }
      data = {};
    }
    return data;
  }

  async function getAll(prefix = "") {
    const all = await load();
    return new Map(Object.entries(all).filter(([key]) => key.startsWith(prefix)));
  }

  async function get(key) {
    const all = await load();
    return Object.hasOwn(all, key) ? all[key] : null;
  }

  async function set(key, value) {
    const all = await load();
    all[key] = value;
    const serialized = JSON.stringify(all);
    const write = writeQueue.then(async () => {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      const temporaryPath = `${filePath}.${crypto.randomUUID()}.tmp`;
      await fs.writeFile(temporaryPath, serialized, { encoding: "utf8", mode: 0o600 });
      await fs.rename(temporaryPath, filePath);
    });
    writeQueue = write.catch(() => {});
    return write;
  }

  return { kind: "local-file", get, getAll, set };
}

function createAppStateStore({ filePath, fetchImpl = fetch, ...options } = {}) {
  const config = supabaseConfig(options);
  return config
    ? createSupabaseStore({ ...config, fetchImpl })
    : createFileStore(
        filePath ||
          path.resolve(process.env.APP_STATE_PATH || path.join(process.cwd(), ".shiftmatch-app-state.json")),
      );
}

module.exports = { createAppStateStore, createFileStore, createSupabaseStore, supabaseConfig };
