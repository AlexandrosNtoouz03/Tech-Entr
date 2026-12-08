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
  await service.updateStatus(id, { status: "denied", reason: "position-filled" });
  assert.equal((await service.list())[0].reason, "position-filled");
  await service.updateStatus(id, { status: "pending" });
  const reopened = (await service.list())[0];
  assert.equal(reopened.status, "pending");
  assert.equal(reopened.reason, null);

  await assert.rejects(service.updateStatus(id, { status: "hired" }), /pending, approved or denied/);
  await assert.rejects(service.updateStatus("missing-id", { status: "approved" }), (error) => error.statusCode === 404);
});

test("denying needs a reason from the list, and 'other' needs an explanation", async () => {
  const service = createApplicationsService({ store: memoryStore() });
  const { id } = await service.submit(application);
  await assert.rejects(service.updateStatus(id, { status: "denied" }), /Choose a reason/);
  await assert.rejects(service.updateStatus(id, { status: "denied", reason: "too-old" }), /Choose a reason/);
  await assert.rejects(service.updateStatus(id, { status: "denied", reason: "other", comment: " " }), /short explanation/);
  await assert.rejects(
    service.updateStatus(id, { status: "denied", reason: "hours", comment: "x".repeat(301) }),
    /300/,
  );
  const result = await service.updateStatus(id, {
    status: "denied",
    reason: "other",
    comment: "We're closing for renovation until March.",
  });
  assert.equal(result.reason, "other");
});

test("applicants see only their own application, with the private code", async () => {
  const service = createApplicationsService({ store: memoryStore() });
  const mine = await service.submit(application);
  const theirs = await service.submit({ ...application, name: "Someone Else", email: "else@example.com" });
  await service.updateStatus(mine.id, { status: "denied", reason: "availability", comment: "Try again in summer!" });

  const { applications } = await service.lookup({
    applications: [
      { id: mine.id, token: mine.accessToken },
      { id: theirs.id, token: "wrong-code-wrong-code" },
      { id: "missing", token: mine.accessToken },
    ],
  });
  assert.equal(applications.length, 1);
  assert.equal(applications[0].status, "denied");
  assert.equal(applications[0].reasonText, "Your availability doesn't match the shifts we need to fill.");
  assert.equal(applications[0].comment, "Try again in summer!");
  for (const hidden of ["email", "name", "workStyle", "accessTokenHash", "message"]) {
    assert.equal(hidden in applications[0], false, hidden);
  }

  // The manager's list never includes the private codes.
  for (const entry of await service.list()) {
    assert.equal("accessTokenHash" in entry, false);
  }
  await assert.rejects(service.lookup({ applications: "nope" }), /up to 50/);
});

test("every reason except 'other' has text the applicant sees", () => {
  const { applicationReasons } = require("./application-reasons");
  const codes = new Set();
  for (const reason of applicationReasons) {
    assert.ok(!codes.has(reason.code), reason.code);
    codes.add(reason.code);
    assert.ok(reason.label);
    assert.ok(reason.requiresComment || reason.applicantText.endsWith("."), reason.code);
  }
});

test("a sample applicant is added once", async () => {
  const store = memoryStore();
  const service = createApplicationsService({ store });
  assert.equal(await service.ensureSampleApplications(), true);
  const [sample] = await service.list();
  assert.equal(sample.isDemo, true);
  assert.equal(sample.status, "pending");

  // Its work style is valid and compares with the waiter role: 3 of 4 match.
  const { SAMPLE_APPLICATIONS } = require("./applications-service");
  assert.deepEqual(validateApplication({ ...SAMPLE_APPLICATIONS[0] }).workStyle, sample.workStyle);

  // A manager's decision on it is kept, and it isn't added again on the next start.
  await service.updateStatus(sample.id, { status: "approved" });
  assert.equal(await service.ensureSampleApplications(), false);
  const listed = await service.list();
  assert.equal(listed.length, 1);
  assert.equal(listed[0].status, "approved");

  // It can't be looked up as someone's own application (it has no private code).
  assert.deepEqual((await service.lookup({ applications: [{ id: sample.id, token: "anything-anything" }] })).applications, []);
});

test("the sample applicant is added next to applications that already exist", async () => {
  const store = memoryStore();
  const service = createApplicationsService({ store });
  await service.submit(application);
  assert.equal(await service.ensureSampleApplications(), true);
  assert.deepEqual((await service.list()).map((entry) => entry.name), ["Sam Test", "Jamie de Vries"]);
  assert.equal(await service.ensureSampleApplications(), false);
  assert.equal((await service.list()).length, 2);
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
