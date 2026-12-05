"use strict";

const employeeSwapForm = document.querySelector("#shift-swap-form");
const employeeSwapRequestList = document.querySelector("#employee-shift-swap-requests");
const employeeSwapStatus = document.querySelector("#shift-swap-form-status");
const managerSwapPermissionForm = document.querySelector("#shift-swap-permissions-form");
const managerSwapPermissionList = document.querySelector("#shift-swap-permissions");
const managerSwapPermissionStatus = document.querySelector(
  "#shift-swap-permissions-status",
);
const managerSwapRequestList = document.querySelector("#manager-shift-swap-requests");
const managerSwapStatus = document.querySelector("#manager-shift-swap-status");
let swapEmployeeId = document.body.dataset.employeeId;
let employeePublishedShifts = [];

function createSwapText(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  element.textContent = text;
  return element;
}

async function requestSwapApi(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const responseText = await response.text();
  let result;
  try {
    result = JSON.parse(responseText);
  } catch {
    throw new Error(
      response.ok
        ? "The shift-change service returned an invalid response."
        : responseText || `The shift-change service returned HTTP ${response.status}.`,
    );
  }
  if (!response.ok) {
    throw new Error(result.error ?? `The shift-change service returned HTTP ${response.status}.`);
  }
  return result;
}

function readEmployeeDirectoryOverrides() {
  const serialized = window.localStorage.getItem(
    "fieldwork-employee-scheduling-roles-v1",
  );
  if (serialized === null) {
    return { roleAssignments: {}, employeeNames: {} };
  }

  const parsed = JSON.parse(serialized);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new TypeError("Saved employee directory data has an unexpected format.");
  }
  if (parsed.version === 1) {
    const companyId = document.body.dataset.companyId;
    return {
      roleAssignments: parsed.roleAssignments?.[companyId] ?? {},
      employeeNames: parsed.employeeNames?.[companyId] ?? {},
    };
  }
  return {
    roleAssignments: parsed["business-mukaka"] ?? {},
    employeeNames: {},
  };
}

function formatSwapDate(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day, 12));
}

function formatShift(shift) {
  return `${formatSwapDate(shift.date)} · ${shift.startTime}–${shift.endTime} · ${shift.role}`;
}

function fillShiftOptions(select, shifts, emptyMessage) {
  select.replaceChildren();
  if (shifts.length === 0) {
    select.append(new Option(emptyMessage, ""));
    select.disabled = true;
    return;
  }

  select.append(new Option("Choose a shift", ""));
  shifts.forEach((shift) => {
    select.append(
      new Option(
        `${formatShift(shift)} · ${shift.employeeName}`,
        shift.shiftId,
      ),
    );
  });
  select.disabled = false;
}

function updateSwapSubmitAvailability() {
  if (!(employeeSwapForm instanceof HTMLFormElement)) {
    return;
  }
  const ownShift = employeeSwapForm.querySelector(
    "[name='requesterShiftId']",
  );
  const counterpartyShift = employeeSwapForm.querySelector(
    "[name='counterpartyShiftId']",
  );
  const submitButton = employeeSwapForm.querySelector("button[type='submit']");
  if (
    ownShift instanceof HTMLSelectElement &&
    counterpartyShift instanceof HTMLSelectElement &&
    submitButton instanceof HTMLButtonElement
  ) {
    submitButton.disabled = ownShift.disabled || counterpartyShift.disabled;
  }
}

function formatSwapStatus(status) {
  return {
    "pending-counterparty": "Waiting for coworker",
    "pending-manager": "Waiting for manager approval",
    approved: "Approved",
    declined: "Declined",
    superseded: "Cancelled because the schedule changed",
  }[status] ?? status;
}

function addSwapRoleCheck(container, request) {
  const roleCheck = request.roleCheck;
  const summary = roleCheck.passed
    ? "Role check passed: each employee can work the shift they would receive."
    : "Role check failed: at least one employee is not assigned the role for the shift they would receive.";
  container.append(
    createSwapText(
      "p",
      roleCheck.passed ? "swap-role-check is-passed" : "swap-role-check is-failed",
      summary,
    ),
  );
}

