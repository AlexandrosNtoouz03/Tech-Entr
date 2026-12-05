"use strict";

const crypto = require("node:crypto");
const { COMPANY_ID, COMPANY_NAME } = require("./scheduler");
const { employees } = require("./employee-catalog");
const employeeNames = new Map(employees.map((employee) => [employee.id, employee.name]));

class WorkforceError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function calculateWorkedMinutes(entry) {
  if (!entry || typeof entry.clock_in !== "string" || typeof entry.clock_out !== "string") {
    return null;
  }
  const shiftStart = Date.parse(entry.clock_in);
  const shiftEnd = Date.parse(entry.clock_out);
  if (!Number.isFinite(shiftStart) || !Number.isFinite(shiftEnd) || shiftEnd < shiftStart) {
    return null;
  }
  const breakMilliseconds = (Array.isArray(entry.breaks) ? entry.breaks : []).reduce(
    (total, pause) => {
      const start = Date.parse(pause.start);
      const end = Date.parse(pause.end);
      return Number.isFinite(start) && Number.isFinite(end) && end >= start
        ? total + end - start
        : total;
    },
    0,
  );
  return Math.max(0, Math.floor((shiftEnd - shiftStart - breakMilliseconds) / 60000));
}

function createWorkforceService({
  supabaseUrl = process.env.SUPABASE_URL,
  anonKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY,
  serviceRoleKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
  managerEmails = process.env.MANAGER_EMAILS ?? "",
  initialManagerEmail = process.env.INITIAL_MANAGER_EMAIL ?? "",
  fetchImpl = fetch,
  now = () => new Date(),
} = {}) {
  const baseUrl = typeof supabaseUrl === "string" ? supabaseUrl.replace(/\/+$/, "") : "";
  const configured = Boolean(baseUrl && anonKey && serviceRoleKey);
  const managers = new Set(
    [...managerEmails.split(","), initialManagerEmail]
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );

  function requireConfiguration() {
    if (!configured) {
      throw new WorkforceError(
        503,
        "Employee accounts are not configured. Set the Supabase environment variables.",
      );
    }
  }

  async function parseResponse(response, failureMessage) {
    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      if (response.ok) {
        return null;
      }
      throw new WorkforceError(response.status, failureMessage);
    }
    if (!response.ok) {
      const message =
        typeof payload?.msg === "string"
          ? payload.msg
          : typeof payload?.message === "string"
            ? payload.message
            : typeof payload?.error_description === "string"
              ? payload.error_description
              : failureMessage;
      const error = new WorkforceError(response.status >= 500 ? 502 : response.status, message);
      if (typeof payload?.code === "string") {
        error.code = payload.code;
      }
      throw error;
    }
    return payload;
  }

  async function authRequest(path, { key = anonKey, token, method = "GET", body } = {}) {
    requireConfiguration();
    const headers = { apikey: key, Accept: "application/json" };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    } else if (key === serviceRoleKey && !serviceRoleKey.startsWith("sb_secret_")) {
      headers.Authorization = `Bearer ${serviceRoleKey}`;
    }
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const response = await fetchImpl(`${baseUrl}/auth/v1/${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return parseResponse(response, "The sign-in provider could not complete the request.");
  }

  async function databaseRequest(path, { method = "GET", body, prefer = "return=representation" } = {}) {
    requireConfiguration();
    const headers = {
      apikey: serviceRoleKey,
      Accept: "application/json",
      Prefer: prefer,
    };
    if (!serviceRoleKey.startsWith("sb_secret_")) {
      headers.Authorization = `Bearer ${serviceRoleKey}`;
    }
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const response = await fetchImpl(`${baseUrl}/rest/v1/${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return parseResponse(response, "The workforce database could not complete the request.");
  }

  async function getIdentity(accessToken) {
    const user = await authRequest("user", { token: accessToken });
    if (!user || typeof user.id !== "string" || typeof user.email !== "string") {
      throw new WorkforceError(401, "Please sign in again.");
    }
    const email = user.email.toLowerCase();
    if (managers.has(email)) {
      return {
        id: user.id,
        email,
        role: "manager",
        companyId: COMPANY_ID,
        companyName: COMPANY_NAME,
        mustChangePassword: false,
      };
    }

    const accountQuery = new URLSearchParams({
      select: "employee_id,company_id,company_name,employee_name,must_change_password",
      auth_user_id: `eq.${user.id}`,
      limit: "1",
    });
    const accounts = await databaseRequest(`employee_accounts?${accountQuery}`);
    let account = Array.isArray(accounts) ? accounts[0] : null;
    if (!account) {
      if (!user.email_confirmed_at && !user.confirmed_at) {
        throw new WorkforceError(403, "Confirm your work email before signing in.");
      }

      const directoryQuery = new URLSearchParams({
        select: "employee_id,company_id,company_name,employee_name,email",
        email: `eq.${email}`,
        company_id: `eq.${COMPANY_ID}`,
        limit: "1",
      });
      const directoryEntries = await databaseRequest(`employee_directory?${directoryQuery}`);
      const directoryEntry = Array.isArray(directoryEntries) ? directoryEntries[0] : null;
      if (!directoryEntry) {
        throw new WorkforceError(403, "This login is not linked to an employee account.");
      }

      try {
        const linkedAccounts = await databaseRequest("employee_accounts", {
          method: "POST",
          body: {
            employee_id: directoryEntry.employee_id,
            company_id: directoryEntry.company_id,
            company_name: directoryEntry.company_name,
            employee_name: directoryEntry.employee_name,
            auth_user_id: user.id,
            email,
            must_change_password: false,
          },
        });
        account = Array.isArray(linkedAccounts) ? linkedAccounts[0] : null;
      } catch (error) {
        const linkedAccountQuery = new URLSearchParams({
          select: "employee_id,company_id,company_name,employee_name,must_change_password",
          auth_user_id: `eq.${user.id}`,
          limit: "1",
        });
        const linkedAccounts = await databaseRequest(`employee_accounts?${linkedAccountQuery}`);
        account = Array.isArray(linkedAccounts) ? linkedAccounts[0] : null;
        if (!account) {
          throw error;
        }
      }
      if (!account) {
        throw new WorkforceError(502, "The employee account could not be linked.");
      }
    }
    return {
      id: user.id,
      email,
      role: "employee",
      employeeId: account.employee_id,
      employeeName:
        account.employee_name || employeeNames.get(account.employee_id) || account.employee_id,
      companyId: account.company_id,
      companyName: account.company_name,
      mustChangePassword: account.must_change_password === true,
    };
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
      throw new WorkforceError(400, "Enter your work email and password.");
    }
    const tokens = await authRequest("token?grant_type=password", {
      method: "POST",
      body: { email: email.trim().toLowerCase(), password },
    });
    const identity = await getIdentity(tokens.access_token);
    return { tokens, identity };
  }

  async function registerEmployee(email, password) {
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      email.length > 254
    ) {
      throw new WorkforceError(400, "Enter a valid work email address.");
    }
    if (password.length < 12 || password.length > 128) {
      throw new WorkforceError(400, "Choose a password with at least 12 characters.");
    }

    const normalizedEmail = email.trim().toLowerCase();
    const directoryQuery = new URLSearchParams({
      select: "employee_id",
      email: `eq.${normalizedEmail}`,
      company_id: `eq.${COMPANY_ID}`,
      limit: "1",
    });
    const directoryEntries = await databaseRequest(`employee_directory?${directoryQuery}`);
    if (!Array.isArray(directoryEntries) || directoryEntries.length === 0) {
      return;
    }

    try {
      const signup = await authRequest("signup", {
        method: "POST",
        body: { email: normalizedEmail, password },
      });
      const accessToken = signup?.access_token ?? signup?.session?.access_token;
      if (typeof accessToken === "string") {
        const user = signup.user ?? (await authRequest("user", { token: accessToken }));
        if (typeof user?.id !== "string") {
          throw new WorkforceError(
            502,
            "Supabase returned an unverified session that could not be safely removed.",
          );
        }
        await authRequest(`admin/users/${encodeURIComponent(user.id)}`, {
          key: serviceRoleKey,
          method: "DELETE",
        });
        throw new WorkforceError(
          503,
          "Enable email confirmation in Supabase Auth before employees register.",
        );
      }
    } catch (error) {
      if (error instanceof WorkforceError && error.statusCode === 503) {
        throw error;
      }
      const isExistingUser =
        error instanceof WorkforceError &&
        (error.code === "user_already_exists" ||
          /already registered|already exists/i.test(error.message));
      if (!isExistingUser) {
        throw error;
      }
    }
  }

  async function ensureInitialManager(email, password) {
    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      throw new WorkforceError(500, "Both initial manager environment variables must be set.");
    }
    const normalizedEmail = email.trim().toLowerCase();
    try {
      await authRequest("admin/users", {
        key: serviceRoleKey,
        method: "POST",
        body: { email: normalizedEmail, password, email_confirm: true },
      });
      return true;
    } catch (error) {
      const isExistingManager =
        error instanceof WorkforceError &&
        (error.code === "email_exists" ||
          /already(?: been)? registered|already exists/i.test(error.message));
      if (isExistingManager) {
        return false;
      }
      throw error;
    }
  }

  async function refreshSession(refreshToken) {
    if (typeof refreshToken !== "string" || refreshToken.length === 0) {
      throw new WorkforceError(401, "Please sign in again.");
    }
    const tokens = await authRequest("token?grant_type=refresh_token", {
      method: "POST",
      body: { refresh_token: refreshToken },
    });
    const identity = await getIdentity(tokens.access_token);
    return { tokens, identity };
  }

  async function authenticate(accessToken) {
    if (typeof accessToken !== "string" || accessToken.length === 0) {
      throw new WorkforceError(401, "Please sign in.");
    }
    return getIdentity(accessToken);
  }

  async function listEmployees() {
    const accountQuery = new URLSearchParams({
      select: "employee_id,employee_name,email",
      company_id: `eq.${COMPANY_ID}`,
    });
    const directoryQuery = new URLSearchParams({
      select: "employee_id,employee_name,email",
      company_id: `eq.${COMPANY_ID}`,
    });
    const [linkedAccounts, directoryEntries] = await Promise.all([
      databaseRequest(`employee_accounts?${accountQuery}`),
      databaseRequest(`employee_directory?${directoryQuery}`),
    ]);
    const roster = new Map();
    for (const entry of Array.isArray(directoryEntries) ? directoryEntries : []) {
      const employee = roster.get(entry.employee_id) ?? {
        id: entry.employee_id,
        name: entry.employee_name || employeeNames.get(entry.employee_id) || entry.employee_id,
        email: "",
        hasAccount: false,
        isEligible: false,
      };
      employee.name = entry.employee_name || employee.name;
      employee.email = entry.email;
      employee.isEligible = true;
      roster.set(employee.id, employee);
    }
    for (const account of Array.isArray(linkedAccounts) ? linkedAccounts : []) {
      const employee = roster.get(account.employee_id) ?? {
        id: account.employee_id,
        name:
          account.employee_name ||
          employeeNames.get(account.employee_id) ||
          account.employee_id,
        email: "",
        hasAccount: false,
        isEligible: false,
      };
      employee.name = account.employee_name || employee.name;
      employee.email = account.email;
      employee.hasAccount = true;
      roster.set(employee.id, employee);
    }
    return [...roster.values()].sort((first, second) => first.name.localeCompare(second.name));
  }

  async function addEmployeeToDirectory(name, email) {
    if (typeof name !== "string" || name.trim().length === 0 || name.trim().length > 100) {
      throw new WorkforceError(400, "Enter an employee name (up to 100 characters).");
    }
    if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.length > 254) {
      throw new WorkforceError(400, "Enter a valid employee email address.");
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (managers.has(normalizedEmail)) {
      throw new WorkforceError(409, "A manager email cannot be assigned to an employee.");
    }
    const existingDirectoryQuery = new URLSearchParams({
      select: "employee_id",
      email: `eq.${normalizedEmail}`,
      company_id: `eq.${COMPANY_ID}`,
      limit: "1",
    });
    const existingDirectory = await databaseRequest(`employee_directory?${existingDirectoryQuery}`);
    const existingAccountQuery = new URLSearchParams({
      select: "employee_id",
      email: `eq.${normalizedEmail}`,
      company_id: `eq.${COMPANY_ID}`,
      limit: "1",
    });
    const existingAccount = await databaseRequest(`employee_accounts?${existingAccountQuery}`);
    if (
      (Array.isArray(existingDirectory) && existingDirectory.length > 0) ||
      (Array.isArray(existingAccount) && existingAccount.length > 0)
    ) {
      throw new WorkforceError(409, "That work email is already assigned to an employee.");
    }

    const employee = {
      employee_id: crypto.randomUUID(),
      company_id: COMPANY_ID,
      company_name: COMPANY_NAME,
      employee_name: name.trim(),
      email: normalizedEmail,
    };
    await databaseRequest("employee_directory", { method: "POST", body: employee });
    return { employeeId: employee.employee_id, name: employee.employee_name, email: normalizedEmail };
  }

  async function setEmployeeDirectoryEmail(employeeId, email) {
    if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new WorkforceError(400, "Enter a valid employee email address.");
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (managers.has(normalizedEmail)) {
      throw new WorkforceError(409, "A manager email cannot be assigned to an employee.");
    }

    const existingAccountQuery = new URLSearchParams({
      select: "employee_id",
      employee_id: `eq.${employeeId}`,
      limit: "1",
    });
    const alreadyLinked = await databaseRequest(`employee_accounts?${existingAccountQuery}`);
    if (Array.isArray(alreadyLinked) && alreadyLinked.length > 0) {
      throw new WorkforceError(
        409,
        "This employee already has an account; update it through Supabase Auth.",
      );
    }

    const directoryQuery = new URLSearchParams({
      select: "employee_id,employee_name",
      employee_id: `eq.${employeeId}`,
      company_id: `eq.${COMPANY_ID}`,
    });
    const directoryEntries = await databaseRequest(`employee_directory?${directoryQuery}`);
    const existingDirectory = Array.isArray(directoryEntries) ? directoryEntries[0] : null;
    if (!existingDirectory) {
      throw new WorkforceError(404, "Choose an employee from the company directory.");
    }
    await databaseRequest(`employee_directory?${directoryQuery}`, {
      method: "PATCH",
      body: { email: normalizedEmail, company_name: COMPANY_NAME },
    });
    return { employeeId, email: normalizedEmail };
  }

  async function setPassword(identity, password) {
    if (typeof password !== "string" || password.length < 12 || password.length > 128) {
      throw new WorkforceError(400, "Choose a password with at least 12 characters.");
    }
    await authRequest("user", {
      token: identity.accessToken,
      method: "PUT",
      body: { password },
    });
    if (identity.role === "employee") {
      const query = new URLSearchParams({
        auth_user_id: `eq.${identity.id}`,
        company_id: `eq.${identity.companyId}`,
      });
      await databaseRequest(`employee_accounts?${query}`, {
        method: "PATCH",
        body: { must_change_password: false },
      });
    }
    return { ...identity, mustChangePassword: false };
  }

  async function listTimeEntries(identity, managerOnly = false) {
    const query = new URLSearchParams({
      select: "*",
      company_id: `eq.${identity.companyId}`,
      order: "clock_in.desc",
      limit: "100",
    });
    if (managerOnly) {
      query.set("status", "eq.pending");
    } else {
      query.set("employee_id", `eq.${identity.employeeId}`);
    }
    const entries = await databaseRequest(`time_entries?${query}`);
    return (Array.isArray(entries) ? entries : []).map((entry) => ({
      ...entry,
      worked_minutes: calculateWorkedMinutes(entry),
    }));
  }

  async function findActiveEntry(identity) {
    const query = new URLSearchParams({
      select: "*",
      employee_id: `eq.${identity.employeeId}`,
      company_id: `eq.${identity.companyId}`,
      status: "in.(active,on_break)",
      limit: "1",
    });
    const entries = await databaseRequest(`time_entries?${query}`);
    return Array.isArray(entries) ? entries[0] ?? null : null;
  }

  async function clockAction(identity, action) {
    const stamp = now().toISOString();
    const active = await findActiveEntry(identity);
    if (action === "clock-in") {
      if (active) {
        throw new WorkforceError(409, "You already have an active shift.");
      }
      const rows = await databaseRequest("time_entries", {
        method: "POST",
        body: {
          company_id: identity.companyId,
          employee_id: identity.employeeId,
          employee_name: identity.employeeName,
          clock_in: stamp,
          breaks: [],
          status: "active",
        },
      });
      return Array.isArray(rows) ? rows[0] : rows;
    }
    if (!active) {
      throw new WorkforceError(409, "There is no active shift to update.");
    }

    let patch;
    if (action === "break-start") {
      if (active.status !== "active") {
        throw new WorkforceError(409, "Your break has already started.");
      }
      patch = { status: "on_break", current_break_started_at: stamp };
    } else if (action === "break-end") {
      if (active.status !== "on_break" || !active.current_break_started_at) {
        throw new WorkforceError(409, "Start a break before ending it.");
      }
      patch = {
        status: "active",
        current_break_started_at: null,
        breaks: [
          ...(Array.isArray(active.breaks) ? active.breaks : []),
          { start: active.current_break_started_at, end: stamp },
        ],
      };
    } else if (action === "clock-out") {
      if (active.status === "on_break") {
        throw new WorkforceError(409, "End your break before ending the shift.");
      }
      patch = { status: "pending", clock_out: stamp, submitted_at: stamp };
    } else {
      throw new WorkforceError(400, "Unknown time-clock action.");
    }

    const query = new URLSearchParams({
      id: `eq.${active.id}`,
      employee_id: `eq.${identity.employeeId}`,
      company_id: `eq.${identity.companyId}`,
      status: `eq.${active.status}`,
    });
    const rows = await databaseRequest(`time_entries?${query}`, {
      method: "PATCH",
      body: patch,
    });
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new WorkforceError(409, "The shift changed before this action could be saved. Refresh and try again.");
    }
    return rows[0];
  }

  async function reviewTimeEntry(identity, entryId, decision, note) {
    if (!/^[0-9a-f-]{36}$/i.test(entryId)) {
      throw new WorkforceError(400, "Invalid timesheet identifier.");
    }
    if (decision !== "approved" && decision !== "rejected") {
      throw new WorkforceError(400, "Choose approve or reject.");
    }
    const normalizedNote = typeof note === "string" ? note.trim() : "";
    if (decision === "rejected" && normalizedNote.length === 0) {
      throw new WorkforceError(400, "Add a note when rejecting a timesheet.");
    }
    if (normalizedNote.length > 500) {
      throw new WorkforceError(400, "Review notes must be 500 characters or fewer.");
    }
    const query = new URLSearchParams({
      id: `eq.${entryId}`,
      company_id: `eq.${identity.companyId}`,
      status: "eq.pending",
    });
    const rows = await databaseRequest(`time_entries?${query}`, {
      method: "PATCH",
      body: {
        status: decision,
        manager_note: normalizedNote,
        reviewed_by: identity.id,
        reviewed_at: now().toISOString(),
      },
    });
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new WorkforceError(409, "This timesheet is no longer waiting for approval.");
    }
    return rows[0];
  }

  async function resubmitTimeEntry(identity, entryId, correction) {
    if (!/^[0-9a-f-]{36}$/i.test(entryId)) {
      throw new WorkforceError(400, "Invalid timesheet identifier.");
    }
    if (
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
    const correctedBreaks = correction.breaks.map((pause) => {
      if (typeof pause?.start !== "string" || typeof pause?.end !== "string") {
        throw new WorkforceError(400, "Provide a start and end time for every break.");
      }
      const start = Date.parse(pause.start);
      const end = Date.parse(pause.end);
      if (
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        end <= start ||
        start < clockIn ||
        end > clockOut
      ) {
        throw new WorkforceError(400, "Break times must fall within the shift.");
      }
      return { start: new Date(start).toISOString(), end: new Date(end).toISOString() };
    }).sort((first, second) => Date.parse(first.start) - Date.parse(second.start));
    for (let index = 1; index < correctedBreaks.length; index += 1) {
      if (Date.parse(correctedBreaks[index].start) < Date.parse(correctedBreaks[index - 1].end)) {
        throw new WorkforceError(400, "Break periods cannot overlap.");
      }
    }
    const query = new URLSearchParams({
      select: "*",
      id: `eq.${entryId}`,
      company_id: `eq.${identity.companyId}`,
      employee_id: `eq.${identity.employeeId}`,
      status: "eq.rejected",
    });
    const rejectedRows = await databaseRequest(`time_entries?${query}`);
    const rejectedEntry = Array.isArray(rejectedRows) ? rejectedRows[0] : null;
    if (!rejectedEntry) {
      throw new WorkforceError(409, "That timesheet cannot be resubmitted.");
    }
    const revision = {
      clock_in: rejectedEntry.clock_in,
      clock_out: rejectedEntry.clock_out,
      breaks: rejectedEntry.breaks,
      manager_note: rejectedEntry.manager_note,
      reviewed_at: rejectedEntry.reviewed_at,
      reviewed_by: rejectedEntry.reviewed_by,
      submitted_at: rejectedEntry.submitted_at,
    };
    const patchQuery = new URLSearchParams({
      id: `eq.${entryId}`,
      company_id: `eq.${identity.companyId}`,
      employee_id: `eq.${identity.employeeId}`,
      status: "eq.rejected",
    });
    const rows = await databaseRequest(`time_entries?${patchQuery}`, {
      method: "PATCH",
      body: {
        clock_in: new Date(clockIn).toISOString(),
        clock_out: new Date(clockOut).toISOString(),
        breaks: correctedBreaks,
        status: "pending",
        submitted_at: now().toISOString(),
        manager_note: null,
        reviewed_by: null,
        reviewed_at: null,
        previous_revisions: [
          ...(Array.isArray(rejectedEntry.previous_revisions) ? rejectedEntry.previous_revisions : []),
          revision,
        ],
      },
    });
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new WorkforceError(409, "That timesheet cannot be resubmitted.");
    }
    return rows[0];
  }

  return {
    addEmployeeToDirectory,
    authenticate,
    calculateWorkedMinutes,
    clockAction,
    ensureInitialManager,
    isConfigured: configured,
    listEmployees,
    listTimeEntries,
    registerEmployee,
    refreshSession,
    resubmitTimeEntry,
    reviewTimeEntry,
    setEmployeeDirectoryEmail,
    setPassword,
    signIn,
  };
}

module.exports = { WorkforceError, calculateWorkedMinutes, createWorkforceService };
