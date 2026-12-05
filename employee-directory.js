const employeeDirectoryStorageKey = "fieldwork-employee-scheduling-roles-v1";
const employeeDirectoryStorageVersion = 1;
const builtInSchedulableRoles = [
  "Barista",
  "Counter assistant",
  "Front of house",
  "Kitchen assistant",
  "Waiter / Waitress",
];
const demoSchedulableRoleDefaults = {
  "business-mukaka": {
    "employee-thomas-watson": ["Front of house", "Counter assistant"],
    "demo-mukaka-employee-01": ["Barista"],
    "demo-mukaka-employee-02": ["Counter assistant"],
    "demo-mukaka-employee-03": ["Front of house"],
    "demo-mukaka-employee-04": ["Kitchen assistant"],
    "demo-mukaka-employee-05": ["Waiter / Waitress"],
  },
};
const employeeDirectoryRowsElement = document.querySelector("#employee-directory-rows");
const employeeRolesDialog = document.querySelector("#employee-roles-dialog");
const employeeRolesForm = document.querySelector("#employee-roles-form");
const employeeRolesTitle = document.querySelector("#employee-roles-title");
const employeeRoleNameInput = document.querySelector("#employee-display-name");
const newSchedulableRoleInput = document.querySelector("#new-schedulable-role");
const employeeRoleOptions = document.querySelector("[data-role-options]");
const employeeRoleDialogStatus = document.querySelector("#employee-role-dialog-status");
const employeeDirectoryStatus = document.querySelector("#employee-directory-status");
const cancelEmployeeRolesButton = document.querySelector("[data-cancel-roles]");
const addSchedulableRoleButton = document.querySelector("[data-add-schedulable-role]");
const runEmployeeTestsButton = document.querySelector("[data-run-employee-tests]");
const employeeTestStatus = document.querySelector("[data-employee-test-status]");
const employeeTestResults = document.querySelector("[data-employee-test-results]");
const employeeRows = employeeDirectoryRowsElement
  ? [...employeeDirectoryRowsElement.querySelectorAll("tr[data-employee-id][data-company-id]")]
  : [];

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidRoleAssignments(value, customRoles) {
  return (
    isRecord(value) &&
    Object.entries(value).every(([companyId, companyAssignments]) => {
      if (!companyId || !isRecord(companyAssignments)) {
        return false;
      }

      const allowedRoles = new Set([
        ...builtInSchedulableRoles,
        ...(customRoles[companyId] ?? []),
      ]);
      return Object.entries(companyAssignments).every(
        ([employeeId, roles]) =>
          employeeId &&
          Array.isArray(roles) &&
          roles.every((role) => typeof role === "string" && allowedRoles.has(role)) &&
          new Set(roles).size === roles.length,
      );
    })
  );
}

function isValidCustomRoles(value) {
  return (
    isRecord(value) &&
    Object.entries(value).every(([companyId, roles]) => {
      if (!companyId || !Array.isArray(roles)) {
        return false;
      }
      const normalizedRoles = roles.map((role) =>
        typeof role === "string" ? role.toLowerCase() : "",
      );
      return (
        roles.every(
          (role) =>
            typeof role === "string" &&
            role.trim() === role &&
            role.length > 0 &&
            role.length <= 40 &&
            !builtInSchedulableRoles.some(
              (builtInRole) => builtInRole.toLowerCase() === role.toLowerCase(),
            ),
        ) && new Set(normalizedRoles).size === normalizedRoles.length
      );
    })
  );
}

function isValidEmployeeNames(value) {
  return (
    isRecord(value) &&
    Object.entries(value).every(
      ([companyId, companyNames]) =>
        companyId &&
        isRecord(companyNames) &&
        Object.entries(companyNames).every(
          ([employeeId, name]) =>
            employeeId &&
            typeof name === "string" &&
            name.trim() === name &&
            name.length > 0 &&
            name.length <= 60,
        ),
    )
  );
}

function isValidDirectoryState(value) {
  return (
    isRecord(value) &&
    value.version === employeeDirectoryStorageVersion &&
    isValidCustomRoles(value.customRoles) &&
    isValidEmployeeNames(value.employeeNames) &&
    isValidRoleAssignments(value.roleAssignments, value.customRoles)
  );
}

function emptyEmployeeDirectoryState() {
  return {
    version: employeeDirectoryStorageVersion,
    roleAssignments: {},
    customRoles: {},
    employeeNames: {},
  };
}

