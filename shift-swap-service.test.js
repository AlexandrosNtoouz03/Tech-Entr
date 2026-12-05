"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { ShiftSwapService } = require("./shift-swap-service");

const ids = {
  thomas: "employee-thomas-watson",
  ava: "demo-mukaka-employee-01",
  mila: "demo-mukaka-employee-03",
};

function futureDate() {
  return new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function makeShifts(date, firstRole = "Front of house", secondRole = "Front of house") {
  const secondEmployee = secondRole === "Barista" ? ids.ava : ids.mila;
  const secondEmployeeName =
    secondEmployee === ids.ava ? "Ava Bennett" : "Mila van Dijk";
  return [
    {
      shiftId: "shift-first",
      employeeId: ids.thomas,
      employeeName: "Thomas Watson",
      role: firstRole,
      date,
      startTime: "08:00",
      endTime: "12:00",
    },
    {
      shiftId: "shift-second",
      employeeId: secondEmployee,
      employeeName: secondEmployeeName,
      role: secondRole,
      date,
      startTime: "14:00",
      endTime: "18:00",
    },
  ];
}

function allowAutomaticSwaps(service, employeeIds) {
  const permissions = service.getPermissions();
  employeeIds.forEach((employeeId) => {
    permissions[employeeId] = false;
  });
  service.setPermissions(permissions);
}

test("completes a role-compatible swap only after the coworker accepts when both are pre-authorized", () => {
  const service = new ShiftSwapService(makeShifts(futureDate()));
  allowAutomaticSwaps(service, [ids.thomas, ids.mila]);
  const request = service.create({
    requesterEmployeeId: ids.thomas,
    requesterShiftId: "shift-first",
    counterpartyShiftId: "shift-second",
  });

  assert.equal(request.status, "pending-counterparty");
  assert.equal(request.roleCheck.passed, true);
  assert.equal(service.schedule[0].employeeId, ids.thomas);

  const completed = service.respond({
    swapId: request.id,
    employeeId: ids.mila,
    decision: "accept",
  });

  assert.equal(completed.status, "approved");
  assert.equal(completed.events.at(-1).roleCheckOverridden, false);
  assert.equal(service.schedule[0].employeeId, ids.mila);
  assert.equal(service.schedule[1].employeeId, ids.thomas);
});

test("requires manager approval when either employee is not pre-authorized", () => {
  const service = new ShiftSwapService(makeShifts(futureDate()));
  const request = service.create({
    requesterEmployeeId: ids.thomas,
    requesterShiftId: "shift-first",
    counterpartyShiftId: "shift-second",
  });
  const accepted = service.respond({
    swapId: request.id,
    employeeId: ids.mila,
    decision: "accept",
  });

  assert.equal(accepted.status, "pending-manager");
  assert.equal(service.schedule[0].employeeId, ids.thomas);
});

test("logs and requires an explicit manager override for a failed role check", () => {
  const service = new ShiftSwapService(
    makeShifts(futureDate(), "Front of house", "Barista"),
  );
  allowAutomaticSwaps(service, [ids.thomas, ids.ava]);
  const request = service.create({
    requesterEmployeeId: ids.thomas,
    requesterShiftId: "shift-first",
    counterpartyShiftId: "shift-second",
  });
  const accepted = service.respond({
    swapId: request.id,
    employeeId: ids.ava,
    decision: "accept",
  });

  assert.equal(accepted.status, "pending-manager");
  assert.equal(accepted.roleCheck.passed, false);
  assert.throws(
    () => service.decide({ swapId: request.id, decision: "approve" }),
    /explicitly override/,
  );

  const approved = service.decide({
    swapId: request.id,
    decision: "approve",
    roleCheckOverride: true,
  });
  assert.equal(approved.status, "approved");
  assert.equal(approved.roleCheckOverridden, true);
  assert.equal(approved.events.at(-1).roleCheckPassed, false);
  assert.equal(approved.events.at(-1).roleCheckOverridden, true);
});

test("does not allow a swap that creates an overlapping shift", () => {
  const schedule = makeShifts(futureDate());
  schedule.push({
    shiftId: "shift-overlap",
    employeeId: ids.mila,
    employeeName: "Mila van Dijk",
    role: "Front of house",
    date: schedule[0].date,
    startTime: "09:00",
    endTime: "11:00",
  });
  const service = new ShiftSwapService(schedule);

  assert.throws(
    () =>
      service.create({
        requesterEmployeeId: ids.thomas,
        requesterShiftId: "shift-first",
        counterpartyShiftId: "shift-second",
      }),
    /overlap another scheduled shift/,
  );
});

test("does not allow same-day shifts to be exchanged", () => {
  const service = new ShiftSwapService(
    makeShifts(new Date().toISOString().slice(0, 10)),
  );

  assert.throws(
    () =>
      service.create({
        requesterEmployeeId: ids.thomas,
        requesterShiftId: "shift-first",
        counterpartyShiftId: "shift-second",
      }),
    /Only future scheduled shifts can be exchanged/,
  );
});