function appendSwapEventLog(container, request) {
  if (!Array.isArray(request.events) || request.events.length === 0) {
    return;
  }
  const log = document.createElement("ol");
  log.className = "shift-swap-event-log";
  request.events.forEach((event) => {
    const item = createSwapText("li", "", event.message);
    if (typeof event.roleCheckPassed === "boolean") {
      item.append(
        createSwapText(
          "span",
          event.roleCheckOverridden ? "swap-log-override" : "swap-log-role-check",
          event.roleCheckOverridden
            ? "Role check overridden by manager"
            : `Role check ${event.roleCheckPassed ? "passed" : "failed"}`,
        ),
      );
    }
    log.append(item);
  });
  container.append(log);
}

async function sendCounterpartyResponse(request, decision) {
  try {
    await requestSwapApi(
      `/api/shift-swaps/${encodeURIComponent(request.id)}/counterparty-response`,
      {
        method: "POST",
        body: JSON.stringify({ employeeId: swapEmployeeId, decision }),
      },
    );
    await loadEmployeeShiftSwaps();
  } catch (error) {
    console.error("Could not record the coworker's shift-change response.", error);
    if (employeeSwapStatus) {
      employeeSwapStatus.textContent = `Your response could not be saved: ${error.message}`;
    }
  }
}

function renderEmployeeShiftSwapRequests(requests) {
  if (!(employeeSwapRequestList instanceof HTMLElement)) {
    return;
  }
  employeeSwapRequestList.replaceChildren();
  if (requests.length === 0) {
    employeeSwapRequestList.append(
      createSwapText(
        "p",
        "empty-state",
        "No shift-change requests yet. Choose two future shifts above to make one.",
      ),
    );
    return;
  }

  requests.forEach((request) => {
    const card = createSwapText("article", "shift-swap-card", "");
    card.append(
      createSwapText(
        "h3",
        "",
        `${request.requesterName} ↔ ${request.counterpartyName}`,
      ),
      createSwapText(
        "p",
        "shift-swap-status",
        `Status: ${formatSwapStatus(request.status)}`,
      ),
      createSwapText("p", "", `${request.requesterName}'s shift: ${formatShift(request.requesterShift)}`),
      createSwapText("p", "", `${request.counterpartyName}'s shift: ${formatShift(request.counterpartyShift)}`),
    );
    addSwapRoleCheck(card, request);

    if (
      request.status === "pending-counterparty" &&
      request.counterpartyEmployeeId === swapEmployeeId
    ) {
      const actions = document.createElement("div");
      actions.className = "shift-swap-actions";
      const acceptButton = createSwapText("button", "employee-role-button", "Accept swap");
      acceptButton.type = "button";
      acceptButton.addEventListener("click", () => {
        sendCounterpartyResponse(request, "accept");
      });
      const declineButton = createSwapText("button", "employee-role-cancel", "Decline");
      declineButton.type = "button";
      declineButton.addEventListener("click", () => {
        sendCounterpartyResponse(request, "decline");
      });
      actions.append(acceptButton, declineButton);
      card.append(actions);
    }

    appendSwapEventLog(card, request);
    employeeSwapRequestList.append(card);
  });
}

async function loadEmployeeShiftSwaps() {
  if (
    !(employeeSwapForm instanceof HTMLFormElement) ||
    !swapEmployeeId
  ) {
    return;
  }
  try {
    const [scheduleResult, requestResult] = await Promise.all([
      requestSwapApi("/api/schedules"),
      requestSwapApi(`/api/shift-swaps?employeeId=${encodeURIComponent(swapEmployeeId)}`),
    ]);
    if (!Array.isArray(scheduleResult.shifts) || !Array.isArray(requestResult.requests)) {
      throw new TypeError("The shift-change service returned invalid data.");
    }
    const today = new Date().toISOString().slice(0, 10);
    employeePublishedShifts = scheduleResult.shifts.filter(
      (shift) => shift.date > today,
    );
    const ownShifts = employeePublishedShifts.filter(
      (shift) => shift.employeeId === swapEmployeeId,
    );
    const coworkerShifts = employeePublishedShifts.filter(
      (shift) => shift.employeeId !== swapEmployeeId,
    );
    fillShiftOptions(
      employeeSwapForm.querySelector("[name='requesterShiftId']"),
      ownShifts,
      "No future shifts for this employee. Ask the manager to publish a schedule.",
    );
    fillShiftOptions(
      employeeSwapForm.querySelector("[name='counterpartyShiftId']"),
      coworkerShifts,
      "No future coworker shifts are available to exchange.",
    );
    updateSwapSubmitAvailability();
    renderEmployeeShiftSwapRequests(requestResult.requests);
  } catch (error) {
    console.error("Shift-change requests could not be loaded.", error);
    if (employeeSwapStatus) {
      employeeSwapStatus.textContent = `Shift changes could not be loaded: ${error.message}`;
    }
    if (employeeSwapRequestList) {
      employeeSwapRequestList.replaceChildren(
        createSwapText("p", "empty-state", "Shift-change requests are unavailable."),
      );
    }
  }
}