function addDemoRoleDefaults(state) {
  const roleAssignments = { ...state.roleAssignments };
  let hasChanges = false;

  Object.entries(demoSchedulableRoleDefaults).forEach(([companyId, defaults]) => {
    const companyAssignments = { ...(roleAssignments[companyId] ?? {}) };
    let companyHasChanges = false;
    Object.entries(defaults).forEach(([employeeId, roles]) => {
      if (!Object.prototype.hasOwnProperty.call(companyAssignments, employeeId)) {
        companyAssignments[employeeId] = [...roles];
        companyHasChanges = true;
        hasChanges = true;
      }
    });
    if (companyHasChanges) {
      roleAssignments[companyId] = companyAssignments;
    }
  });

  return hasChanges ? { ...state, roleAssignments } : state;
}

function reportEmployeeDirectoryError(message, error) {
  if (employeeDirectoryStatus) {
    employeeDirectoryStatus.textContent = message;
  }
  if (employeeRoleDialogStatus) {
    employeeRoleDialogStatus.textContent = message;
  }
  console.error(message, error);
}

function readEmployeeDirectoryState() {
  try {
    const saved = window.localStorage.getItem(employeeDirectoryStorageKey);
    if (saved === null) {
      return addDemoRoleDefaults(emptyEmployeeDirectoryState());
    }

    const parsed = JSON.parse(saved);
    if (isValidDirectoryState(parsed)) {
      return addDemoRoleDefaults(parsed);
    }

    if (isValidRoleAssignments(parsed, {})) {
      return addDemoRoleDefaults({
        ...emptyEmployeeDirectoryState(),
        roleAssignments: parsed,
      });
    }

    throw new TypeError("Saved employee directory data has an unexpected format.");
  } catch (error) {
    const message =
      error instanceof SyntaxError || error instanceof TypeError
        ? "Saved employee details could not be read. Clear this site's saved data and reload."
        : "Browser storage is unavailable, so employee details could not be loaded.";
    reportEmployeeDirectoryError(message, error);
    return null;
  }
}

function saveEmployeeDirectoryState(state) {
  if (!isValidDirectoryState(state)) {
    reportEmployeeDirectoryError(
      "Employee details could not be saved because the data is invalid.",
      new TypeError("Employee directory data did not pass validation."),
    );
    return false;
  }

  try {
    window.localStorage.setItem(employeeDirectoryStorageKey, JSON.stringify(state));
    return true;
  } catch (error) {
    reportEmployeeDirectoryError(
      "Employee details could not be saved in this browser. Check storage access and try again.",
      error,
    );
    return false;
  }
}

let employeeDirectoryState = readEmployeeDirectoryState();
let activeEmployeeRow = null;
let pendingCustomRoles = [];

function getEmployeeId(row) {
  return row.dataset.employeeId;
}

function getCompanyId(row) {
  return row.dataset.companyId;
}

function getDefaultEmployeeName(row) {
  return row.dataset.defaultName;
}

function getEmployeeName(row) {
  const companyNames = employeeDirectoryState?.employeeNames[getCompanyId(row)];
  return companyNames?.[getEmployeeId(row)] ?? getDefaultEmployeeName(row);
}

function prepareEmployeeRows() {
  employeeRows.forEach((row) => {
    const nameCell = row.querySelector("td");
    if (!nameCell) {
      return;
    }

    const defaultName = nameCell.textContent.trim();
    const name = document.createElement("span");
    name.dataset.employeeName = "";
    name.dataset.defaultName = defaultName;
    name.textContent = defaultName;
    row.dataset.defaultName = defaultName;
    nameCell.replaceChildren(name);
  });
}

function updateEmployeeRow(row) {
  const name = getEmployeeName(row);
  const nameElement = row.querySelector("[data-employee-name]");
  const summary = row.querySelector("[data-role-summary]");
  const editButton = row.querySelector("[data-edit-scheduling-roles]");
  const companyAssignments = employeeDirectoryState?.roleAssignments[getCompanyId(row)];
  const hasSavedRoles =
    companyAssignments !== undefined &&
    Object.prototype.hasOwnProperty.call(companyAssignments, getEmployeeId(row));
  const roles = hasSavedRoles ? companyAssignments[getEmployeeId(row)] : [];

  if (nameElement) {
    nameElement.textContent = name;
  }
  if (summary) {
    summary.textContent = hasSavedRoles ? roles.join(", ") || "None selected" : "Not set";
  }
  if (editButton instanceof HTMLButtonElement) {
    editButton.textContent = "Edit info";
    editButton.setAttribute("aria-label", `Edit profile and schedulable roles for ${name}`);
    editButton.disabled = employeeDirectoryState === null;
  }
}

