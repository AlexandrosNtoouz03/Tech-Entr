const timeclockState = document.querySelector("#timeclock-state");
const timeclockStatus = document.querySelector("#timeclock-action-status");
const entryList = document.querySelector("#employee-time-entries");
const clockInButton = document.querySelector("#clock-in-button");
const breakStartButton = document.querySelector("#break-start-button");
const breakEndButton = document.querySelector("#break-end-button");
const clockOutButton = document.querySelector("#clock-out-button");
const passwordPanel = document.querySelector("#password-panel");
const passwordForm = document.querySelector("#password-change-form");
const passwordStatus = document.querySelector("#password-change-status");
const shiftClock = document.querySelector("#shift-clock");

function timeclockElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

function formatLocalTime(value) {
  if (!value) {
    return "—";
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "—"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(parsed);
}

function formatDuration(minutes) {
  if (!Number.isFinite(minutes) || minutes < 0) {
    return "—";
  }
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}m`;
}

async function timeclockRequest(url, options = {}) {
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
    throw new Error(result.error || "The time clock could not complete that action.");
  }
  return result;
}

function createDateTimeField(labelText, value) {
  const label = timeclockElement("label", "form-field", labelText);
  const input = document.createElement("input");
  input.type = "datetime-local";
  input.required = true;
  const date = new Date(value);
  if (!Number.isNaN(date.getTime())) {
    const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    input.value = localDate.toISOString().slice(0, 16);
  }
  label.append(input);
  return { label, input };
}

function renderCorrectionForm(entry) {
  const form = timeclockElement("form", "workforce-form correction-form");
  const clockIn = createDateTimeField("Correct clock-in time", entry.clock_in);
  const clockOut = createDateTimeField("Correct clock-out time", entry.clock_out);
  const breakContainer = timeclockElement("div", "correction-breaks");
  const addBreakButton = timeclockElement("button", "employee-role-button", "Add break period");
  addBreakButton.type = "button";

  const appendBreakFields = (pause) => {
    const row = timeclockElement("div", "correction-break-row");
    const start = createDateTimeField("Break started", pause?.start ?? entry.clock_in);
    const end = createDateTimeField("Break ended", pause?.end ?? entry.clock_in);
    if (!pause) {
      start.input.value = "";
      end.input.value = "";
    }
    start.input.required = false;
    end.input.required = false;
    const removeButton = timeclockElement("button", "employee-role-cancel", "Remove");
    removeButton.type = "button";
    removeButton.addEventListener("click", () => row.remove());
    row.append(start.label, end.label, removeButton);
    breakContainer.append(row);
  };

  (Array.isArray(entry.breaks) ? entry.breaks : []).forEach(appendBreakFields);
  addBreakButton.addEventListener("click", () => appendBreakFields(null));

  const saveButton = timeclockElement("button", "button button-dark", "Correct and resubmit");
  saveButton.type = "submit";
  const formStatus = timeclockElement("p", "form-status");
  formStatus.setAttribute("role", "status");
  formStatus.setAttribute("aria-live", "polite");
  form.append(
    clockIn.label,
    clockOut.label,
    timeclockElement("p", "correction-break-help", "Update the shift times or recorded break periods, then send the corrected hours back for approval."),
    breakContainer,
    addBreakButton,
    saveButton,
    formStatus,
  );
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    formStatus.textContent = "Resubmitting…";
    try {
      const localToIso = (value) => new Date(value).toISOString();
      const breaks = [...breakContainer.querySelectorAll(".correction-break-row")]
        .map((row) => {
          const inputs = row.querySelectorAll('input[type="datetime-local"]');
          if (!inputs[0].value || !inputs[1].value) {
            throw new Error("Complete both times for each break, or remove that break.");
          }
          return { start: localToIso(inputs[0].value), end: localToIso(inputs[1].value) };
        });
      await timeclockRequest(`/api/timeclock/entries/${encodeURIComponent(entry.id)}/resubmit`, {
        method: "POST",
        body: JSON.stringify({
          clockIn: localToIso(clockIn.input.value),
          clockOut: localToIso(clockOut.input.value),
          breaks,
        }),
      });
      await loadTimeclock();
    } catch (error) {
      formStatus.textContent = error.message;
      submit.disabled = false;
    }
  });
  return form;
}

function renderEntryList(entries) {
  if (!(entryList instanceof HTMLElement)) {
    return;
  }
  entryList.replaceChildren();
  if (entries.length === 0) {
    entryList.append(timeclockElement("p", "empty-state", "No shifts have been recorded yet."));
    return;
  }
  entries.forEach((entry) => {
    const card = timeclockElement("article", "timesheet-card");
    const header = timeclockElement("div", "timesheet-card-header");
    const title = timeclockElement("h3", "", formatLocalTime(entry.clock_in));
    const status = timeclockElement("span", "workforce-status", entry.status.replaceAll("_", " "));
    status.dataset.status = entry.status;
    header.append(title, status);
    const breakMinutes = (Array.isArray(entry.breaks) ? entry.breaks : []).reduce((total, pause) => {
      const start = Date.parse(pause.start);
      const end = Date.parse(pause.end);
      return Number.isFinite(start) && Number.isFinite(end) && end >= start
        ? total + end - start
        : total;
    }, 0);
    const meta = timeclockElement(
      "p",
      "timesheet-meta",
      `Clock in ${formatLocalTime(entry.clock_in)} · Clock out ${formatLocalTime(entry.clock_out)} · Breaks ${formatDuration(Math.floor(breakMinutes / 60000))} · Worked ${formatDuration(entry.worked_minutes)}`,
    );
    card.append(header, meta);
    if (entry.manager_note) {
      card.append(timeclockElement("p", "prototype-note", `Manager note: ${entry.manager_note}`));
    }
    if (entry.status === "rejected" && !window.fieldworkIdentity?.mustChangePassword) {
      card.append(renderCorrectionForm(entry));
    }
    entryList.append(card);
  });
}

async function loadTimeclock() {
  try {
    const result = await timeclockRequest("/api/timeclock/entries");
    const entries = result.entries;
    renderEntryList(entries);
    const active = entries.find((entry) => entry.status === "active" || entry.status === "on_break");
    const needsPassword = window.fieldworkIdentity?.mustChangePassword === true;
    if (passwordPanel) {
      passwordPanel.hidden = !needsPassword;
    }
    if (clockInButton instanceof HTMLButtonElement) {
      clockInButton.hidden = Boolean(active);
      clockInButton.disabled = needsPassword;
    }
    if (breakStartButton instanceof HTMLButtonElement) {
      breakStartButton.hidden = active?.status !== "active";
      breakStartButton.disabled = needsPassword;
    }
    if (breakEndButton instanceof HTMLButtonElement) {
      breakEndButton.hidden = active?.status !== "on_break";
      breakEndButton.disabled = needsPassword;
    }
    if (clockOutButton instanceof HTMLButtonElement) {
      clockOutButton.hidden = !active;
      clockOutButton.disabled = needsPassword || active?.status === "on_break";
    }
    if (timeclockState) {
      if (needsPassword) {
        timeclockState.textContent = "Change your temporary password to enable the time clock.";
      } else if (active?.status === "on_break") {
        timeclockState.textContent = `On a break since ${formatLocalTime(active.current_break_started_at)}. End the break before you end your shift.`;
      } else if (active) {
        timeclockState.textContent = `Shift started ${formatLocalTime(active.clock_in)}.`;
      } else {
        timeclockState.textContent = "No active shift. Start your shift when you arrive at work.";
      }
    }
  } catch (error) {
    if (timeclockStatus) {
      timeclockStatus.textContent = error.message;
    }
  }
}

async function performClockAction(action) {
  const button = {
    "clock-in": clockInButton,
    "break-start": breakStartButton,
    "break-end": breakEndButton,
    "clock-out": clockOutButton,
  }[action];
  if (button instanceof HTMLButtonElement) {
    button.disabled = true;
  }
  if (timeclockStatus) {
    timeclockStatus.textContent = "Saving your time…";
  }
  try {
    await timeclockRequest(`/api/timeclock/${action}`, {
      method: "POST",
      body: "{}",
    });
    if (timeclockStatus) {
      timeclockStatus.textContent =
        action === "clock-out"
          ? "Your hours were submitted to your manager for approval."
          : "Time updated.";
    }
    await loadTimeclock();
  } catch (error) {
    if (timeclockStatus) {
      timeclockStatus.textContent = error.message;
    }
    if (button instanceof HTMLButtonElement) {
      button.disabled = false;
    }
  }
}

clockInButton?.addEventListener("click", () => performClockAction("clock-in"));
breakStartButton?.addEventListener("click", () => performClockAction("break-start"));
breakEndButton?.addEventListener("click", () => performClockAction("break-end"));
clockOutButton?.addEventListener("click", () => {
  if (window.confirm("End your shift and submit the recorded hours for manager approval?")) {
    performClockAction("clock-out");
  }
});

passwordForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = passwordForm.querySelector('button[type="submit"]');
  const formData = new FormData(passwordForm);
  if (submitButton instanceof HTMLButtonElement) {
    submitButton.disabled = true;
  }
  if (passwordStatus) {
    passwordStatus.textContent = "Updating password…";
  }
  try {
    const result = await timeclockRequest("/api/auth/password", {
      method: "POST",
      body: JSON.stringify({ password: formData.get("password") }),
    });
    window.fieldworkIdentity = result.identity;
    passwordForm.reset();
    if (passwordStatus) {
      passwordStatus.textContent = "Password updated. The time clock is ready.";
    }
    await loadTimeclock();
  } catch (error) {
    if (passwordStatus) {
      passwordStatus.textContent = error.message;
    }
  } finally {
    if (submitButton instanceof HTMLButtonElement) {
      submitButton.disabled = false;
    }
  }
});

if (shiftClock) {
  const updateClock = () => {
    shiftClock.textContent = new Intl.DateTimeFormat(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date());
  };
  updateClock();
  window.setInterval(updateClock, 1000);
}

window.workforceSessionReady?.then((identity) => {
  if (identity?.role === "employee") {
    loadTimeclock();
  }
});
