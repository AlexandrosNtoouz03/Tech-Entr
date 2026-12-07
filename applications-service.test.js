"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { createApplicationsService, validateApplication } = require("./applications-service");

const roleStyle = { pace: "busy", setting: "guest-facing", structure: "clear", teamwork: "collaborative" };
const application = {
  jobId: "demo-waiter",
  jobTitle: "Waiter / Waitress",
  business: "Sample Bistro",
  manager: "Tom Watson",
  name: "Sam Test",
  email: "Sam@Example.com",
  message: "Free on weekends.",
  workStyle: { pace: "varied", setting: "guest-facing", structure: "variety", teamwork: "collaborative" },
  roleStyle,
};

function memoryStore() {
  const data = new Map();
  return {
    data,
    async get(key) {
      return data.has(key) ? JSON.parse(JSON.stringify(data.get(key))) : null;
    },
    async set(key, value) {
      data.set(key, JSON.parse(JSON.stringify(value)));
    },
  };
}

test("validateApplication requires name, email and job, and checks work styles", () => {
  assert.equal(validateApplication(application).email, "sam@example.com");
  assert.throws(() => validateApplication({ ...application, name: " " }), /your name/);
  assert.throws(() => validateApplication({ ...application, email: "not-an-email" }), /valid email/);
  assert.throws(() => validateApplication({ ...application, jobId: "" }), /the job/);
  assert.throws(() => validateApplication({ ...application, workStyle: { pace: "chaotic" } }), /work style/i);
  assert.equal(validateApplication({ ...application, workStyle: null }).workStyle, null);
  assert.throws(() => validateApplication({ ...application, message: "x".repeat(1001) }), /1000/);
});

test("applications are stored and listed in the order people applied", async () => {
  const store = memoryStore();
  let minute = 0;
  const service = createApplicationsService({
    store,
    now: () => new Date(Date.UTC(2026, 11, 8, 10, minute++)),
  });
  await Promise.all([
    service.submit(application),
    service.submit({ ...application, name: "Second Person", email: "second@example.com" }),
  ]);
  const listed = await service.list();
  assert.deepEqual(listed.map((entry) => entry.name), ["Sam Test", "Second Person"]);
  assert.ok(listed[0].id);
  assert.deepEqual(listed[0].roleStyle, roleStyle);
  assert.equal(store.data.get("applications").length, 2);
});

test("managers can mark applications approved, denied or pending again", async () => {
  const store = memoryStore();
  const service = createApplicationsService({ store, now: () => new Date("2026-12-08T12:00:00Z") });
  const { id } = await service.submit(application);
  assert.equal((await service.list())[0].status, "pending");

  const approved = await service.updateStatus(id, { status: "approved" });
  assert.equal(approved.status, "approved");
  assert.equal((await service.list())[0].statusUpdatedAt, "2026-12-08T12:00:00.000Z");
  await service.updateStatus(id, { status: "denied" });
  await service.updateStatus(id, { status: "pending" });
  assert.equal((await service.list())[0].status, "pending");

  await assert.rejects(service.updateStatus(id, { status: "hired" }), /pending, approved or denied/);
  await assert.rejects(service.updateStatus("missing-id", { status: "approved" }), (error) => error.statusCode === 404);
});

test("applications saved before statuses existed are listed as pending", async () => {
  const store = memoryStore();
  await store.set("applications", [{ id: "old-1", name: "Old", jobId: "j", jobTitle: "Job", createdAt: "2026-12-07T10:00:00Z" }]);
  const service = createApplicationsService({ store });
  assert.equal((await service.list())[0].status, "pending");
});

test("work-style.js compares a role and a person question by question", () => {
  const storage = new Map();
  const context = vm.createContext({
    window: {
      localStorage: {
        getItem: (key) => (storage.has(key) ? storage.get(key) : null),
        setItem: (key, value) => storage.set(key, String(value)),
        removeItem: (key) => storage.delete(key),
      },
    },
  });
  vm.runInContext(`${fs.readFileSync(path.join(__dirname, "work-style.js"), "utf8")}\nthis.workStyle = workStyle;`, context);
  const { workStyle } = context;

  const comparison = workStyle.compare(roleStyle, application.workStyle);
  assert.deepEqual(
    Array.from(comparison.rows, (row) => row.result),
    ["close", "match", "different", "match"],
  );
  assert.equal(workStyle.summaryText(comparison), "Matches 2 of 4, 1 partly");
  assert.equal(workStyle.compare(roleStyle, { pace: "busy" }), null);

  assert.equal(workStyle.readProfile(), null);
  assert.equal(workStyle.saveProfile(application.workStyle), true);
  assert.deepEqual({ ...workStyle.readProfile() }, application.workStyle);
  assert.equal(workStyle.saveProfile({ pace: "busy" }), false);
  workStyle.clearProfile();
  assert.equal(workStyle.readProfile(), null);
});