function renderEmployeeDirectory() {
  employeeRows.forEach(updateEmployeeRow);
}

function rolesForCompany(companyId) {
  return [...builtInSchedulableRoles, ...(pendingCustomRoles.length
    ? pendingCustomRoles
    : employeeDirectoryState?.customRoles[companyId] ?? [])];
}

function selectedRoleValues() {
  return [
    ...(employeeRoleOptions?.querySelectorAll('input[name="schedulableRole"]:checked') ?? []),
  ].map((input) => input.value);
}

function renderRoleOptions(companyId, selectedRoles) {
  if (!employeeRoleOptions) {
    return;
  }

  employeeRoleOptions.replaceChildren();
  rolesForCompany(companyId).forEach((role) => {
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.name = "schedulableRole";
    checkbox.value = role;
    checkbox.checked = selectedRoles.includes(role);
    label.append(checkbox, document.createTextNode(` ${role}`));
    employeeRoleOptions.append(label);
  });
}

function openEmployeeRoleEditor(row) {
  if (
    !(employeeRolesDialog instanceof HTMLDialogElement) ||
    !(employeeRolesForm instanceof HTMLFormElement) ||
    employeeDirectoryState === null
  ) {
    return;
  }

  const employeeId = getEmployeeId(row);
  const companyId = getCompanyId(row);
  if (!employeeId || !companyId) {
    reportEmployeeDirectoryError(
      "This employee profile is missing its company or employee ID, so details cannot be edited.",
      new TypeError("Employee profile is missing directory identifiers."),
    );
    return;
  }

  activeEmployeeRow = row;
  pendingCustomRoles = [...(employeeDirectoryState.customRoles[companyId] ?? [])];
  employeeRolesTitle.textContent = `Edit ${getEmployeeName(row)}`;
  employeeRoleNameInput.value = getEmployeeName(row);
  newSchedulableRoleInput.value = "";
  employeeRoleDialogStatus.textContent = "";
  renderRoleOptions(companyId, employeeDirectoryState.roleAssignments[companyId]?.[employeeId] ?? []);
  employeeRolesDialog.showModal();
}

function addCustomRole() {
  if (!activeEmployeeRow || employeeDirectoryState === null) {
    employeeRoleDialogStatus.textContent = "Open an employee profile before adding a role.";
    return;
  }

  const role = newSchedulableRoleInput.value.trim();
  if (!role) {
    employeeRoleDialogStatus.textContent = "Enter a role name first.";
    newSchedulableRoleInput.focus();
    return;
  }
  if (role.length > 40) {
    employeeRoleDialogStatus.textContent = "Role names must be 40 characters or fewer.";
    newSchedulableRoleInput.focus();
    return;
  }

  const existingRoles = rolesForCompany(getCompanyId(activeEmployeeRow));
  if (existingRoles.some((existingRole) => existingRole.toLowerCase() === role.toLowerCase())) {
    employeeRoleDialogStatus.textContent = "That role already exists for this company.";
    newSchedulableRoleInput.focus();
    return;
  }

  const selectedRoles = selectedRoleValues();
  pendingCustomRoles.push(role);
  renderRoleOptions(getCompanyId(activeEmployeeRow), selectedRoles);
  newSchedulableRoleInput.value = "";
  employeeRoleDialogStatus.textContent = `${role} added to this company's role list. Save changes to keep it.`;
}

