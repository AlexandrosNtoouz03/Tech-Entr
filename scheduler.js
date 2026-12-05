"use strict";

const COMPANY_ID = "business-mukaka";
const COMPANY_NAME = "Mukaka";
const SCHEDULE_START_DATE = "2026-10-01";
const MAX_SCHEDULE_DAYS = 90;

const BUILT_IN_ROLES = [
  "Barista",
  "Counter assistant",
  "Front of house",
  "Kitchen assistant",
  "Waiter / Waitress",
];

const DEMO_EMPLOYEES = [
  {
    id: "employee-thomas-watson",
    name: "Thomas Watson",
    roles: ["Front of house", "Counter assistant"],
  },
  { id: "demo-mukaka-employee-01", name: "Ava Bennett", roles: ["Barista"] },
  { id: "demo-mukaka-employee-02", name: "Noah Carter", roles: ["Counter assistant"] },
  { id: "demo-mukaka-employee-03", name: "Mila van Dijk", roles: ["Front of house"] },
  { id: "demo-mukaka-employee-04", name: "Liam Foster", roles: ["Kitchen assistant"] },
  { id: "demo-mukaka-employee-05", name: "Sofia Reed", roles: ["Waiter / Waitress"] },
  { id: "demo-mukaka-employee-06", name: "Oliver Janssen", roles: [] },
  { id: "demo-mukaka-employee-07", name: "Emma Cole", roles: [] },
  { id: "demo-mukaka-employee-08", name: "Mateo de Vries", roles: [] },
  { id: "demo-mukaka-employee-09", name: "Zoe Martin", roles: [] },
  { id: "demo-mukaka-employee-10", name: "Elias Brown", roles: [] },
  { id: "demo-mukaka-employee-11", name: "Nina Bakker", roles: [] },
  { id: "demo-mukaka-employee-12", name: "Theo Walker", roles: [] },
  { id: "demo-mukaka-employee-13", name: "Maya Visser", roles: [] },
  { id: "demo-mukaka-employee-14", name: "Amir Khan", roles: [] },
  { id: "demo-mukaka-employee-15", name: "Finn Peters", roles: [] },
  { id: "demo-mukaka-employee-16", name: "Layla Moore", roles: [] },
  { id: "demo-mukaka-employee-17", name: "Lucas Smit", roles: [] },
  { id: "demo-mukaka-employee-18", name: "Sara Green", roles: [] },
  { id: "demo-mukaka-employee-19", name: "Hugo Mitchell", roles: [] },
  { id: "demo-mukaka-employee-20", name: "Isla Cooper", roles: [] },
];

const DEMO_SCHEDULE_TEMPLATE = [
  { role: "Front of house", dayOffset: 0, startTime: "16:00", endTime: "21:30" },
  { role: "Counter assistant", dayOffset: 1, startTime: "17:00", endTime: "22:00" },
  { role: "Barista", dayOffset: 2, startTime: "08:00", endTime: "14:00" },
  { role: "Counter assistant", dayOffset: 3, startTime: "12:00", endTime: "18:00" },
  { role: "Front of house", dayOffset: 4, startTime: "16:00", endTime: "22:00" },
  { role: "Kitchen assistant", dayOffset: 5, startTime: "10:00", endTime: "16:00" },
  { role: "Waiter / Waitress", dayOffset: 6, startTime: "17:00", endTime: "23:00" },
];

const DEMO_SCHEDULE_EMPLOYEE_IDS = [
  "employee-thomas-watson",
  "employee-thomas-watson",
  "demo-mukaka-employee-01",
  "demo-mukaka-employee-02",
  "demo-mukaka-employee-03",
  "demo-mukaka-employee-04",
  "demo-mukaka-employee-05",
];

const DEMO_AVAILABILITY = [
  {
    employeeId: "demo-mukaka-employee-01",
    date: "2026-10-04",
    allDay: true,
    startTime: "",
    endTime: "",
  },
  {
    employeeId: "demo-mukaka-employee-02",
    date: "2026-10-06",
    allDay: false,
    startTime: "17:00",
    endTime: "20:00",
  },
  {
    employeeId: "demo-mukaka-employee-04",
    date: "2026-10-10",
    allDay: true,
    startTime: "",
    endTime: "",
  },
];

const employeeById = new Map(DEMO_EMPLOYEES.map((employee) => [employee.id, employee]));

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseDateKey(value, fieldName) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError(`${fieldName} must be a date in YYYY-MM-DD format.`);
  }

  const [year, month, day] = value.split("-").map(Number);
  const timestamp = Date.UTC(year, month - 1, day);
  if (new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new TypeError(`${fieldName} is not a valid calendar date.`);
  }
  return timestamp;
}

