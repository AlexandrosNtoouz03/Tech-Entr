"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createWorkforceLocalService } = require("./workforce-local-service");

test("local MVP sign-in, directory registration, approval, and data persistence work without Supabase", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "fieldwork-local-test-"));
  const dataFile = path.join(directory, "workforce.json");
  let timestamp = new Date("2026-11-24T09:00:00.000Z");
  const serviceOptions = {
    dataFile,
    now: () => timestamp,
  };
  try {
    const service = createWorkforceLocalService(serviceOptions);
    await service.initialize();

    const managerSession = await service.signIn("manager", "123");
    assert.equal((await service.signIn("employee", "123")).identity.role, "employee");
    assert.equal(managerSession.identity.role, "manager");
    const manager = await service.authenticate(managerSession.tokens.access_token);

    const unlistedRegistration = await service.registerEmployee(
      "unknown@fieldwork.test",
      "a-strong-password",
    );
    assert.equal(unlistedRegistration.registered, false);
    await service.addEmployeeToDirectory("Local Test Employee", "worker@fieldwork.test");
    const registration = await service.registerEmployee(
      "worker@fieldwork.test",
      "a-strong-password",
    );
    assert.equal(registration.registered, true);

    const employeeSession = await service.signIn("worker@fieldwork.test", "a-strong-password");
    const employee = await service.authenticate(employeeSession.tokens.access_token);
    assert.equal(employee.role, "employee");
    assert.equal(employee.employeeName, "Local Test Employee");

    await service.clockAction(employee, "clock-in");
    timestamp = new Date("2026-11-24T17:00:00.000Z");
    await service.clockAction(employee, "clock-out");
    const pending = await service.listTimeEntries(manager, true);
    assert.equal(pending.length, 1);
    assert.equal(pending[0].worked_minutes, 480);
    await service.reviewTimeEntry(manager, pending[0].id, "approved", "");

    const restartedService = createWorkforceLocalService(serviceOptions);
    await restartedService.initialize();
    const restartedSession = await restartedService.signIn(
      "worker@fieldwork.test",
      "a-strong-password",
    );
    const restartedEmployee = await restartedService.authenticate(
      restartedSession.tokens.access_token,
    );
    const history = await restartedService.listTimeEntries(restartedEmployee);
    assert.equal(history[0].status, "approved");

    const savedData = await fs.readFile(dataFile, "utf8");
    assert.equal(savedData.includes("a-strong-password"), false);
    assert.equal(savedData.includes('"123"'), false);
    assert.equal(/"password"\s*:/.test(savedData), false);
    assert.match(savedData, /passwordHash/);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("the existing local demo employee is migrated to the timetable roster without losing shifts", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "fieldwork-local-migration-"));
  const dataFile = path.join(directory, "workforce.json");
  const serviceOptions = { dataFile };
  try {
    const initialService = createWorkforceLocalService(serviceOptions);
    await initialService.initialize();
    const savedState = JSON.parse(await fs.readFile(dataFile, "utf8"));
    const employee = savedState.directory[0];
    const previousEmployeeId = employee.employee_id;
    const legacyEmployeeId = crypto.randomUUID();
    employee.employee_id = legacyEmployeeId;
    employee.employee_name = "Demo Employee";
    const account = savedState.accounts.find((entry) => entry.employeeId === previousEmployeeId);
    account.id = legacyEmployeeId;
    account.employeeId = legacyEmployeeId;
    account.employeeName = "Demo Employee";
    savedState.entries.push({
      id: crypto.randomUUID(),
      company_id: employee.company_id,
      employee_id: legacyEmployeeId,
      employee_name: "Demo Employee",
      clock_in: "2026-11-24T09:00:00.000Z",
      clock_out: "2026-11-24T17:00:00.000Z",
      breaks: [],
      status: "approved",
    });
    await fs.writeFile(dataFile, JSON.stringify(savedState), "utf8");

    const restartedService = createWorkforceLocalService(serviceOptions);
    await restartedService.initialize();
    const session = await restartedService.signIn(
      "employee@fieldwork.test",
      "123",
    );
    assert.equal(session.identity.employeeId, "employee-thomas-watson");
    assert.equal(session.identity.employeeName, "Thomas Watson");
    const entries = await restartedService.listTimeEntries(session.identity);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].employee_id, "employee-thomas-watson");
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
