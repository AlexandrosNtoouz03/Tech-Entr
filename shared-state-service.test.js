"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { SHARED_KEYS, createSharedStateService, validateUpdate } = require("./shared-state-service");

const jobsKey = "fieldwork-employment-listings-v1";

function memoryStore(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    kind: "memory",
    data,
    async getAll(prefix) {
      return new Map([...data].filter(([key]) => key.startsWith(prefix)));
    },
    async set(key, value) {
      data.set(key, value);
    },
  };
}

test("validateUpdate only accepts shared keys with JSON text or null", () => {
  assert.throws(() => validateUpdate({ key: "fieldwork-demo-account-v1", value: "{}" }), /can't be shared/);
  assert.throws(() => validateUpdate({ key: jobsKey, value: "not json" }), /valid JSON/);
  assert.throws(() => validateUpdate({ key: jobsKey, value: 5 }), /text/);
  assert.deepEqual(validateUpdate({ key: jobsKey, value: null }), { key: jobsKey, value: null });
});

test("updates are saved under a prefix and loaded again after a restart", async () => {
  const store = memoryStore({ "workforce": { secret: true } });
  const service = createSharedStateService({ store });
  await service.initialize();
  await service.update({ key: jobsKey, value: '[{"id":"1"}]' });
  assert.equal(store.data.get(`browser:${jobsKey}`), '[{"id":"1"}]');

  const restarted = createSharedStateService({ store });
  await restarted.initialize();
  assert.deepEqual(restarted.snapshot(), { [jobsKey]: '[{"id":"1"}]' });
});

test("head scripts escape values so they cannot close the script tag", async () => {
  const service = createSharedStateService({ store: memoryStore() });
  await service.update({ key: jobsKey, value: JSON.stringify([{ title: "</script><script>alert(1)</script>" }]) });
  const html = service.headScripts();
  assert.equal(html.match(/<\/script>/g).length, 2);
  assert.ok(html.includes("shared-state.js"));
});

test("shared-state.js loads server data into localStorage and sends changes back", () => {
  class FakeStorage {
    constructor() {
      this.items = new Map();
    }
    getItem(key) {
      return this.items.has(key) ? this.items.get(key) : null;
    }
    setItem(key, value) {
      this.items.set(key, String(value));
    }
    removeItem(key) {
      this.items.delete(key);
    }
  }
  const localStorage = new FakeStorage();
  const sessionStorage = new FakeStorage();
  localStorage.setItem(jobsKey, "[\"stale\"]");
  localStorage.setItem("fieldwork-team-scheduling-settings-v1", "{\"mine\":true}");
  const sent = [];
  const window = {
    localStorage,
    __SHIFTMATCH_SHARED_KEYS__: SHARED_KEYS,
    __SHIFTMATCH_SHARED_STATE__: { [jobsKey]: "[\"from-server\"]" },
  };
  const context = vm.createContext({
    window,
    Storage: FakeStorage,
    console,
    fetch: (url, options) => {
      sent.push({ url, body: JSON.parse(options.body) });
      return Promise.resolve({ ok: true });
    },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "shared-state.js"), "utf8"), context);

  // Server values replace stale local copies; keys the server doesn't have are left alone.
  assert.equal(localStorage.getItem(jobsKey), "[\"from-server\"]");
  assert.equal(localStorage.getItem("fieldwork-team-scheduling-settings-v1"), "{\"mine\":true}");
  assert.equal(sent.length, 0);

  localStorage.setItem(jobsKey, "[\"new\"]");
  localStorage.setItem("shiftmatch-ab-visitor-id", "private");
  sessionStorage.setItem(jobsKey, "[\"session\"]");
  localStorage.removeItem("fieldwork-employee-unavailability-v1");

  assert.deepEqual(
    sent.map((request) => request.body),
    [
      { key: jobsKey, value: "[\"new\"]" },
      { key: "fieldwork-employee-unavailability-v1", value: null },
    ],
  );
  assert.equal(sent[0].url, "/api/shared-state");
});
