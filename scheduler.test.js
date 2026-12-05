"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { DEMO_EMPLOYEES, generateSchedule } = require("./scheduler");

test("generates role-eligible shifts across the requested week", () => {
  const result = generateSchedule({
    startDate: "2026-10-01",
    endDate: "2026-10-07",
  });

  assert.equal(result.shifts.length, 7);
  assert.equal(result.unfilled.length, 0);
  assert.deepEqual(
    result.shifts.map((shift) => shift.date),
    [
      "2026-10-01",
      "2026-10-02",
      "2026-10-03",
      "2026-10-04",
      "2026-10-05",
      "2026-10-06",
      "2026-10-07",
    ],
  );
  for (const shift of result.shifts) {
    const employee = DEMO_EMPLOYEES.find((entry) => entry.id === shift.employeeId);
    assert.ok(employee.roles.includes(shift.role));
  }
});

test("respects partial unavailability and uses another eligible employee", () => {
  const result = generateSchedule({
    startDate: "2026-10-01",
    endDate: "2026-10-02",
    availability: [
      {
        employeeId: "employee-thomas-watson",
        date: "2026-10-01",
        allDay: true,
        startTime: "",
        endTime: "",
      },
      {
        employeeId: "demo-mukaka-employee-02",
        date: "2026-10-02",
        allDay: false,
        startTime: "17:00",
        endTime: "20:00",
      },
    ],
  });

  assert.equal(
    result.shifts.some(
      (shift) =>
        shift.employeeId === "employee-thomas-watson" && shift.date === "2026-10-01",
    ),
    false,
  );
  assert.equal(
    result.shifts.find(
      (shift) => shift.role === "Counter assistant" && shift.date === "2026-10-02",
    ).employeeId,
    "employee-thomas-watson",
  );
});

test("reports a shift as unfilled when no qualified employee is available", () => {
  const result = generateSchedule({
    startDate: "2026-10-01",
    endDate: "2026-10-01",
    availability: [
      {
        employeeId: "employee-thomas-watson",
        date: "2026-10-01",
        allDay: true,
        startTime: "",
        endTime: "",
      },
      {
        employeeId: "demo-mukaka-employee-03",
        date: "2026-10-01",
        allDay: true,
        startTime: "",
        endTime: "",
      },
    ],
  });

  assert.equal(result.shifts.length, 0);
  assert.equal(result.unfilled.length, 1);
  assert.equal(result.unfilled[0].role, "Front of house");
});

test("uses saved role and name overrides", () => {
  const result = generateSchedule({
    startDate: "2026-10-03",
    endDate: "2026-10-03",
    roleAssignments: { "demo-mukaka-employee-06": ["Barista"] },
    employeeNames: { "demo-mukaka-employee-06": "Oliver Janssen" },
    availability: [
      {
        employeeId: "demo-mukaka-employee-01",
        date: "2026-10-03",
        allDay: true,
        startTime: "",
        endTime: "",
      },
    ],
  });

  assert.equal(result.shifts.length, 1);
  assert.equal(result.shifts[0].employeeId, "demo-mukaka-employee-06");
  assert.equal(result.shifts[0].employeeName, "Oliver Janssen");
});

test("prioritizes a highly ranked group of three on a date with additional staffing slots", () => {
  const result = generateSchedule({
    startDate: "2026-10-01",
    endDate: "2026-10-01",
    staffingSlots: [
      {
        dayOffset: 0,
        role: "Counter assistant",
        startTime: "16:00",
        endTime: "21:30",
      },
    ],
    teamworkPreferences: [
      {
        employeeIds: [
          "employee-thomas-watson",
          "demo-mukaka-employee-02",
          "demo-mukaka-employee-03",
        ],
        priority: 1,
      },
    ],
  });

  assert.equal(result.shifts.length, 2);
  assert.deepEqual(
    result.shifts.map((shift) => shift.employeeId).sort(),
    ["demo-mukaka-employee-02", "demo-mukaka-employee-03"],
  );
});

test("rejects duplicate coworker group rankings regardless of member order", () => {
  assert.throws(
    () =>
      generateSchedule({
        startDate: "2026-10-01",
        endDate: "2026-10-01",
        teamworkPreferences: [
          {
            employeeIds: [
              "demo-mukaka-employee-02",
              "demo-mukaka-employee-03",
              "employee-thomas-watson",
            ],
            priority: 1,
          },
          {
            employeeIds: [
              "employee-thomas-watson",
              "demo-mukaka-employee-03",
              "demo-mukaka-employee-02",
            ],
            priority: 2,
          },
        ],
      }),
    /only have one teamwork ranking/,
  );
});

test("requires at least two different employees in each preferred group", () => {
  assert.throws(
    () =>
      generateSchedule({
        startDate: "2026-10-01",
        endDate: "2026-10-01",
        teamworkPreferences: [
          {
            employeeIds: ["demo-mukaka-employee-02"],
            priority: 1,
          },
        ],
      }),
    /at least two different employees/,
  );
});

test("rejects invalid dates and ranges larger than the supported limit", () => {
  assert.throws(
    () => generateSchedule({ startDate: "2026-02-30", endDate: "2026-03-01" }),
    /valid calendar date/,
  );
  assert.throws(
    () => generateSchedule({ startDate: "2026-10-01", endDate: "2027-01-01" }),
    /at most 90 days/,
  );
});