function toDateKey(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function addDays(timestamp, amount) {
  return timestamp + amount * 24 * 60 * 60 * 1000;
}

function timeToMinutes(value, fieldName) {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new TypeError(`${fieldName} must be a time in HH:MM format.`);
  }
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function normalizeOverrides(roleAssignments, employeeNames) {
  if (!isRecord(roleAssignments) || !isRecord(employeeNames)) {
    throw new TypeError("Employee role and name overrides must be objects.");
  }

  const rolesByEmployee = new Map();
  const namesByEmployee = new Map();

  for (const [employeeId, roles] of Object.entries(roleAssignments)) {
    if (!employeeById.has(employeeId)) {
      throw new TypeError(`Unknown employee in role assignments: ${employeeId}.`);
    }
    if (
      !Array.isArray(roles) ||
      roles.length > 12 ||
      roles.some(
        (role) =>
          typeof role !== "string" ||
          role.trim() !== role ||
          role.length === 0 ||
          role.length > 40,
      ) ||
      new Set(roles).size !== roles.length
    ) {
      throw new TypeError(`Role assignments for ${employeeId} are invalid.`);
    }
    rolesByEmployee.set(employeeId, roles);
  }

  for (const [employeeId, name] of Object.entries(employeeNames)) {
    if (!employeeById.has(employeeId)) {
      throw new TypeError(`Unknown employee in name overrides: ${employeeId}.`);
    }
    if (
      typeof name !== "string" ||
      name.trim() !== name ||
      name.length === 0 ||
      name.length > 60
    ) {
      throw new TypeError(`The saved name for ${employeeId} is invalid.`);
    }
    namesByEmployee.set(employeeId, name);
  }

  return { rolesByEmployee, namesByEmployee };
}

function resolveEmployeeProfiles(roleAssignments = {}, employeeNames = {}) {
  const { rolesByEmployee, namesByEmployee } = normalizeOverrides(
    roleAssignments,
    employeeNames,
  );
  return DEMO_EMPLOYEES.map((employee) => ({
    ...employee,
    name: namesByEmployee.get(employee.id) ?? employee.name,
    roles: rolesByEmployee.get(employee.id) ?? employee.roles,
  }));
}

function normalizeAvailability(entries) {
  if (!Array.isArray(entries) || entries.length > 500) {
    throw new TypeError("Availability must be an array of at most 500 requests.");
  }

  return entries.map((entry) => {
    if (!isRecord(entry) || !employeeById.has(entry.employeeId)) {
      throw new TypeError("An availability request refers to an unknown employee.");
    }
    if (entry.companyId !== undefined && entry.companyId !== COMPANY_ID) {
      throw new TypeError("Availability requests must belong to Mukaka.");
    }
    parseDateKey(entry.date, "Availability date");
    if (typeof entry.allDay !== "boolean") {
      throw new TypeError("Availability allDay must be a boolean.");
    }
    if (entry.allDay) {
      return {
        employeeId: entry.employeeId,
        date: entry.date,
        allDay: true,
        startTime: "",
        endTime: "",
      };
    }

    const startMinutes = timeToMinutes(entry.startTime, "Availability startTime");
    const endMinutes = timeToMinutes(entry.endTime, "Availability endTime");
    if (endMinutes <= startMinutes) {
      throw new TypeError("Availability endTime must be later than startTime.");
    }
    return {
      employeeId: entry.employeeId,
      date: entry.date,
      allDay: false,
      startTime: entry.startTime,
      endTime: entry.endTime,
    };
  });
}

function normalizeStaffingSlots(slots) {
  if (!Array.isArray(slots) || slots.length > 28) {
    throw new TypeError("Additional staffing slots must be an array of at most 28 entries.");
  }

  return slots.map((slot, index) => {
    if (
      !isRecord(slot) ||
      !Number.isInteger(slot.dayOffset) ||
      slot.dayOffset < 0 ||
      slot.dayOffset > 6 ||
      typeof slot.role !== "string" ||
      slot.role.trim() !== slot.role ||
      slot.role.length === 0 ||
      slot.role.length > 40
    ) {
      throw new TypeError("An additional staffing slot has invalid weekday or role data.");
    }

    const startMinutes = timeToMinutes(slot.startTime, "Staffing slot startTime");
    const endMinutes = timeToMinutes(slot.endTime, "Staffing slot endTime");
    if (endMinutes <= startMinutes) {
      throw new TypeError("Staffing slot endTime must be later than startTime.");
    }
    return {
      dayOffset: slot.dayOffset,
      role: slot.role,
      startTime: slot.startTime,
      endTime: slot.endTime,
      staffingSlotIndex: index,
    };
  });
}

function normalizeTeamworkPreferences(preferences) {
  if (!Array.isArray(preferences) || preferences.length > 210) {
    throw new TypeError("Teamwork preferences must be an array of at most 210 groups.");
  }

  const seenTeams = new Set();
  return preferences.map((preference) => {
    if (
      !isRecord(preference) ||
      !Array.isArray(preference.employeeIds) ||
      preference.employeeIds.length < 2 ||
      preference.employeeIds.length > DEMO_EMPLOYEES.length ||
      preference.employeeIds.some((employeeId) => !employeeById.has(employeeId)) ||
      new Set(preference.employeeIds).size !== preference.employeeIds.length ||
      !Number.isInteger(preference.priority) ||
      preference.priority < 1 ||
      preference.priority > 5
    ) {
      throw new TypeError("A teamwork preference must rank at least two different employees from 1 to 5.");
    }

    const employeeIds = [...preference.employeeIds].sort();
    const key = employeeIds.join(":");
    if (seenTeams.has(key)) {
      throw new TypeError("A coworker group can only have one teamwork ranking.");
    }
    seenTeams.add(key);
    return { employeeIds, priority: preference.priority };
  });
}

function getTeamworkScore(employeeId, date, assignments, teamworkPreferences) {
  const assignedCoworkers = new Set(
    assignments
      .filter(
        (assignment) =>
          assignment.date === date && assignment.employeeId !== employeeId,
      )
      .map((assignment) => assignment.employeeId),
  );
  let score = 0;
  for (const preference of teamworkPreferences) {
    if (!preference.employeeIds.includes(employeeId)) {
      continue;
    }
    const teammatesAlreadyAssigned = preference.employeeIds.filter((teammateId) =>
      assignedCoworkers.has(teammateId),
    ).length;
    score += teammatesAlreadyAssigned * (6 - preference.priority);
  }
  return score;
}

function getShiftHours(startTime, endTime) {
  return (timeToMinutes(endTime, "Shift endTime") - timeToMinutes(startTime, "Shift startTime")) / 60;
}

function shiftConflictsWithAvailability(shift, availability) {
  const shiftStart = timeToMinutes(shift.startTime, "Shift startTime");
  const shiftEnd = timeToMinutes(shift.endTime, "Shift endTime");
  return availability.some((entry) => {
    if (entry.employeeId !== shift.employeeId || entry.date !== shift.date) {
      return false;
    }
    if (entry.allDay) {
      return true;
    }
    const unavailableStart = timeToMinutes(entry.startTime, "Availability startTime");
    const unavailableEnd = timeToMinutes(entry.endTime, "Availability endTime");
    return unavailableStart < shiftEnd && unavailableEnd > shiftStart;
  });
}

function shiftConflictsWithAssignment(shift, assignments) {
  const shiftStart = timeToMinutes(shift.startTime, "Shift startTime");
  const shiftEnd = timeToMinutes(shift.endTime, "Shift endTime");
  return assignments.some((assignment) => {
    if (assignment.employeeId !== shift.employeeId || assignment.date !== shift.date) {
      return false;
    }
    const assignmentStart = timeToMinutes(assignment.startTime, "Assigned shift startTime");
    const assignmentEnd = timeToMinutes(assignment.endTime, "Assigned shift endTime");
    return assignmentStart < shiftEnd && assignmentEnd > shiftStart;
  });
}

function generateSchedule({
  startDate,
  endDate,
  roleAssignments = {},
  employeeNames = {},
  availability = [],
  staffingSlots = [],
  teamworkPreferences = [],
}) {
  const startTimestamp = parseDateKey(startDate, "startDate");
  const endTimestamp = parseDateKey(endDate, "endDate");
  const anchorTimestamp = parseDateKey(SCHEDULE_START_DATE, "schedule start date");
  if (startTimestamp < anchorTimestamp) {
    throw new RangeError(`Schedules cannot start before ${SCHEDULE_START_DATE}.`);
  }
  if (endTimestamp < startTimestamp) {
    throw new RangeError("endDate must be on or after startDate.");
  }
  if ((endTimestamp - startTimestamp) / (24 * 60 * 60 * 1000) + 1 > MAX_SCHEDULE_DAYS) {
    throw new RangeError(`A schedule can cover at most ${MAX_SCHEDULE_DAYS} days.`);
  }

  const normalizedAvailability = normalizeAvailability(availability);
  const normalizedStaffingSlots = normalizeStaffingSlots(staffingSlots);
  const normalizedTeamworkPreferences = normalizeTeamworkPreferences(teamworkPreferences);
  const employees = resolveEmployeeProfiles(roleAssignments, employeeNames);
  const hoursByEmployee = new Map(employees.map((employee) => [employee.id, 0]));
  const requirements = [
    ...DEMO_SCHEDULE_TEMPLATE.map((requirement) => ({
      ...requirement,
      staffingSlotIndex: null,
    })),
    ...normalizedStaffingSlots,
  ].sort(
    (first, second) =>
      first.dayOffset - second.dayOffset ||
      (first.staffingSlotIndex ?? -1) - (second.staffingSlotIndex ?? -1),
  );
  const shifts = [];
  const unfilled = [];

  for (
    let cycleStart = anchorTimestamp;
    cycleStart <= endTimestamp;
    cycleStart = addDays(cycleStart, 7)
  ) {
    for (const requirement of requirements) {
      const shiftTimestamp = addDays(cycleStart, requirement.dayOffset);
      if (shiftTimestamp < startTimestamp || shiftTimestamp > endTimestamp) {
        continue;
      }

      const date = toDateKey(shiftTimestamp);
      const candidates = employees
        .filter((employee) => employee.roles.includes(requirement.role))
        .filter(
          (employee) =>
            !shiftConflictsWithAvailability(
              { employeeId: employee.id, date, ...requirement },
              normalizedAvailability,
            ) &&
            !shiftConflictsWithAssignment(
              { employeeId: employee.id, date, ...requirement },
              shifts,
            ),
        )
        .sort(
          (first, second) => {
            const teamworkDifference =
              getTeamworkScore(second.id, date, shifts, normalizedTeamworkPreferences) -
              getTeamworkScore(first.id, date, shifts, normalizedTeamworkPreferences);
            return (
              teamworkDifference ||
              hoursByEmployee.get(first.id) - hoursByEmployee.get(second.id) ||
              first.id.localeCompare(second.id)
            );
          },
        );

      if (candidates.length === 0) {
        unfilled.push({
          date,
          role: requirement.role,
          startTime: requirement.startTime,
          endTime: requirement.endTime,
          reason: "No eligible employee is available for this shift.",
        });
        continue;
      }

      const employee = candidates[0];
      const shift = {
        shiftId:
          requirement.staffingSlotIndex === null
            ? `shift-${date}-${requirement.dayOffset}`
            : `shift-${date}-extra-${requirement.staffingSlotIndex}`,
        employeeId: employee.id,
        employeeName: employee.name,
        role: requirement.role,
        date,
        startTime: requirement.startTime,
        endTime: requirement.endTime,
        time: `${requirement.startTime}–${requirement.endTime}`,
        companyId: COMPANY_ID,
        business: COMPANY_NAME,
      };
      shifts.push(shift);
      hoursByEmployee.set(
        employee.id,
        hoursByEmployee.get(employee.id) + getShiftHours(shift.startTime, shift.endTime),
      );
    }
  }

  return {
    shifts,
    unfilled,
    summary: {
      startDate,
      endDate,
      requestedShifts: shifts.length + unfilled.length,
      assignedShifts: shifts.length,
      unfilledShifts: unfilled.length,
    },
  };
}

function createDemoSchedule(endDate, employeeNames = {}) {
  const startTimestamp = parseDateKey(SCHEDULE_START_DATE, "schedule start date");
  const endTimestamp = Math.max(
    parseDateKey(endDate, "endDate"),
    startTimestamp,
  );
  const namesByEmployee = normalizeOverrides({}, employeeNames).namesByEmployee;
  const shifts = [];

  for (
    let cycleStart = startTimestamp;
    cycleStart <= endTimestamp;
    cycleStart = addDays(cycleStart, 7)
  ) {
    for (const [index, requirement] of DEMO_SCHEDULE_TEMPLATE.entries()) {
      const employee = employeeById.get(DEMO_SCHEDULE_EMPLOYEE_IDS[index]);
      const dateTimestamp = addDays(cycleStart, requirement.dayOffset);
      if (dateTimestamp > endTimestamp) {
        continue;
      }
      shifts.push({
        shiftId: `shift-${toDateKey(dateTimestamp)}-${requirement.dayOffset}`,
        employeeId: employee.id,
        employeeName: namesByEmployee.get(employee.id) ?? employee.name,
        role: requirement.role,
        date: toDateKey(dateTimestamp),
        startTime: requirement.startTime,
        endTime: requirement.endTime,
        time: `${requirement.startTime}–${requirement.endTime}`,
        companyId: COMPANY_ID,
        business: COMPANY_NAME,
      });
    }
  }
  return shifts;
}

module.exports = {
  BUILT_IN_ROLES,
  COMPANY_ID,
  COMPANY_NAME,
  DEMO_AVAILABILITY,
  DEMO_EMPLOYEES,
  MAX_SCHEDULE_DAYS,
  SCHEDULE_START_DATE,
  createDemoSchedule,
  generateSchedule,
  resolveEmployeeProfiles,
};