if (employeeSwapForm instanceof HTMLFormElement) {
  employeeSwapForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(employeeSwapForm);
    const requesterShiftId = String(formData.get("requesterShiftId") ?? "");
    const counterpartyShiftId = String(formData.get("counterpartyShiftId") ?? "");
    const requesterShift = employeePublishedShifts.find(
      (shift) => shift.shiftId === requesterShiftId,
    );
    const counterpartyShift = employeePublishedShifts.find(
      (shift) => shift.shiftId === counterpartyShiftId,
    );
    if (!requesterShift || !counterpartyShift || !swapEmployeeId) {
      if (employeeSwapStatus) {
        employeeSwapStatus.textContent = "Choose two valid future shifts to exchange.";
      }
      return;
    }

    const submitButton = employeeSwapForm.querySelector("button[type='submit']");
    if (submitButton instanceof HTMLButtonElement) {
      submitButton.disabled = true;
    }
    try {
      const overrides = readEmployeeDirectoryOverrides();
      const request = await requestSwapApi("/api/shift-swaps", {
        method: "POST",
        body: JSON.stringify({
          requesterEmployeeId: swapEmployeeId,
          requesterShiftId,
          counterpartyShiftId,
          ...overrides,
        }),
      });
      if (employeeSwapStatus) {
        employeeSwapStatus.textContent =
          `Request sent to ${request.counterpartyName}. The coworker must accept; manager approval depends on both pre-authorizations and the role check.`;
      }
      await loadEmployeeShiftSwaps();
    } catch (error) {
      console.error("The shift-change request could not be sent.", error);
      if (employeeSwapStatus) {
        employeeSwapStatus.textContent = `The request could not be sent: ${error.message}`;
      }
    } finally {
      updateSwapSubmitAvailability();
    }
  });
}

function renderManagerPermissions(employees, permissions, savedNames) {
  if (!(managerSwapPermissionList instanceof HTMLElement)) {
    return;
  }
  managerSwapPermissionList.replaceChildren();
  const labels = document.createElement("div");
  labels.className = "shift-swap-permission-list";
  employees.forEach((employee) => {
    const row = document.createElement("label");
    row.className = "shift-swap-permission-row";
    const name = savedNames[employee.id] ?? employee.name;
    row.append(createSwapText("span", "", name));
    const select = document.createElement("select");
    select.dataset.employeeId = employee.id;
    select.setAttribute("aria-label", `Shift-change permission for ${name}`);
    select.append(
      new Option("Manager approval required", "required"),
      new Option("Pre-authorized for no-manager-approval swaps", "preauthorized"),
    );
    select.value = permissions[employee.id] ? "required" : "preauthorized";
    row.append(select);
    labels.append(row);
  });
  managerSwapPermissionList.append(labels);
}

function renderManagerSwapRequest(request) {
  const card = createSwapText("article", "shift-swap-card", "");
  card.append(
    createSwapText("h3", "", `${request.requesterName} ↔ ${request.counterpartyName}`),
    createSwapText(
      "p",
      "shift-swap-status",
      `Status: ${formatSwapStatus(request.status)}`,
    ),
    createSwapText("p", "", `${request.requesterName}'s shift: ${formatShift(request.requesterShift)}`),
    createSwapText("p", "", `${request.counterpartyName}'s shift: ${formatShift(request.counterpartyShift)}`),
  );
  addSwapRoleCheck(card, request);

  if (request.status === "pending-manager") {
    const actions = document.createElement("div");
    actions.className = "shift-swap-actions";
    let overrideInput = null;
    if (!request.roleCheck.passed) {
      const overrideLabel = document.createElement("label");
      overrideLabel.className = "shift-swap-override";
      overrideInput = document.createElement("input");
      overrideInput.type = "checkbox";
      overrideLabel.append(
        overrideInput,
        createSwapText(
          "span",
          "",
          "Approve despite role mismatch and log the override",
        ),
      );
      actions.append(overrideLabel);
    }
    const approveButton = createSwapText("button", "employee-role-button", "Approve swap");
    approveButton.type = "button";
    approveButton.addEventListener("click", () => {
      recordManagerDecision(request, "approve", overrideInput?.checked ?? false);
    });
    const declineButton = createSwapText("button", "employee-role-cancel", "Decline");
    declineButton.type = "button";
    declineButton.addEventListener("click", () => {
      recordManagerDecision(request, "decline", false);
    });
    actions.append(approveButton, declineButton);
    card.append(actions);
  }

  appendSwapEventLog(card, request);
  return card;
}

