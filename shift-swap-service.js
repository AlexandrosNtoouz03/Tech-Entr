"use strict";

const crypto = require("node:crypto");
const { DEMO_EMPLOYEES, resolveEmployeeProfiles } = require("./scheduler");

class ShiftSwapError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getMinutes(value) {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new ShiftSwapError(400, "A shift contains an invalid time.");
  }
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function hasEmployeeOverlap(schedule) {
  const shiftsByEmployeeAndDate = new Map();
  for (const shift of schedule) {
    const key = `${shift.employeeId}:${shift.date}`;
    const shifts = shiftsByEmployeeAndDate.get(key) ?? [];
    shifts.push({
      start: getMinutes(shift.startTime),
      end: getMinutes(shift.endTime),
    });
    shiftsByEmployeeAndDate.set(key, shifts);
  }

  for (const shifts of shiftsByEmployeeAndDate.values()) {
    shifts.sort((first, second) => first.start - second.start);
    for (let index = 1; index < shifts.length; index += 1) {
      if (shifts[index - 1].end > shifts[index].start) {
        return true;
      }
    }
  }
  return false;
}

class ShiftSwapService {
  constructor(schedule) {
    this.schedule = [...schedule];
    this.permissions = Object.fromEntries(
      DEMO_EMPLOYEES.map((employee) => [employee.id, true]),
    );
    this.requests = [];
  }

  getPermissions() {
    return { ...this.permissions };
  }

  getEmployees() {
    return DEMO_EMPLOYEES.map(({ id, name }) => ({ id, name }));
  }

  setPermissions(permissions) {
    if (!isRecord(permissions)) {
      throw new ShiftSwapError(400, "Shift-change permissions must be an object.");
    }
    const nextPermissions = {};
    for (const employee of DEMO_EMPLOYEES) {
      if (typeof permissions[employee.id] !== "boolean") {
        throw new ShiftSwapError(
          400,
          `Choose a shift-change permission for ${employee.name}.`,
        );
      }
      nextPermissions[employee.id] = permissions[employee.id];
    }
    if (
      Object.keys(permissions).some(
        (employeeId) => !Object.prototype.hasOwnProperty.call(nextPermissions, employeeId),
      )
    ) {
      throw new ShiftSwapError(400, "Permissions contain an unknown employee.");
    }
    this.permissions = nextPermissions;
    return this.getPermissions();
  }

  list(employeeId) {
    if (
      employeeId !== undefined &&
      !Object.prototype.hasOwnProperty.call(this.permissions, employeeId)
    ) {
      throw new ShiftSwapError(400, "Unknown employee.");
    }
    return this.requests
      .filter(
        (request) =>
          employeeId === undefined ||
          request.requesterEmployeeId === employeeId ||
          request.counterpartyEmployeeId === employeeId,
      )
      .map((request) => structuredClone(request))
      .reverse();
  }

