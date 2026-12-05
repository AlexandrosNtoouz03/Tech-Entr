const managerStatus = document.querySelector("#workforce-page-status");
const managerTimesheets = document.querySelector("#manager-timesheets");
const employeeAccounts = document.querySelector("#manager-employee-accounts");
const addEmployeeForm = document.querySelector("#add-employee-directory-form");

function managerElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

async function managerRequest(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers ?? {}),
    },
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || "The manager action could not be completed.");
  }
  return result;
}

function displayTime(value) {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function durationLabel(minutes) {
  if (!Number.isFinite(minutes) || minutes < 0) {
    return "—";
  }
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function totalBreakMinutes(breaks) {
  return (Array.isArray(breaks) ? breaks : []).reduce((total, pause) => {
    const start = Date.parse(pause.start);
    const end = Date.parse(pause.end);
    return Number.isFinite(start) && Number.isFinite(end) && end >= start
      ? total + end - start
      : total;
  }, 0) / 60000;
}

function renderTimesheets(entries) {
  managerTimesheets.replaceChildren();
  if (entries.length === 0) {
    managerTimesheets.append(managerElement("p", "empty-state", "No timesheets are waiting for approval."));
    return;
  }
  entries.forEach((entry) => {
    const card = managerElement("article", "timesheet-card");
    const header = managerElement("div", "timesheet-card-header");
    header.append(
      managerElement("h3", "", entry.employee_name),
      managerElement("span", "workforce-status", "pending approval"),
    );
    const meta = managerElement(
      "p",
      "timesheet-meta",
      `Clock in ${displayTime(entry.clock_in)} · Clock out ${displayTime(entry.clock_out)} · Breaks ${durationLabel(Math.floor(totalBreakMinutes(entry.breaks)))} · Worked ${durationLabel(entry.worked_minutes)}`,
    );
    const form = managerElement("form", "timesheet-review");
    const noteLabel = managerElement("label", "form-field", "Note (required when rejecting)");
    const note = document.createElement("textarea");
    note.maxLength = 500;
    note.name = "note";
    noteLabel.append(note);
    const approveButton = managerElement("button", "button button-dark", "Approve hours");
    approveButton.type = "button";
    const rejectButton = managerElement("button", "employee-role-button", "Reject with note");
    rejectButton.type = "button";
    const status = managerElement("p", "form-status");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    form.append(noteLabel, approveButton, rejectButton, status);

    const decide = async (decision) => {
      approveButton.disabled = true;
      rejectButton.disabled = true;
      status.textContent = "Saving your decision…";
      try {
        await managerRequest(`/api/manager/timesheets/${encodeURIComponent(entry.id)}/decision`, {
          method: "POST",
          body: JSON.stringify({ decision, note: note.value }),
        });
        await loadManagerTimesheets();
      } catch (error) {
        status.textContent = error.message;
        approveButton.disabled = false;
        rejectButton.disabled = false;
      }
    };
    approveButton.addEventListener("click", () => decide("approved"));
    rejectButton.addEventListener("click", () => decide("rejected"));
    card.append(header, meta, form);
    managerTimesheets.append(card);
  });
}

async function loadManagerTimesheets() {
  if (!(managerTimesheets instanceof HTMLElement)) {
    return;
  }
  try {
    const result = await managerRequest("/api/manager/timesheets");
    renderTimesheets(result.entries);
  } catch (error) {
    managerTimesheets.replaceChildren(managerElement("p", "empty-state", error.message));
  }
}

async function loadEmployeeAccounts() {
  if (!(employeeAccounts instanceof HTMLElement)) {
    return;
  }
  employeeAccounts.replaceChildren(managerElement("p", "empty-state", "Loading employee accounts…"));
  try {
    const result = await managerRequest("/api/manager/employees");
    employeeAccounts.replaceChildren();
    result.employees.forEach((employee) => {
      const row = managerElement("form", "account-setup-row");
      row.dataset.employeeId = employee.id;
      row.append(managerElement("strong", "", employee.name));
      const email = document.createElement("input");
      email.type = "email";
      email.name = "email";
      email.autocomplete = "email";
      email.maxLength = 254;
      email.required = true;
      email.placeholder = "Employee work email";
      email.value = employee.email;
      email.disabled = employee.hasAccount;
      email.setAttribute("aria-label", `Work email for ${employee.name}`);
      row.append(email);
      if (employee.hasAccount) {
        row.append(managerElement("span", "workforce-status", "Account active"));
      } else {
        const button = managerElement(
          "button",
          "employee-role-button",
          employee.isEligible ? "Update approved email" : "Add to directory",
        );
        button.type = "submit";
        row.append(button);
        if (employee.isEligible) {
          row.append(managerElement("span", "workforce-status", "Eligible to register"));
        }
      }
      if (!employee.hasAccount) {
        row.addEventListener("submit", async (event) => {
          event.preventDefault();
          const button = row.querySelector('button[type="submit"]');
          button.disabled = true;
          if (managerStatus) {
            managerStatus.textContent = `Updating the employee directory for ${employee.name}…`;
          }
          try {
            await managerRequest(
              `/api/manager/employees/${encodeURIComponent(employee.id)}/directory`,
              {
                method: "PUT",
                body: JSON.stringify({ email: email.value }),
              },
            );
            if (managerStatus) {
              managerStatus.textContent = `${employee.name} can now register using that email address.`;
            }
            await loadEmployeeAccounts();
          } catch (error) {
            if (managerStatus) {
              managerStatus.textContent = error.message;
            }
            button.disabled = false;
          }
        });
      }
      employeeAccounts.append(row);
    });
  } catch (error) {
    employeeAccounts.replaceChildren(managerElement("p", "empty-state", error.message));
  }
}

addEmployeeForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!(addEmployeeForm instanceof HTMLFormElement)) {
    return;
  }
  const submitButton = addEmployeeForm.querySelector('button[type="submit"]');
  const formData = new FormData(addEmployeeForm);
  submitButton.disabled = true;
  if (managerStatus) {
    managerStatus.textContent = "Adding employee to the approved directory…";
  }
  try {
    const employee = await managerRequest("/api/manager/employees/directory", {
      method: "POST",
      body: JSON.stringify({
        name: formData.get("name"),
        email: formData.get("email"),
      }),
    });
    addEmployeeForm.reset();
    if (managerStatus) {
      managerStatus.textContent = `${employee.name} can now register using that company email.`;
    }
    await loadEmployeeAccounts();
  } catch (error) {
    if (managerStatus) {
      managerStatus.textContent = error.message;
    }
  } finally {
    submitButton.disabled = false;
  }
});

document.querySelector("#refresh-timesheets")?.addEventListener("click", loadManagerTimesheets);

window.workforceSessionReady?.then((identity) => {
  if (identity?.role === "manager") {
    loadManagerTimesheets();
    loadEmployeeAccounts();
  }
});