function saveEmployeeProfile(event) {
  event.preventDefault();
  if (!(activeEmployeeRow instanceof HTMLTableRowElement) || employeeDirectoryState === null) {
    reportEmployeeDirectoryError(
      "Choose an employee before saving profile changes.",
      new TypeError("No employee is active in the profile editor."),
    );
    return;
  }

  const employeeId = getEmployeeId(activeEmployeeRow);
  const companyId = getCompanyId(activeEmployeeRow);
  const employeeName = employeeRoleNameInput.value.trim();
  const selectedRoles = selectedRoleValues();
  const allowedRoles = new Set(rolesForCompany(companyId));
  if (!employeeId || !companyId || !employeeName || employeeName.length > 60) {
    employeeRoleDialogStatus.textContent = "Enter a valid employee name (1–60 characters) before saving.";
    employeeRoleNameInput.focus();
    return;
  }
  if (!selectedRoles.every((role) => allowedRoles.has(role))) {
    reportEmployeeDirectoryError(
      "One or more selected roles are no longer available. Reload the page and try again.",
      new TypeError("Profile editor submitted an unsupported role."),
    );
    return;
  }

  const roleAssignments = {
    ...employeeDirectoryState.roleAssignments,
    [companyId]: {
      ...(employeeDirectoryState.roleAssignments[companyId] ?? {}),
      [employeeId]: selectedRoles,
    },
  };
  const customRoles = { ...employeeDirectoryState.customRoles };
  if (pendingCustomRoles.length > 0) {
    customRoles[companyId] = [...pendingCustomRoles];
  } else {
    delete customRoles[companyId];
  }

  const companyNames = { ...(employeeDirectoryState.employeeNames[companyId] ?? {}) };
  if (employeeName === getDefaultEmployeeName(activeEmployeeRow)) {
    delete companyNames[employeeId];
  } else {
    companyNames[employeeId] = employeeName;
  }
  const employeeNames = { ...employeeDirectoryState.employeeNames };
  if (Object.keys(companyNames).length > 0) {
    employeeNames[companyId] = companyNames;
  } else {
    delete employeeNames[companyId];
  }

  const nextState = {
    version: employeeDirectoryStorageVersion,
    roleAssignments,
    customRoles,
    employeeNames,
  };
  if (!saveEmployeeDirectoryState(nextState)) {
    return;
  }

  employeeDirectoryState = nextState;
  renderEmployeeDirectory();
  employeeDirectoryStatus.textContent = `Saved profile and schedulable roles for ${employeeName} in this browser.`;
  employeeRoleDialogStatus.textContent = "Changes saved.";
  employeeRolesDialog.close();
}

function appendTestResult(message, passed) {
  const result = document.createElement("li");
  result.dataset.testResult = passed ? "passed" : "failed";
  result.textContent = `${passed ? "PASS" : "FAIL"} — ${message}`;
  employeeTestResults.append(result);
}