  create({
    requesterEmployeeId,
    requesterShiftId,
    counterpartyShiftId,
    roleAssignments = {},
    employeeNames = {},
  }) {
    if (
      typeof requesterEmployeeId !== "string" ||
      typeof requesterShiftId !== "string" ||
      typeof counterpartyShiftId !== "string" ||
      requesterShiftId === counterpartyShiftId
    ) {
      throw new ShiftSwapError(400, "Choose two different scheduled shifts.");
    }

    const profiles = resolveEmployeeProfiles(roleAssignments, employeeNames);
    const profileById = new Map(profiles.map((profile) => [profile.id, profile]));
    const requester = profileById.get(requesterEmployeeId);
    const requesterShift = this.schedule.find(
      (shift) => shift.shiftId === requesterShiftId,
    );
    const counterpartyShift = this.schedule.find(
      (shift) => shift.shiftId === counterpartyShiftId,
    );
    if (!requester || !requesterShift || !counterpartyShift) {
      throw new ShiftSwapError(404, "An employee or scheduled shift could not be found.");
    }
    if (requesterShift.employeeId !== requesterEmployeeId) {
      throw new ShiftSwapError(403, "You can only offer one of your own scheduled shifts.");
    }
    if (requesterEmployeeId === counterpartyShift.employeeId) {
      throw new ShiftSwapError(400, "Choose a shift assigned to a different employee.");
    }
    const counterparty = profileById.get(counterpartyShift.employeeId);
    if (!counterparty) {
      throw new ShiftSwapError(400, "The other shift's employee could not be found.");
    }

    const today = new Date().toISOString().slice(0, 10);
    if (requesterShift.date <= today || counterpartyShift.date <= today) {
      throw new ShiftSwapError(409, "Only future scheduled shifts can be exchanged.");
    }

    const lockedShiftIds = new Set(
      this.requests
        .filter((request) =>
          ["pending-counterparty", "pending-manager"].includes(request.status),
        )
        .flatMap((request) => [request.requesterShiftId, request.counterpartyShiftId]),
    );
    if (lockedShiftIds.has(requesterShiftId) || lockedShiftIds.has(counterpartyShiftId)) {
      throw new ShiftSwapError(409, "One of these shifts is already in a pending swap.");
    }

    const candidateSchedule = this.swapSchedule(
      requesterShiftId,
      counterpartyShiftId,
      requesterEmployeeId,
      counterpartyShift.employeeId,
      requester.name,
      counterparty.name,
    );
    if (hasEmployeeOverlap(candidateSchedule)) {
      throw new ShiftSwapError(
        409,
        "The exchange would overlap another scheduled shift for one of the employees.",
      );
    }

    const roleCheck = {
      requesterEligibleForReceivedShift: requester.roles.includes(counterpartyShift.role),
      counterpartyEligibleForReceivedShift: counterparty.roles.includes(requesterShift.role),
    };
    roleCheck.passed =
      roleCheck.requesterEligibleForReceivedShift &&
      roleCheck.counterpartyEligibleForReceivedShift;

    const request = {
      id: crypto.randomUUID(),
      requesterEmployeeId,
      requesterName: requester.name,
      counterpartyEmployeeId: counterparty.id,
      counterpartyName: counterparty.name,
      requesterShiftId,
      counterpartyShiftId,
      requesterShift: this.shiftSummary(requesterShift),
      counterpartyShift: this.shiftSummary(counterpartyShift),
      roleCheck,
      status: "pending-counterparty",
      requestedAt: new Date().toISOString(),
      events: [
        {
          type: "requested",
          actorEmployeeId: requesterEmployeeId,
          message: "Shift-change request sent to the other employee.",
          roleCheckPassed: roleCheck.passed,
          roleCheckOverridden: false,
          timestamp: new Date().toISOString(),
        },
      ],
      employeeNames: {
        [requesterEmployeeId]: requester.name,
        [counterparty.id]: counterparty.name,
      },
    };
    this.requests.push(request);
    return structuredClone(request);
  }

  respond({ swapId, employeeId, decision }) {
    const request = this.findRequest(swapId);
    if (request.status !== "pending-counterparty") {
      throw new ShiftSwapError(409, "This request is no longer waiting for the coworker.");
    }
    if (request.counterpartyEmployeeId !== employeeId) {
      throw new ShiftSwapError(403, "Only the selected coworker can respond to this request.");
    }
    if (decision !== "accept" && decision !== "decline") {
      throw new ShiftSwapError(400, "Choose accept or decline.");
    }

    if (decision === "decline") {
      request.status = "declined";
      this.addEvent(request, {
        type: "counterparty-declined",
        actorEmployeeId: employeeId,
        message: "The other employee declined the shift-change request.",
      });
      return structuredClone(request);
    }

    this.addEvent(request, {
      type: "counterparty-accepted",
      actorEmployeeId: employeeId,
      message: "The other employee accepted the shift-change request.",
      roleCheckPassed: request.roleCheck.passed,
    });
    const bothPreauthorized =
      !this.permissions[request.requesterEmployeeId] &&
      !this.permissions[request.counterpartyEmployeeId];
    if (request.roleCheck.passed && bothPreauthorized) {
      this.completeSwap(request, "approved", false);
      this.addEvent(request, {
        type: "auto-approved",
        actorEmployeeId: "system",
        message:
          "Swap completed: both employees were pre-authorized and the role check passed.",
        roleCheckPassed: true,
        roleCheckOverridden: false,
      });
    } else {
      request.status = "pending-manager";
      this.addEvent(request, {
        type: "manager-review-required",
        actorEmployeeId: "system",
        message: request.roleCheck.passed
          ? "Manager approval is required because at least one employee is not pre-authorized."
          : "Manager approval is required because the role check did not pass.",
        roleCheckPassed: request.roleCheck.passed,
        roleCheckOverridden: false,
      });
    }
    return structuredClone(request);
  }