async function loadManagerSwapRequests() {
  if (!(managerSwapRequestList instanceof HTMLElement)) {
    return;
  }
  const result = await requestSwapApi("/api/shift-swaps");
  managerSwapRequestList.replaceChildren();
  if (result.requests.length === 0) {
    managerSwapRequestList.append(
      createSwapText("p", "empty-state", "No shift-change requests have been sent."),
    );
    return;
  }
  result.requests.forEach((request) => {
    managerSwapRequestList.append(renderManagerSwapRequest(request));
  });
}

async function recordManagerDecision(request, decision, roleCheckOverride) {
  if (managerSwapStatus) {
    managerSwapStatus.textContent = "Saving manager decision…";
  }
  try {
    await requestSwapApi(
      `/api/shift-swaps/${encodeURIComponent(request.id)}/manager-decision`,
      {
        method: "POST",
        body: JSON.stringify({ decision, roleCheckOverride }),
      },
    );
    if (managerSwapStatus) {
      managerSwapStatus.textContent =
        decision === "approve" ? "Swap approved and the decision logged." : "Swap declined.";
    }
    await loadManagerSwapRequests();
  } catch (error) {
    console.error("The manager decision could not be saved.", error);
    if (managerSwapStatus) {
      managerSwapStatus.textContent = `The decision could not be saved: ${error.message}`;
    }
  }
}

async function loadManagerSwapSettings() {
  try {
    const [settings, overrides] = await Promise.all([
      requestSwapApi("/api/shift-swaps/permissions"),
      Promise.resolve(readEmployeeDirectoryOverrides()),
    ]);
    renderManagerPermissions(settings.employees, settings.permissions, overrides.employeeNames);
    await loadManagerSwapRequests();
  } catch (error) {
    console.error("Manager shift-change settings could not be loaded.", error);
    if (managerSwapPermissionStatus) {
      managerSwapPermissionStatus.textContent = `Shift-change settings could not be loaded: ${error.message}`;
    }
  }
}

if (managerSwapPermissionForm instanceof HTMLFormElement) {
  managerSwapPermissionForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const permissions = {};
    managerSwapPermissionForm
      .querySelectorAll("select[data-employee-id]")
      .forEach((select) => {
        permissions[select.dataset.employeeId] = select.value === "required";
      });
    const submitButton = managerSwapPermissionForm.querySelector(
      "button[type='submit']",
    );
    if (submitButton instanceof HTMLButtonElement) {
      submitButton.disabled = true;
    }
    try {
      await requestSwapApi("/api/shift-swaps/permissions", {
        method: "PUT",
        body: JSON.stringify({ permissions }),
      });
      if (managerSwapPermissionStatus) {
        managerSwapPermissionStatus.textContent =
          "Permissions saved. A swap skips manager approval only if both employees are pre-authorized and the role check passes.";
      }
    } catch (error) {
      console.error("Shift-change permissions could not be saved.", error);
      if (managerSwapPermissionStatus) {
        managerSwapPermissionStatus.textContent = `Permissions could not be saved: ${error.message}`;
      }
    } finally {
      if (submitButton instanceof HTMLButtonElement) {
        submitButton.disabled = false;
      }
    }
  });
}

if (employeeSwapForm) {
  const initializeEmployeeShiftSwaps = async () => {
    if (window.workforceSessionReady) {
      const identity = await window.workforceSessionReady;
      if (identity?.role !== "employee") {
        return;
      }
      swapEmployeeId = identity.employeeId;
    }
    if (swapEmployeeId) {
      loadEmployeeShiftSwaps();
    }
  };
  initializeEmployeeShiftSwaps();
}
if (managerSwapPermissionForm) {
  loadManagerSwapSettings();
}
