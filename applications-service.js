"use strict";

// Job applications sent through ShiftMatch. Kept in the app-state store under the key
// "applications" (Supabase when configured), and only readable by a signed-in manager.

const crypto = require("node:crypto");

const STORE_KEY = "applications";
const STATUSES = ["pending", "approved", "denied"];
const MAXIMUM_APPLICATIONS = 2000;
const WORK_STYLE_OPTIONS = {
  pace: ["busy", "steady", "varied"],
  setting: ["guest-facing", "behind-scenes", "both"],
  structure: ["clear", "variety", "balance"],
  teamwork: ["collaborative", "independent", "both"],
};

class ApplicationError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = "ApplicationError";
    this.statusCode = statusCode;
  }
}

function text(value, { field, maximum, required = false }) {
  if (value === undefined || value === null || value === "") {
    if (required) {
      throw new ApplicationError(400, `Please fill in ${field}.`);
    }
    return "";
  }
  if (typeof value !== "string") {
    throw new ApplicationError(400, `${field} must be text.`);
  }
  const trimmed = value.trim();
  if (required && trimmed.length === 0) {
    throw new ApplicationError(400, `Please fill in ${field}.`);
  }
  if (trimmed.length > maximum) {
    throw new ApplicationError(400, `${field} must be at most ${maximum} characters.`);
  }
  return trimmed;
}

function workStyle(value, field) {
  if (value === undefined || value === null) {
    return null;
  }
  if (
    typeof value !== "object" ||
    !Object.entries(WORK_STYLE_OPTIONS).every(([key, options]) => options.includes(value[key]))
  ) {
    throw new ApplicationError(400, `${field} is not valid.`);
  }
  return Object.fromEntries(Object.keys(WORK_STYLE_OPTIONS).map((key) => [key, value[key]]));
}

function validateApplication(body) {
  if (typeof body !== "object" || body === null) {
    throw new ApplicationError(400, "Send the application as JSON.");
  }
  const email = text(body.email, { field: "your email", maximum: 254, required: true }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApplicationError(400, "Enter a valid email address.");
  }
  return {
    jobId: text(body.jobId, { field: "the job", maximum: 200, required: true }),
    jobTitle: text(body.jobTitle, { field: "the job title", maximum: 200, required: true }),
    business: text(body.business, { field: "the business", maximum: 200 }),
    manager: text(body.manager, { field: "the hiring manager", maximum: 100 }),
    name: text(body.name, { field: "your name", maximum: 100, required: true }),
    email,
    message: text(body.message, { field: "your message", maximum: 1000 }),
    workStyle: workStyle(body.workStyle, "Your work style"),
    roleStyle: workStyle(body.roleStyle, "The role's work style"),
  };
}

function createApplicationsService({ store, now = () => new Date() }) {
  let queue = Promise.resolve();

  async function load() {
    const stored = await store.get(STORE_KEY);
    return Array.isArray(stored) ? stored : [];
  }

  // Applications are read-modify-written, so run submissions one at a time.
  function submit(body) {
    const application = {
      id: crypto.randomUUID(),
      ...validateApplication(body),
      status: "pending",
      createdAt: now().toISOString(),
    };
    const run = queue.then(async () => {
      const applications = await load();
      if (applications.length >= MAXIMUM_APPLICATIONS) {
        throw new ApplicationError(503, "ShiftMatch isn't accepting more demo applications right now.");
      }
      applications.push(application);
      await store.set(STORE_KEY, applications);
      return { id: application.id, createdAt: application.createdAt };
    });
    queue = run.catch(() => {});
    return run;
  }

  async function list() {
    // Oldest first: the order people applied in, never sorted by fit.
    // Applications saved before statuses existed count as pending.
    return (await load()).map((application) => ({
      ...application,
      status: STATUSES.includes(application.status) ? application.status : "pending",
    }));
  }

  function updateStatus(id, body) {
    const status = body?.status;
    if (!STATUSES.includes(status)) {
      return Promise.reject(new ApplicationError(400, "Status must be pending, approved or denied."));
    }
    const run = queue.then(async () => {
      const applications = await load();
      const application = applications.find((entry) => entry.id === id);
      if (!application) {
        throw new ApplicationError(404, "That application no longer exists.");
      }
      application.status = status;
      application.statusUpdatedAt = now().toISOString();
      await store.set(STORE_KEY, applications);
      return { id, status, statusUpdatedAt: application.statusUpdatedAt };
    });
    queue = run.catch(() => {});
    return run;
  }

  return { submit, list, updateStatus };
}

module.exports = { ApplicationError, STATUSES, WORK_STYLE_OPTIONS, createApplicationsService, validateApplication };