  decide({ swapId, decision, roleCheckOverride = false }) {
    const request = this.findRequest(swapId);
    if (request.status !== "pending-manager") {
      throw new ShiftSwapError(409, "This request is not waiting for manager approval.");
    }
    if (decision !== "approve" && decision !== "decline") {
      throw new ShiftSwapError(400, "Choose approve or decline.");
    }
    if (typeof roleCheckOverride !== "boolean") {
      throw new ShiftSwapError(400, "roleCheckOverride must be a boolean.");
    }

    if (decision === "decline") {
      request.status = "declined";
      this.addEvent(request, {
        type: "manager-declined",
        actorEmployeeId: "manager",
        message: "The manager declined the shift-change request.",
        roleCheckPassed: request.roleCheck.passed,
        roleCheckOverridden: false,
      });
      return structuredClone(request);
    }
    if (!request.roleCheck.passed && !roleCheckOverride) {
      throw new ShiftSwapError(
        409,
        "This swap failed the role check. A manager must explicitly override it to approve.",
      );
    }

    this.completeSwap(request, "approved", !request.roleCheck.passed && roleCheckOverride);
    this.addEvent(request, {
      type: "manager-approved",
      actorEmployeeId: "manager",
      message: request.roleCheck.passed
        ? "The manager approved the shift-change request."
        : "The manager approved the shift-change request and overrode the failed role check.",
      roleCheckPassed: request.roleCheck.passed,
      roleCheckOverridden: !request.roleCheck.passed && roleCheckOverride,
    });
    return structuredClone(request);
  }

  setSchedule(schedule) {
    if (!Array.isArray(schedule)) {
      throw new TypeError("A published schedule must be an array.");
    }
    this.schedule = [...schedule];
    for (const request of this.requests) {
      if (!["pending-counterparty", "pending-manager"].includes(request.status)) {
        continue;
      }
      const requesterShift = this.schedule.find(
        (shift) => shift.shiftId === request.requesterShiftId,
      );
      const counterpartyShift = this.schedule.find(
        (shift) => shift.shiftId === request.counterpartyShiftId,
      );
      if (
        !requesterShift ||
        !counterpartyShift ||
        requesterShift.employeeId !== request.requesterEmployeeId ||
        counterpartyShift.employeeId !== request.counterpartyEmployeeId
      ) {
        request.status = "superseded";
        this.addEvent(request, {
          type: "schedule-updated",
          actorEmployeeId: "system",
          message: "The schedule changed before this shift-change request was completed.",
        });
      }
    }
  }

  shiftSummary(shift) {
    return {
      shiftId: shift.shiftId,
      employeeId: shift.employeeId,
      employeeName: shift.employeeName,
      date: shift.date,
      role: shift.role,
      startTime: shift.startTime,
      endTime: shift.endTime,
    };
  }

  swapSchedule(
    requesterShiftId,
    counterpartyShiftId,
    requesterEmployeeId,
    counterpartyEmployeeId,
    requesterName,
    counterpartyName,
  ) {
    const requesterShift = this.schedule.find(
      (shift) => shift.shiftId === requesterShiftId,
    );
    const counterpartyShift = this.schedule.find(
      (shift) => shift.shiftId === counterpartyShiftId,
    );
    if (!requesterShift || !counterpartyShift) {
      throw new ShiftSwapError(409, "The schedule changed; reload it and try again.");
    }

    return this.schedule.map((shift) => {
      if (shift.shiftId === requesterShiftId) {
        return {
          ...shift,
          employeeId: counterpartyEmployeeId,
          employeeName: counterpartyName,
        };
      }
      if (shift.shiftId === counterpartyShiftId) {
        return {
          ...shift,
          employeeId: requesterEmployeeId,
          employeeName: requesterName,
        };
      }
      return shift;
    });
  }

  completeSwap(request, status, roleCheckOverridden) {
    const requesterShift = this.schedule.find(
      (shift) => shift.shiftId === request.requesterShiftId,
    );
    const counterpartyShift = this.schedule.find(
      (shift) => shift.shiftId === request.counterpartyShiftId,
    );
    if (
      !requesterShift ||
      !counterpartyShift ||
      requesterShift.employeeId !== request.requesterEmployeeId ||
      counterpartyShift.employeeId !== request.counterpartyEmployeeId
    ) {
      throw new ShiftSwapError(409, "The schedule changed before this swap could be completed.");
    }

    const nextSchedule = this.swapSchedule(
      request.requesterShiftId,
      request.counterpartyShiftId,
      request.requesterEmployeeId,
      request.counterpartyEmployeeId,
      request.requesterName,
      request.counterpartyName,
    );
    if (hasEmployeeOverlap(nextSchedule)) {
      throw new ShiftSwapError(
        409,
        "The exchange would overlap another scheduled shift for one of the employees.",
      );
    }
    this.schedule = nextSchedule;
    request.status = status;
    request.roleCheckOverridden = roleCheckOverridden;
  }

  findRequest(swapId) {
    if (typeof swapId !== "string") {
      throw new ShiftSwapError(400, "A shift-change request ID is required.");
    }
    const request = this.requests.find((entry) => entry.id === swapId);
    if (!request) {
      throw new ShiftSwapError(404, "Shift-change request not found.");
    }
    return request;
  }

  addEvent(request, event) {
    request.events.push({
      ...event,
      roleCheckOverridden: event.roleCheckOverridden ?? false,
      timestamp: new Date().toISOString(),
    });
  }
}

module.exports = { ShiftSwapError, ShiftSwapService };
