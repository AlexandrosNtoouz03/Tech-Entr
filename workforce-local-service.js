"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { COMPANY_ID, COMPANY_NAME } = require("./scheduler");
const { calculateWorkedMinutes, WorkforceError } = require("./workforce-service");

const DEMO_MANAGER_EMAIL = "manager@fieldwork.test";
const DEMO_MANAGER_USERNAME = "manager";
const DEMO_MANAGER_PASSWORD = "123";
const DEMO_EMPLOYEE_EMAIL = "employee@fieldwork.test";
const DEMO_EMPLOYEE_USERNAME = "employee";
const DEMO_EMPLOYEE_PASSWORD = "123";

function createWorkforceLocalService({
  dataFile = path.resolve(
    process.env.LOCAL_WORKFORCE_DATA_PATH ||
      path.join(process.cwd(), ".fieldwork-local-data.json"),
  ),
  managerEmail = process.env.LOCAL_DEMO_MANAGER_EMAIL || DEMO_MANAGER_EMAIL,
  managerPassword = process.env.LOCAL_DEMO_MANAGER_PASSWORD || DEMO_MANAGER_PASSWORD,
  employeeEmail = process.env.LOCAL_DEMO_EMPLOYEE_EMAIL || DEMO_EMPLOYEE_EMAIL,
  employeePassword = process.env.LOCAL_DEMO_EMPLOYEE_PASSWORD || DEMO_EMPLOYEE_PASSWORD,
  // Where the accounts, directory and time entries are kept. Defaults to a JSON file;
  // the server passes a Supabase-backed storage when Supabase is configured.
  storage = null,
  now = () => new Date(),
} = {}) {
  const sessions = new Map();
  let state;
  let writeQueue = Promise.resolve();
  const dataStorage = storage || {
    kind: "local-file",
    async load() {
      try {
        return JSON.parse(await fs.readFile(dataFile, "utf8"));
      } catch (error) {
        if (error.code === "ENOENT") {
          return null;
        }
        throw error;
      }
    },
    async save(value) {
      await fs.mkdir(path.dirname(dataFile), { recursive: true });
      const temporaryPath = `${dataFile}.${crypto.randomUUID()}.tmp`;
      await fs.writeFile(temporaryPath, JSON.stringify(value, null, 2), {
        encoding: "utf8",
        mode: 0o600,
      });
      await fs.rename(temporaryPath, dataFile);
    },
  };

  function passwordRecord(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(password, salt, 64).toString("hex");
    return { salt, hash };
  }

  function passwordMatches(password, record) {
    const actual = crypto.scryptSync(password, record.passwordSalt, 64);
    const expected = Buffer.from(record.passwordHash, "hex");
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }

  function clone(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }

  async function save() {
    const snapshot = clone(state);
    const write = writeQueue.then(() => dataStorage.save(snapshot));
    writeQueue = write.catch(() => {});
    await write;
  }

  function createAccount(email, password, employee) {
    const credentials = passwordRecord(password);
    return {
      id: employee ? employee.employee_id : crypto.randomUUID(),
      email,
      role: employee ? "employee" : "manager",
      employeeId: employee?.employee_id,
      employeeName: employee?.employee_name,
      companyId: COMPANY_ID,
      companyName: COMPANY_NAME,
      mustChangePassword: false,
      passwordSalt: credentials.salt,
      passwordHash: credentials.hash,
    };
  }

  function identityFor(account) {
    return {
      id: account.id,
      email: account.email,
      role: account.role,
      ...(account.role === "employee"
        ? {
            employeeId: account.employeeId,
            employeeName: account.employeeName,
          }
        : {}),
      companyId: COMPANY_ID,
      companyName: COMPANY_NAME,
      mustChangePassword: account.mustChangePassword,
    };
  }

  function findAccount(email) {
    if (state.manager.email === email) {
      return state.manager;
    }
    return state.accounts.find((account) => account.email === email);
  }

  function accountForIdentity(identity) {
    return identity.role === "manager"
      ? state.manager
      : state.accounts.find(
          (account) => account.id === identity.id && account.employeeId === identity.employeeId,
        );
  }

  function validateEmail(email) {
    if (
      typeof email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      email.length > 254
    ) {
      throw new WorkforceError(400, "Enter a valid employee email address.");
    }
    return email.trim().toLowerCase();
  }

  function activeEntry(identity) {
    return state.entries.find(
      (entry) =>
        entry.employee_id === identity.employeeId &&
        entry.company_id === identity.companyId &&
        ["active", "on_break"].includes(entry.status),
    );
  }

  function sessionFor(account) {
    const accessToken = crypto.randomBytes(32).toString("base64url");
    const refreshToken = crypto.randomBytes(40).toString("base64url");
    const identity = identityFor(account);
    sessions.set(accessToken, { identity, refreshToken });
    sessions.set(refreshToken, { identity, accessToken });
    return {
      tokens: { access_token: accessToken, refresh_token: refreshToken, expires_in: 3600 },
      identity: clone(identity),
    };
  }

  async function initialize() {
    const stored = await dataStorage.load();
    if (stored !== null && stored !== undefined) {
      state = stored;
      if (
        !state ||
        typeof state !== "object" ||
        !state.manager ||
        !Array.isArray(state.directory) ||
        !Array.isArray(state.accounts) ||
        !Array.isArray(state.entries)
      ) {
        throw new WorkforceError(500, "The local demo data file has an invalid format.");
      }
      const defaultEmployeeEmail = validateEmail(employeeEmail);
      const priorDemoEmployee = state.directory.find(
        (entry) =>
          entry.email === defaultEmployeeEmail && entry.employee_name === "Demo Employee",
      );
      const timetableEmployeeId = "employee-thomas-watson";
      if (
        priorDemoEmployee &&
        priorDemoEmployee.employee_id !== timetableEmployeeId &&
        !state.directory.some(
          (entry) =>
            entry.employee_id === timetableEmployeeId &&
            entry.employee_id !== priorDemoEmployee.employee_id,
        )
      ) {
        const account = state.accounts.find(
          (entry) => entry.employeeId === priorDemoEmployee.employee_id,
        );
        if (account) {
          const previousEmployeeId = priorDemoEmployee.employee_id;
          priorDemoEmployee.employee_id = timetableEmployeeId;
          priorDemoEmployee.employee_name = "Thomas Watson";
          account.id = timetableEmployeeId;
          account.employeeId = timetableEmployeeId;
          account.employeeName = "Thomas Watson";
          state.entries.forEach((entry) => {
            if (entry.employee_id === previousEmployeeId) {
              entry.employee_id = timetableEmployeeId;
              entry.employee_name = "Thomas Watson";
            }
          });
          await save();
        }
      }
      await applyDemoPasswords();
      return;
    }

    const normalizedManagerEmail = validateEmail(managerEmail);
    const normalizedEmployeeEmail = validateEmail(employeeEmail);
    if (
      typeof managerPassword !== "string" ||
      managerPassword.length === 0 ||
      typeof employeePassword !== "string" ||
      employeePassword.length === 0
    ) {
      throw new WorkforceError(500, "Local demo passwords must not be empty.");
    }
    if (normalizedManagerEmail === normalizedEmployeeEmail) {
      throw new WorkforceError(500, "Demo manager and employee emails must be different.");
    }
    const employee = {
      employee_id: "employee-thomas-watson",
      company_id: COMPANY_ID,
      company_name: COMPANY_NAME,
      employee_name: "Thomas Watson",
      email: normalizedEmployeeEmail,
      created_at: now().toISOString(),
    };
    state = {
      manager: createAccount(normalizedManagerEmail, managerPassword),
      directory: [employee],
      accounts: [createAccount(normalizedEmployeeEmail, employeePassword, employee)],
      entries: [],
    };
    await save();
  }

  // The two demo accounts always use the configured demo passwords, so a data
  // file created with older passwords keeps working after they change.
  async function applyDemoPasswords() {
    let changed = false;
    const demoAccounts = [
      [state.manager.email === validateEmail(managerEmail) ? state.manager : null, managerPassword],
      [findAccount(validateEmail(employeeEmail)), employeePassword],
    ];
    for (const [account, password] of demoAccounts) {
      if (account && password && !passwordMatches(password, account)) {
        const credentials = passwordRecord(password);
        account.passwordSalt = credentials.salt;
        account.passwordHash = credentials.hash;
        changed = true;
      }
    }
    if (changed) {
      await save();
    }
  }

  function resolveLogin(login) {
    const normalized = login.trim().toLowerCase();
    if (normalized === DEMO_MANAGER_USERNAME) {
      return validateEmail(managerEmail);
    }
    if (normalized === DEMO_EMPLOYEE_USERNAME) {
      return validateEmail(employeeEmail);
    }
    return normalized;
  }

  async function signIn(email, password) {
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      email.trim().length === 0 ||
      password.length === 0 ||
      email.length > 254 ||
      password.length > 256
    ) {
      throw new WorkforceError(400, "Enter your username or work email and password.");
    }
    const account = findAccount(resolveLogin(email));
    if (!account || !passwordMatches(password, account)) {
      throw new WorkforceError(401, "Invalid username or password.");
    }
    return sessionFor(account);
  }

  async function registerEmployee(email, password) {
    const normalizedEmail = validateEmail(email);
    if (typeof password !== "string" || password.length < 12 || password.length > 128) {
      throw new WorkforceError(400, "Choose a password with at least 12 characters.");
    }
    const directoryEntry = state.directory.find((entry) => entry.email === normalizedEmail);
    if (!directoryEntry) {
      return { registered: false };
    }
    if (findAccount(normalizedEmail)) {
      throw new WorkforceError(409, "An account already exists for this email.");
    }
    const account = createAccount(normalizedEmail, password, directoryEntry);
    state.accounts.push(account);
    await save();
    return { registered: true };
  }

  async function authenticate(accessToken) {
    const session = sessions.get(accessToken);
    if (!session?.refreshToken) {
      throw new WorkforceError(401, "Please sign in.");
    }
    const account = accountForIdentity(session.identity);
    if (!account) {
      sessions.delete(accessToken);
      throw new WorkforceError(401, "Please sign in again.");
    }
    session.identity = identityFor(account);
    return clone(session.identity);
  }

  async function refreshSession(refreshToken) {
    const session = sessions.get(refreshToken);
    if (!session?.accessToken) {
      throw new WorkforceError(401, "Please sign in again.");
    }
    const account = accountForIdentity(session.identity);
    if (!account) {
      throw new WorkforceError(401, "Please sign in again.");
    }
    sessions.delete(refreshToken);
    sessions.delete(session.accessToken);
    return sessionFor(account);
  }

  function revokeSession(accessToken, refreshToken) {
    if (accessToken) {
      const session = sessions.get(accessToken);
      sessions.delete(accessToken);
      if (session?.refreshToken) {
        sessions.delete(session.refreshToken);
      }
    }
    if (refreshToken) {
      const session = sessions.get(refreshToken);
      sessions.delete(refreshToken);
      if (session?.accessToken) {
        sessions.delete(session.accessToken);
      }
    }
  }

  async function setPassword(identity, password) {
    if (typeof password !== "string" || password.length < 12 || password.length > 128) {
      throw new WorkforceError(400, "Choose a password with at least 12 characters.");
    }
    const account = accountForIdentity(identity);
    if (!account) {
      throw new WorkforceError(401, "Please sign in again.");
    }
    const credentials = passwordRecord(password);
    Object.assign(account, {
      passwordSalt: credentials.salt,
      passwordHash: credentials.hash,
      mustChangePassword: false,
    });
    await save();
    return { ...identity, mustChangePassword: false };
  }

  async function listEmployees() {
    const employees = new Map(
      state.directory.map((entry) => [
        entry.employee_id,
        {
          id: entry.employee_id,
          name: entry.employee_name,
          email: entry.email,
          hasAccount: false,
          isEligible: true,
        },
      ]),
    );
    for (const account of state.accounts) {
      const employee = employees.get(account.employeeId) ?? {
        id: account.employeeId,
        name: account.employeeName,
        email: account.email,
        hasAccount: false,
        isEligible: false,
      };
      employee.hasAccount = true;
      employee.email = account.email;
      employees.set(account.employeeId, employee);
    }
    return [...employees.values()].sort((first, second) => first.name.localeCompare(second.name));
  }

  async function addEmployeeToDirectory(name, email) {
    if (typeof name !== "string" || name.trim().length === 0 || name.trim().length > 100) {
      throw new WorkforceError(400, "Enter an employee name (up to 100 characters).");
    }
    const normalizedEmail = validateEmail(email);
    if (findAccount(normalizedEmail) || state.directory.some((entry) => entry.email === normalizedEmail)) {
      throw new WorkforceError(409, "That work email is already assigned to an employee.");
    }
    const entry = {
      employee_id: crypto.randomUUID(),
      company_id: COMPANY_ID,
      company_name: COMPANY_NAME,
      employee_name: name.trim(),
      email: normalizedEmail,
      created_at: now().toISOString(),
    };
    state.directory.push(entry);
    await save();
    return { employeeId: entry.employee_id, name: entry.employee_name, email: normalizedEmail };
  }

  async function setEmployeeDirectoryEmail(employeeId, email) {
    const normalizedEmail = validateEmail(email);
    if (normalizedEmail === state.manager.email) {
      throw new WorkforceError(409, "A manager email cannot be assigned to an employee.");
    }
    const entry = state.directory.find((candidate) => candidate.employee_id === employeeId);
    if (!entry) {
      throw new WorkforceError(404, "Choose an employee from the company directory.");
    }
    if (
      state.accounts.some(
        (account) => account.employeeId !== employeeId && account.email === normalizedEmail,
      ) ||
      state.directory.some(
        (candidate) =>
          candidate.employee_id !== employeeId && candidate.email === normalizedEmail,
      )
    ) {
      throw new WorkforceError(409, "That work email is already assigned to an employee.");
    }
    if (state.accounts.some((account) => account.employeeId === employeeId)) {
      throw new WorkforceError(409, "This employee already has an account.");
    }
    entry.email = normalizedEmail;
    await save();
    return { employeeId, email: normalizedEmail };
  }

  async function listTimeEntries(identity, managerOnly = false) {
    return state.entries
      .filter(
        (entry) =>
          entry.company_id === identity.companyId &&
          (managerOnly
            ? entry.status === "pending"
            : entry.employee_id === identity.employeeId),
      )
      .sort((first, second) => Date.parse(second.clock_in) - Date.parse(first.clock_in))
      .slice(0, 100)
      .map((entry) => ({ ...clone(entry), worked_minutes: calculateWorkedMinutes(entry) }));
  }

  async function clockAction(identity, action) {
    const timestamp = now().toISOString();
    const active = activeEntry(identity);
    if (action === "clock-in") {
      if (active) {
        throw new WorkforceError(409, "You already have an active shift.");
      }
      const entry = {
        id: crypto.randomUUID(),
        company_id: identity.companyId,
        employee_id: identity.employeeId,
        employee_name: identity.employeeName,
        clock_in: timestamp,
        clock_out: null,
        current_break_started_at: null,
        breaks: [],
        status: "active",
        submitted_at: null,
        manager_note: null,
        reviewed_by: null,
        reviewed_at: null,
        previous_revisions: [],
        created_at: timestamp,
      };
      state.entries.push(entry);
      await save();
      return clone(entry);
    }
    if (!active) {
      throw new WorkforceError(409, "There is no active shift to update.");
    }
    if (action === "break-start") {
      if (active.status !== "active") {
        throw new WorkforceError(409, "Your break has already started.");
      }
      active.status = "on_break";
      active.current_break_started_at = timestamp;
    } else if (action === "break-end") {
      if (active.status !== "on_break" || !active.current_break_started_at) {
        throw new WorkforceError(409, "Start a break before ending it.");
      }
      active.status = "active";
      active.breaks.push({ start: active.current_break_started_at, end: timestamp });
      active.current_break_started_at = null;
    } else if (action === "clock-out") {
      if (active.status === "on_break") {
        throw new WorkforceError(409, "End your break before ending the shift.");
      }
      active.status = "pending";
      active.clock_out = timestamp;
      active.submitted_at = timestamp;
    } else {
      throw new WorkforceError(400, "Unknown time-clock action.");
    }
    await save();
    return clone(active);
  }

  async function reviewTimeEntry(identity, entryId, decision, note) {
    if (!/^[0-9a-f-]{36}$/i.test(entryId)) {
      throw new WorkforceError(400, "Invalid timesheet identifier.");
    }
    if (decision !== "approved" && decision !== "rejected") {
      throw new WorkforceError(400, "Choose approve or reject.");
    }
    const normalizedNote = typeof note === "string" ? note.trim() : "";
    if (decision === "rejected" && !normalizedNote) {
      throw new WorkforceError(400, "Add a note when rejecting a timesheet.");
    }
    if (normalizedNote.length > 500) {
      throw new WorkforceError(400, "Review notes must be 500 characters or fewer.");
    }
    const entry = state.entries.find(
      (candidate) =>
        candidate.id === entryId &&
        candidate.company_id === identity.companyId &&
        candidate.status === "pending",
    );
    if (!entry) {
      throw new WorkforceError(409, "This timesheet is no longer waiting for approval.");
    }
    entry.status = decision;
    entry.manager_note = normalizedNote;
    entry.reviewed_by = identity.id;
    entry.reviewed_at = now().toISOString();
    await save();
    return clone(entry);
  }

  async function resubmitTimeEntry(identity, entryId, correction) {
    if (
      !/^[0-9a-f-]{36}$/i.test(entryId) ||
      typeof correction !== "object" ||
      correction === null ||
      typeof correction.clockIn !== "string" ||
      typeof correction.clockOut !== "string" ||
      !Array.isArray(correction.breaks) ||
      correction.breaks.length > 20
    ) {
      throw new WorkforceError(400, "Provide valid shift and break times.");
    }
    const clockIn = Date.parse(correction.clockIn);
    const clockOut = Date.parse(correction.clockOut);
    if (!Number.isFinite(clockIn) || !Number.isFinite(clockOut) || clockOut <= clockIn) {
      throw new WorkforceError(400, "Clock-out must be later than clock-in.");
    }
    const breaks = correction.breaks
      .map((pause) => {
        if (typeof pause?.start !== "string" || typeof pause?.end !== "string") {
          throw new WorkforceError(400, "Provide a start and end time for every break.");
        }
        const start = Date.parse(pause.start);
        const end = Date.parse(pause.end);
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || start < clockIn || end > clockOut) {
          throw new WorkforceError(400, "Break times must fall within the shift.");
        }
        return { start: new Date(start).toISOString(), end: new Date(end).toISOString() };
      })
      .sort((first, second) => Date.parse(first.start) - Date.parse(second.start));
    for (let index = 1; index < breaks.length; index += 1) {
      if (Date.parse(breaks[index].start) < Date.parse(breaks[index - 1].end)) {
        throw new WorkforceError(400, "Break periods cannot overlap.");
      }
    }

    const entry = state.entries.find(
      (candidate) =>
        candidate.id === entryId &&
        candidate.company_id === identity.companyId &&
        candidate.employee_id === identity.employeeId &&
        candidate.status === "rejected",
    );
    if (!entry) {
      throw new WorkforceError(409, "That timesheet cannot be resubmitted.");
    }
    entry.previous_revisions.push({
      clock_in: entry.clock_in,
      clock_out: entry.clock_out,
      breaks: clone(entry.breaks),
      manager_note: entry.manager_note,
      reviewed_at: entry.reviewed_at,
      reviewed_by: entry.reviewed_by,
      submitted_at: entry.submitted_at,
    });
    entry.clock_in = new Date(clockIn).toISOString();
    entry.clock_out = new Date(clockOut).toISOString();
    entry.breaks = breaks;
    entry.status = "pending";
    entry.submitted_at = now().toISOString();
    entry.manager_note = null;
    entry.reviewed_by = null;
    entry.reviewed_at = null;
    await save();
    return clone(entry);
  }

  return {
    addEmployeeToDirectory,
    authenticate,
    initialize,
    isConfigured: true,
    isLocal: true,
    storageKind: dataStorage.kind || "custom",
    listEmployees,
    listTimeEntries,
    mode: "local",
    refreshSession,
    registerEmployee,
    resubmitTimeEntry,
    revokeSession,
    reviewTimeEntry,
    setEmployeeDirectoryEmail,
    setPassword,
    signIn,
    clockAction,
  };
}

module.exports = {
  DEMO_EMPLOYEE_EMAIL,
  DEMO_EMPLOYEE_PASSWORD,
  DEMO_MANAGER_EMAIL,
  DEMO_MANAGER_PASSWORD,
  createWorkforceLocalService,
};
