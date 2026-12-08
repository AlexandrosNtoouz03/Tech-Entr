"use strict";

// Job applications sent through ShiftMatch. Kept in the app-state store under the key
// "applications" (Supabase when configured), and only readable by a signed-in manager.

const crypto = require("node:crypto");
const { applicationReasons } = require("./application-reasons");

const STORE_KEY = "applications";
const SAMPLE_FLAG_KEY = "applications-sample-added";
const STATUSES = ["pending", "approved", "denied"];
const MAXIMUM_APPLICATIONS = 2000;
const MAXIMUM_COMMENT = 300;
const MAXIMUM_LOOKUPS = 50;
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

// A made-up applicant so managers can see what an application with a work-style fit
// looks like before anyone has applied. Marked isDemo and labelled in the manager view.
const SAMPLE_APPLICATIONS = [
  {
    id: "sample-applicant-jamie",
    jobId: "demo-waiter",
    jobTitle: "Waiter / Waitress",
    business: "Sample Bistro",
    manager: "Tom Watson",
    name: "Jamie de Vries",
    email: "jamie.sample@example.com",
    message:
      "Second-year student, free Thursday to Saturday evenings. I worked two summers in a busy beach café and like being around guests.",
    workStyle: { pace: "busy", setting: "guest-facing", structure: "variety", teamwork: "collaborative" },
    roleStyle: { pace: "busy", setting: "guest-facing", structure: "clear", teamwork: "collaborative" },
    status: "pending",
    isDemo: true,
  },
];

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function tokenMatches(token, expectedHash) {
  if (typeof token !== "string" || typeof expectedHash !== "string" || token.length > 200) {
    return false;
  }
  const actual = Buffer.from(hashToken(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

// What the manager sends when changing a status. Denying needs a reason from the list.
function validateDecision(body) {
  const status = body?.status;
  if (!STATUSES.includes(status)) {
    throw new ApplicationError(400, "Status must be pending, approved or denied.");
  }
  const comment = text(body.comment, { field: "the comment", maximum: MAXIMUM_COMMENT });
  if (status === "pending") {
    return { status, reason: null, comment: "" };
  }
  if (status === "approved") {
    return { status, reason: null, comment };
  }
  const reason = applicationReasons.find((entry) => entry.code === body.reason);
  if (!reason) {
    throw new ApplicationError(400, "Choose a reason for denying the application.");
  }
  if (reason.requiresComment && comment.length < 5) {
    throw new ApplicationError(400, "Write a short explanation for the applicant.");
  }
  return { status, reason: reason.code, comment };
}

// The applicant's own view: no other applicants' data and no work-style comparison.
function applicantView(application) {
  const reason = applicationReasons.find((entry) => entry.code === application.reason);
  return {
    id: application.id,
    jobTitle: application.jobTitle,
    business: application.business,
    manager: application.manager,
    createdAt: application.createdAt,
    status: STATUSES.includes(application.status) ? application.status : "pending",
    statusUpdatedAt: application.statusUpdatedAt || null,
    reasonText: application.status === "denied" && reason ? reason.applicantText : "",
    comment: application.status === "pending" ? "" : application.comment || "",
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
    // A private code lets the applicant check their status later without an account.
    const accessToken = crypto.randomBytes(24).toString("base64url");
    const application = {
      id: crypto.randomUUID(),
      ...validateApplication(body),
      status: "pending",
      accessTokenHash: hashToken(accessToken),
      createdAt: now().toISOString(),
    };
    const run = queue.then(async () => {
      const applications = await load();
      if (applications.length >= MAXIMUM_APPLICATIONS) {
        throw new ApplicationError(503, "ShiftMatch isn't accepting more demo applications right now.");
      }
      applications.push(application);
      await store.set(STORE_KEY, applications);
      return { id: application.id, createdAt: application.createdAt, accessToken };
    });
    queue = run.catch(() => {});
    return run;
  }

  async function list() {
    // Oldest first: the order people applied in, never sorted by fit.
    // Applications saved before statuses existed count as pending.
    return (await load()).map(({ accessTokenHash, ...application }) => ({
      ...application,
      status: STATUSES.includes(application.status) ? application.status : "pending",
    }));
  }

  function updateStatus(id, body) {
    let decision;
    try {
      decision = validateDecision(body);
    } catch (error) {
      return Promise.reject(error);
    }
    const run = queue.then(async () => {
      const applications = await load();
      const application = applications.find((entry) => entry.id === id);
      if (!application) {
        throw new ApplicationError(404, "That application no longer exists.");
      }
      Object.assign(application, decision, { statusUpdatedAt: now().toISOString() });
      await store.set(STORE_KEY, applications);
      return {
        id,
        status: application.status,
        reason: application.reason,
        comment: application.comment,
        statusUpdatedAt: application.statusUpdatedAt,
      };
    });
    queue = run.catch(() => {});
    return run;
  }

  // Applicants check their own applications with the id and private code they got when applying.
  async function lookup(body) {
    const requests = body?.applications;
    if (!Array.isArray(requests) || requests.length > MAXIMUM_LOOKUPS) {
      throw new ApplicationError(400, `Send up to ${MAXIMUM_LOOKUPS} applications to look up.`);
    }
    const applications = await load();
    const found = [];
    for (const request of requests) {
      const application = applications.find((entry) => entry.id === request?.id);
      if (application && tokenMatches(request.token, application.accessTokenHash)) {
        found.push(applicantView(application));
      }
    }
    return { applications: found };
  }

  // Adds the sample applicant once, next to any applications already saved.
  // A flag records that it was added, so it never comes back after that, whatever
  // the manager decides about it. Returns true when it was added.
  function ensureSampleApplications() {
    const run = queue.then(async () => {
      if ((await store.get(SAMPLE_FLAG_KEY)) === true) {
        return false;
      }
      const applications = await load();
      const createdAt = now().toISOString();
      const missing = SAMPLE_APPLICATIONS.filter(
        (sample) => !applications.some((application) => application.id === sample.id),
      );
      if (missing.length > 0) {
        applications.push(...missing.map((sample) => ({ ...sample, createdAt })));
        await store.set(STORE_KEY, applications);
      }
      await store.set(SAMPLE_FLAG_KEY, true);
      return missing.length > 0;
    });
    queue = run.catch(() => {});
    return run;
  }

  return { submit, list, updateStatus, lookup, ensureSampleApplications };
}

module.exports = { ApplicationError, SAMPLE_APPLICATIONS, STATUSES, WORK_STYLE_OPTIONS, createApplicationsService, validateApplication };