function assertEmployeeDemoTest(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function runEmployeeDemoTests() {
  if (
    employeeDirectoryState === null ||
    !(employeeRolesDialog instanceof HTMLDialogElement) ||
    employeeRolesDialog.open
  ) {
    employeeTestStatus.textContent =
      "Close the employee editor and make sure browser storage is available before running tests.";
    return;
  }

  const demoRows = employeeRows.filter((row) => getEmployeeId(row).startsWith("demo-mukaka-employee-"));
  const originalStorage = window.localStorage.getItem(employeeDirectoryStorageKey);
  const originalState = JSON.parse(JSON.stringify(employeeDirectoryState));
  const passedCases = [];
  const addedTestRoles = [];
  let failureMessage = "";
  employeeTestResults.replaceChildren();
  employeeTestResults.hidden = false;
  employeeTestStatus.textContent = "Running reversible tests against all 20 demo profiles…";

  try {
    assertEmployeeDemoTest(demoRows.length === 20, `Expected 20 demo employees, found ${demoRows.length}.`);
    const employeeIds = demoRows.map(getEmployeeId);
    assertEmployeeDemoTest(new Set(employeeIds).size === 20, "Demo employee IDs must be unique.");
    assertEmployeeDemoTest(
      demoRows.every((row) => getCompanyId(row) === "business-mukaka"),
      "All demo employees must belong to Mukaka.",
    );

    demoRows.forEach((row, index) => {
      const originalName = getEmployeeName(row);
      const editButton = row.querySelector("[data-edit-scheduling-roles]");
      assertEmployeeDemoTest(editButton instanceof HTMLButtonElement, `${originalName}: edit control is missing.`);
      editButton.click();
      assertEmployeeDemoTest(employeeRolesDialog.open, `${originalName}: profile editor did not open.`);
      assertEmployeeDemoTest(
        employeeRolesTitle.textContent === `Edit ${originalName}`,
        `${originalName}: profile editor showed the wrong employee.`,
      );

      if (index > 0) {
        const previousTestRole = addedTestRoles[index - 1];
        assertEmployeeDemoTest(
          [...employeeRoleOptions.querySelectorAll('input[name="schedulableRole"]')].some(
            (input) => input.value === previousTestRole,
          ),
          `${originalName}: company custom roles were not shared with the team.`,
        );
      }

      const testName = `Test employee ${String(index + 1).padStart(2, "0")}`;
      employeeRoleNameInput.value = testName;
      let testRole = `Test role ${String(index + 1).padStart(2, "0")}`;
      let suffix = 1;
      const existingRoleNames = rolesForCompany(getCompanyId(row)).map((role) =>
        role.toLowerCase(),
      );
      while (existingRoleNames.includes(testRole.toLowerCase())) {
        testRole = `Test role ${String(index + 1).padStart(2, "0")} ${suffix}`;
        suffix += 1;
      }

      newSchedulableRoleInput.value = testRole;
      addSchedulableRoleButton.click();
      const testRoleInput = [...employeeRoleOptions.querySelectorAll('input[name="schedulableRole"]')]
        .find((input) => input.value === testRole);
      assertEmployeeDemoTest(testRoleInput, `${originalName}: custom role could not be added.`);
      testRoleInput.checked = true;

      const builtInRole = builtInSchedulableRoles[index % builtInSchedulableRoles.length];
      const builtInRoleInput = [...employeeRoleOptions.querySelectorAll('input[name="schedulableRole"]')]
        .find((input) => input.value === builtInRole);
      assertEmployeeDemoTest(builtInRoleInput, `${originalName}: built-in role is missing.`);
      builtInRoleInput.checked = true;

      employeeRolesForm.requestSubmit();
      assertEmployeeDemoTest(!employeeRolesDialog.open, `${originalName}: changes did not save.`);
      assertEmployeeDemoTest(
        getEmployeeName(row) === testName,
        `${originalName}: employee rename was not reflected in the directory.`,
      );

      const savedState = JSON.parse(window.localStorage.getItem(employeeDirectoryStorageKey));
      const savedRoles = savedState.roleAssignments[getCompanyId(row)][getEmployeeId(row)];
      assertEmployeeDemoTest(
        savedState.employeeNames[getCompanyId(row)][getEmployeeId(row)] === testName &&
          savedRoles.includes(testRole) &&
          savedRoles.includes(builtInRole),
        `${originalName}: profile changes or role assignments were not saved.`,
      );
      passedCases.push(`${originalName}: rename, custom role, and role assignment saved independently`);
      addedTestRoles.push(testRole);
    });

    passedCases.forEach((message) => appendTestResult(message, true));
  } catch (error) {
    failureMessage = error.message;
    passedCases.forEach((message) => appendTestResult(message, true));
    appendTestResult(failureMessage, false);
  } finally {
    if (employeeRolesDialog.open) {
      employeeRolesDialog.close();
    }
    activeEmployeeRow = null;
    pendingCustomRoles = [];
    try {
      if (originalStorage === null) {
        window.localStorage.removeItem(employeeDirectoryStorageKey);
      } else {
        window.localStorage.setItem(employeeDirectoryStorageKey, originalStorage);
      }
      employeeDirectoryState = originalState;
      renderEmployeeDirectory();
      employeeDirectoryStatus.textContent =
        "Demo test changes were restored; saved employee data is unchanged.";
    } catch (error) {
      reportEmployeeDirectoryError(
        "The test run could not restore saved employee data. Reload the page and check browser storage.",
        error,
      );
      appendTestResult("Original browser data could not be restored", false);
      failureMessage = failureMessage || "Original browser data could not be restored.";
    }
  }

  if (failureMessage) {
    employeeTestStatus.textContent = `${passedCases.length} of 20 employee cases passed. Review the failed case above.`;
  } else {
    employeeTestStatus.textContent =
      "All 20 employee cases passed. Temporary names and role selections were restored.";
  }
}

prepareEmployeeRows();
renderEmployeeDirectory();

employeeRows.forEach((row) => {
  const button = row.querySelector("[data-edit-scheduling-roles]");
  if (button instanceof HTMLButtonElement) {
    button.addEventListener("click", () => openEmployeeRoleEditor(row));
  }
});

if (employeeRolesForm instanceof HTMLFormElement) {
  employeeRolesForm.addEventListener("submit", saveEmployeeProfile);
}

if (addSchedulableRoleButton instanceof HTMLButtonElement) {
  addSchedulableRoleButton.addEventListener("click", addCustomRole);
}

if (
  cancelEmployeeRolesButton instanceof HTMLButtonElement &&
  employeeRolesDialog instanceof HTMLDialogElement
) {
  cancelEmployeeRolesButton.addEventListener("click", () => employeeRolesDialog.close());
}

if (runEmployeeTestsButton instanceof HTMLButtonElement) {
  runEmployeeTestsButton.addEventListener("click", runEmployeeDemoTests);
}

window.addEventListener("storage", (event) => {
  if (event.key !== employeeDirectoryStorageKey) {
    return;
  }

  employeeDirectoryState = readEmployeeDirectoryState();
  renderEmployeeDirectory();
});
