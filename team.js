const availabilityStorageKey = "fieldwork-employee-unavailability-v1";
const timetableGrid = document.querySelector("#timetable-grid");
const managerCalendarGrid = document.querySelector("#manager-calendar-grid");
const managerCalendarPeriodLabel = document.querySelector("#manager-calendar-period-label");
const managerPreviousPeriodButton = document.querySelector("#manager-previous-period");
const managerCurrentPeriodButton = document.querySelector("#manager-current-period");
const managerNextPeriodButton = document.querySelector("#manager-next-period");
const managerWeekViewButton = document.querySelector("#manager-week-view");
const managerMonthViewButton = document.querySelector("#manager-month-view");
const availabilityForm = document.querySelector("#availability-form");
const employeeAvailabilityList = document.querySelector("#availability-list");
const managerAvailabilityList = document.querySelector("#manager-availability-list");
const allDayInput = document.querySelector("#all-day");
const timeFields = document.querySelector("#time-fields");
const startTimeInput = document.querySelector("#unavailable-from");
const endTimeInput = document.querySelector("#unavailable-until");
const scheduleStatus = document.querySelector("#schedule-status");
const timetableStatus = document.querySelector("#timetable-status");
const schedulerForm = document.querySelector(".scheduler-form");
const schedulePreviewEmpty = document.querySelector("#schedule-preview-empty");
const scheduleDraftSummary = document.querySelector("#schedule-draft-summary");
const scheduleDraftAssignmentSection = document.querySelector(
  "#schedule-draft-assignment-section",
);
const scheduleDraftAssignments = document.querySelector("#schedule-draft-assignments");
const publishScheduleDraftButton = document.querySelector("#publish-schedule-draft");
const teamworkPreferenceList = document.querySelector("#teamwork-preference-list");
const addTeamworkGroupButton = document.querySelector("#add-teamwork-group");
const staffingSlotList = document.querySelector("#staffing-slot-list");
const addStaffingSlotButton = document.querySelector("#add-staffing-slot");
const saveTeamSchedulingSettingsButton = document.querySelector(
  "#save-team-scheduling-settings",
);
const teamSchedulingSettingsStatus = document.querySelector(
  "#team-scheduling-settings-status",
);
const teamSchedulingSettingsStorageKey = "fieldwork-team-scheduling-settings-v1";
const builtInSchedulingRoles = [
  "Barista",
  "Counter assistant",
  "Front of house",
  "Kitchen assistant",
  "Waiter / Waitress",
];
const scheduleWeekdays = [
  { label: "Monday", dayOffset: 4 },
  { label: "Tuesday", dayOffset: 5 },
  { label: "Wednesday", dayOffset: 6 },
  { label: "Thursday", dayOffset: 0 },
  { label: "Friday", dayOffset: 1 },
  { label: "Saturday", dayOffset: 2 },
  { label: "Sunday", dayOffset: 3 },
];
const demoSchedulingEmployeeIds = new Set([
  "employee-thomas-watson",
  ...Array.from(
    { length: 20 },
    (_, index) => `demo-mukaka-employee-${String(index + 1).padStart(2, "0")}`,
  ),
]);
let schedulingEmployees = [];
let schedulingRoles = [...builtInSchedulingRoles];
let publishedScheduleAssignments = [];
let latestScheduleDraft = null;

function createTeamText(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  element.textContent = text;
  return element;
}

function toDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseLocalDate(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function addDays(date, amount) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function getMonday(date) {
  const monday = new Date(date);
  monday.setHours(12, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

function formatLongDate(dateKey) {
  return new Intl.DateTimeFormat("en", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(parseLocalDate(dateKey));
}

function formatShortDate(date) {
  return new Intl.DateTimeFormat("en", { day: "numeric", month: "short" }).format(date);
}

function formatWeekRange(start) {
  const end = addDays(start, 6);
  const rangeStart =
    start < scheduleStartDate && end >= scheduleStartDate ? scheduleStartDate : start;
  const startLabel = new Intl.DateTimeFormat("en", { day: "numeric", month: "short" }).format(
    rangeStart,
  );
  const endLabel = new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(end);
  return `${startLabel} – ${endLabel}`;
}

const scheduleStartDate = new Date(2026, 9, 1, 12);
let displayedDate = timetableGrid ? new Date() : new Date(scheduleStartDate);
let timetableView = "week";

function readDemoEmployeeNames() {
  try {
    const saved = window.localStorage.getItem("fieldwork-employee-scheduling-roles-v1");
    if (saved === null) {
      return {};
    }

    const directoryState = JSON.parse(saved);
    if (
      typeof directoryState !== "object" ||
      directoryState === null ||
      Array.isArray(directoryState)
    ) {
      throw new TypeError("Saved employee directory data has an unexpected format.");
    }
    if (directoryState.version !== 1) {
      return {};
    }

    const companyNames = directoryState.employeeNames?.["business-mukaka"] ?? {};
    if (
      typeof companyNames !== "object" ||
      companyNames === null ||
      Array.isArray(companyNames) ||
      Object.entries(companyNames).some(
        ([employeeId, name]) =>
          !employeeId ||
          typeof name !== "string" ||
          name.trim() !== name ||
          name.length === 0 ||
          name.length > 60,
      )
    ) {
      throw new TypeError("Saved employee names have an unexpected format.");
    }
    return companyNames;
  } catch (error) {
    const status = document.querySelector("#schedule-status");
    if (status) {
      status.textContent =
        "Saved employee names could not be read. Clear this site's saved data and reload.";
    }
    console.error("Saved employee names could not be read for the schedule preview.", error);
    return {};
  }
}

function getManagerScheduleAssignments() {
  if (!latestScheduleDraft) {
    return publishedScheduleAssignments;
  }
  return [
    ...publishedScheduleAssignments.filter(
      (assignment) =>
        assignment.date < latestScheduleDraft.startDate ||
        assignment.date > latestScheduleDraft.endDate,
    ),
    ...latestScheduleDraft.shifts,
  ];
}

function getEmployeeScheduleAssignments() {
  const employeeId = document.body.dataset.employeeId;
  return publishedScheduleAssignments
    .filter((assignment) => assignment.employeeId === employeeId)
    .map((assignment) => ({
      date: assignment.date,
      title: assignment.role,
      time: assignment.time ?? `${assignment.startTime}–${assignment.endTime}`,
      business: assignment.business,
    }));
}

async function requestScheduleApi(url, options = {}) {
  const headers = {
    Accept: "application/json",
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...options.headers,
  };
  const response = await fetch(url, { ...options, headers });
  const responseText = await response.text();
  let result;
  try {
    result = JSON.parse(responseText);
  } catch {
    throw new Error(
      response.ok
        ? "The scheduling service returned an invalid response."
        : responseText || `The scheduling service returned HTTP ${response.status}.`,
    );
  }
  if (!response.ok) {
    throw new Error(result.error ?? `The scheduling service returned HTTP ${response.status}.`);
  }
  return result;
}

function getManagerScheduleRequestData() {
  const companyId = document.body.dataset.companyId;
  if (companyId !== "business-mukaka") {
    throw new Error("The current demo manager is not linked to Mukaka.");
  }

  let roleAssignments = {};
  let employeeNames = {};
  const serializedDirectory = window.localStorage.getItem(
    "fieldwork-employee-scheduling-roles-v1",
  );
  if (serializedDirectory !== null) {
    const savedDirectory = JSON.parse(serializedDirectory);
    if (
      typeof savedDirectory !== "object" ||
      savedDirectory === null ||
      Array.isArray(savedDirectory)
    ) {
      throw new TypeError("Saved employee directory data has an unexpected format.");
    }

    if (savedDirectory.version === 1) {
      roleAssignments = savedDirectory.roleAssignments?.[companyId] ?? {};
      employeeNames = savedDirectory.employeeNames?.[companyId] ?? {};
    } else {
      roleAssignments = savedDirectory[companyId] ?? {};
    }
  }

  const filterKnownEmployees = (records) => {
    if (typeof records !== "object" || records === null || Array.isArray(records)) {
      throw new TypeError("Saved employee directory data has an unexpected format.");
    }
    return Object.fromEntries(
      Object.entries(records).filter(([employeeId]) =>
        demoSchedulingEmployeeIds.has(employeeId),
      ),
    );
  };

  const teamSettings = readSavedTeamSchedulingSettings();
  return {
    roleAssignments: filterKnownEmployees(roleAssignments),
    employeeNames: filterKnownEmployees(employeeNames),
    availability: allAvailabilityEntries.filter(
      (entry) => entry.companyId === companyId,
    ),
    staffingSlots: teamSettings.staffingSlots,
    teamworkPreferences: teamSettings.teamworkPreferences,
  };
}

function validateTeamSchedulingSettings(teamworkPreferences, staffingSlots) {
  if (
    !Array.isArray(teamworkPreferences) ||
    teamworkPreferences.length > 210 ||
    !Array.isArray(staffingSlots) ||
    staffingSlots.length > 28
  ) {
    throw new TypeError("Team scheduling preferences contain too many or invalid entries.");
  }

  const seenTeams = new Set();
  const normalizedPreferences = teamworkPreferences.map((preference) => {
    if (
      typeof preference !== "object" ||
      preference === null ||
      Array.isArray(preference) ||
      !Array.isArray(preference.employeeIds) ||
      preference.employeeIds.length < 2 ||
      preference.employeeIds.length > demoSchedulingEmployeeIds.size ||
      preference.employeeIds.some(
        (employeeId) => !demoSchedulingEmployeeIds.has(employeeId),
      ) ||
      new Set(preference.employeeIds).size !== preference.employeeIds.length ||
      !Number.isInteger(preference.priority) ||
      preference.priority < 1 ||
      preference.priority > 5
    ) {
      throw new TypeError("Rank a group of at least two different Mukaka employees from 1 to 5.");
    }

    const employeeIds = [...preference.employeeIds].sort();
    const groupKey = employeeIds.join(":");
    if (seenTeams.has(groupKey)) {
      throw new TypeError("A coworker group can only have one teamwork ranking.");
    }
    seenTeams.add(groupKey);
    return { employeeIds, priority: preference.priority };
  });

  const normalizedSlots = staffingSlots.map((slot) => {
    if (
      typeof slot !== "object" ||
      slot === null ||
      Array.isArray(slot) ||
      !Number.isInteger(slot.dayOffset) ||
      slot.dayOffset < 0 ||
      slot.dayOffset > 6 ||
      typeof slot.role !== "string" ||
      slot.role.trim() !== slot.role ||
      slot.role.length === 0 ||
      slot.role.length > 40 ||
      typeof slot.startTime !== "string" ||
      typeof slot.endTime !== "string" ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.startTime) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.endTime)
    ) {
      throw new TypeError("Set a weekday, role, and valid start and end times for each extra shift.");
    }
    const toMinutes = (time) => {
      const [hours, minutes] = time.split(":").map(Number);
      return hours * 60 + minutes;
    };
    if (toMinutes(slot.endTime) <= toMinutes(slot.startTime)) {
      throw new TypeError("Each extra shift must end after it starts.");
    }
    return {
      dayOffset: slot.dayOffset,
      role: slot.role,
      startTime: slot.startTime,
      endTime: slot.endTime,
    };
  });

  return {
    teamworkPreferences: normalizedPreferences,
    staffingSlots: normalizedSlots,
  };
}

function readSavedTeamSchedulingSettings() {
  const serialized = window.localStorage.getItem(teamSchedulingSettingsStorageKey);
  if (serialized === null) {
    return { teamworkPreferences: [], staffingSlots: [] };
  }
  const saved = JSON.parse(serialized);
  if (
    typeof saved !== "object" ||
    saved === null ||
    Array.isArray(saved) ||
    ![1, 2].includes(saved.version)
  ) {
    throw new TypeError("Saved teamwork and staffing preferences have an unexpected format.");
  }
  const teamworkPreferences =
    saved.version === 1
    ? saved.teamworkPreferences.map((preference) => ({
          employeeIds:
            preference.employeeIds ??
            [preference.employeeAId, preference.employeeBId],
          priority: preference.priority,
        }))
      : saved.teamworkPreferences;
  return validateTeamSchedulingSettings(
    teamworkPreferences,
    saved.staffingSlots,
  );
}

function readCompanyCustomSchedulingRoles() {
  const serialized = window.localStorage.getItem(
    "fieldwork-employee-scheduling-roles-v1",
  );
  if (serialized === null) {
    return [];
  }
  const saved = JSON.parse(serialized);
  if (typeof saved !== "object" || saved === null || Array.isArray(saved)) {
    throw new TypeError("Saved employee directory data has an unexpected format.");
  }
  if (saved.version !== 1) {
    return [];
  }
  const roles = saved.customRoles?.["business-mukaka"] ?? [];
  if (
    !Array.isArray(roles) ||
    roles.some(
      (role) =>
        typeof role !== "string" ||
        role.trim() !== role ||
        role.length === 0 ||
        role.length > 40,
    ) ||
    new Set(roles).size !== roles.length
  ) {
    throw new TypeError("Saved company roles have an unexpected format.");
  }
  return roles;
}

function renderTeamworkPreferenceRow(preference = {}) {
  if (!(teamworkPreferenceList instanceof HTMLElement)) {
    return;
  }
  teamworkPreferenceList.querySelector(".empty-state")?.remove();
  const row = document.createElement("div");
  row.className = "teamwork-preference-row";
  const memberList = document.createElement("div");
  memberList.className = "teamwork-preference-members";
  let memberIds =
    Array.isArray(preference.employeeIds) && preference.employeeIds.length >= 2
      ? [...preference.employeeIds]
      : ["", ""];
  const renderMembers = () => {
    memberList.replaceChildren();
    memberIds.forEach((employeeId, index) => {
      const memberRow = document.createElement("div");
      memberRow.className = "teamwork-member-row";
      const select = document.createElement("select");
      select.setAttribute("aria-label", `Preferred team member ${index + 1}`);
      select.dataset.teamMember = "";
      select.append(new Option("Choose an employee", ""));
      schedulingEmployees.forEach((employee) => {
        select.append(new Option(employee.name, employee.id));
      });
      select.value = employeeId;
      select.addEventListener("change", () => {
        memberIds[index] = select.value;
      });
      memberRow.append(select);
      if (memberIds.length > 2) {
        const removeMember = createTeamText("button", "button button-light", "Remove member");
        removeMember.type = "button";
        removeMember.addEventListener("click", () => {
          memberIds.splice(index, 1);
          renderMembers();
        });
        memberRow.append(removeMember);
      }
      memberList.append(memberRow);
    });
    memberList.append(addMemberButton);
    addMemberButton.disabled = memberIds.length >= demoSchedulingEmployeeIds.size;
  };
  const addMemberButton = createTeamText("button", "button button-light", "Add member");
  addMemberButton.type = "button";
  addMemberButton.addEventListener("click", () => {
    if (memberIds.length < demoSchedulingEmployeeIds.size) {
      memberIds.push("");
      renderMembers();
    }
  });
  renderMembers();
  row.append(memberList);

  const priority = document.createElement("select");
  priority.dataset.teamPriority = "";
  priority.setAttribute("aria-label", "Teamwork priority, 1 is highest");
  const priorityLabels = ["highest", "high", "normal", "low", "lowest"];
  priorityLabels.forEach((label, index) => {
    priority.append(new Option(`${index + 1} · ${label}`, String(index + 1)));
  });
  priority.value = String(preference.priority ?? 1);
  row.append(priority);

  const remove = createTeamText("button", "button button-light", "Remove team");
  remove.type = "button";
  remove.addEventListener("click", () => {
    row.remove();
    renderEmptyTeamSettingsMessages();
  });
  row.append(remove);
  teamworkPreferenceList.append(row);
}

function renderStaffingSlotRow(slot = {}) {
  if (!(staffingSlotList instanceof HTMLElement)) {
    return;
  }
  staffingSlotList.querySelector(".empty-state")?.remove();
  const row = document.createElement("div");
  row.className = "staffing-slot-row";

  const day = document.createElement("select");
  day.setAttribute("aria-label", "Additional shift weekday");
  day.dataset.staffingDay = "";
  scheduleWeekdays.forEach((weekday) => {
    day.append(new Option(weekday.label, String(weekday.dayOffset)));
  });
  day.value = String(slot.dayOffset ?? 4);

  const role = document.createElement("select");
  role.setAttribute("aria-label", "Additional shift role");
  role.dataset.staffingRole = "";
  schedulingRoles.forEach((name) => role.append(new Option(name, name)));
  role.value = slot.role ?? schedulingRoles[0];

  const startTime = document.createElement("input");
  startTime.type = "time";
  startTime.value = slot.startTime ?? "16:00";
  startTime.setAttribute("aria-label", "Additional shift start time");
  startTime.dataset.staffingStart = "";

  const endTime = document.createElement("input");
  endTime.type = "time";
  endTime.value = slot.endTime ?? "22:00";
  endTime.setAttribute("aria-label", "Additional shift end time");
  endTime.dataset.staffingEnd = "";

  const remove = createTeamText("button", "button button-light", "Remove");
  remove.type = "button";
  remove.addEventListener("click", () => {
    row.remove();
    renderEmptyTeamSettingsMessages();
  });
  row.append(day, role, startTime, endTime, remove);
  staffingSlotList.append(row);
}

function renderEmptyTeamSettingsMessages() {
  if (
    teamworkPreferenceList instanceof HTMLElement &&
    !teamworkPreferenceList.querySelector(".teamwork-preference-row")
  ) {
    teamworkPreferenceList.replaceChildren(
      createTeamText("p", "empty-state", "No preferred coworker groups have been ranked."),
    );
  }
  if (
    staffingSlotList instanceof HTMLElement &&
    !staffingSlotList.querySelector(".staffing-slot-row")
  ) {
    staffingSlotList.replaceChildren(
      createTeamText("p", "empty-state", "No additional staffing slots have been added."),
    );
  }
}

function readTeamSchedulingFormSettings() {
  const teamworkPreferences = [
    ...(teamworkPreferenceList?.querySelectorAll(".teamwork-preference-row") ?? []),
  ].map((row) => ({
    employeeIds: [
      ...row.querySelectorAll("[data-team-member]"),
    ].map((select) => select.value),
    priority: Number(row.querySelector("[data-team-priority]")?.value),
  }));
  const staffingSlots = [
    ...(staffingSlotList?.querySelectorAll(".staffing-slot-row") ?? []),
  ].map((row) => ({
    dayOffset: Number(row.querySelector("[data-staffing-day]")?.value),
    role: row.querySelector("[data-staffing-role]")?.value,
    startTime: row.querySelector("[data-staffing-start]")?.value,
    endTime: row.querySelector("[data-staffing-end]")?.value,
  }));
  return validateTeamSchedulingSettings(teamworkPreferences, staffingSlots);
}

async function loadTeamSchedulingSettings() {
  if (
    !(teamworkPreferenceList instanceof HTMLElement) ||
    !(staffingSlotList instanceof HTMLElement)
  ) {
    return;
  }
  try {
    const [directory, saved] = await Promise.all([
      requestScheduleApi("/api/shift-swaps/permissions"),
      Promise.resolve(readSavedTeamSchedulingSettings()),
    ]);
    if (!Array.isArray(directory.employees)) {
      throw new TypeError("The scheduling service returned an invalid employee list.");
    }
    schedulingRoles = [...new Set([
      ...builtInSchedulingRoles,
      ...readCompanyCustomSchedulingRoles(),
    ])];
    const savedNames = readDemoEmployeeNames();
    schedulingEmployees = directory.employees.map((employee) => ({
      id: employee.id,
      name: savedNames[employee.id] ?? employee.name,
    }));
    teamworkPreferenceList.replaceChildren();
    saved.teamworkPreferences.forEach((preference) =>
      renderTeamworkPreferenceRow(preference),
    );
    staffingSlotList.replaceChildren();
    saved.staffingSlots.forEach((slot) => renderStaffingSlotRow(slot));
    renderEmptyTeamSettingsMessages();
    if (addTeamworkGroupButton instanceof HTMLButtonElement) {
      addTeamworkGroupButton.disabled = false;
    }
    if (addStaffingSlotButton instanceof HTMLButtonElement) {
      addStaffingSlotButton.disabled = false;
    }
    if (saveTeamSchedulingSettingsButton instanceof HTMLButtonElement) {
      saveTeamSchedulingSettingsButton.disabled = false;
    }
  } catch (error) {
    console.error("Team scheduling settings could not be loaded.", error);
    if (teamSchedulingSettingsStatus) {
      teamSchedulingSettingsStatus.textContent =
        `Teamwork and staffing settings could not be loaded: ${error.message}`;
    }
  }
}

if (addTeamworkGroupButton instanceof HTMLButtonElement) {
  addTeamworkGroupButton.addEventListener("click", () =>
    renderTeamworkPreferenceRow(),
  );
}

if (addStaffingSlotButton instanceof HTMLButtonElement) {
  addStaffingSlotButton.addEventListener("click", () => renderStaffingSlotRow());
}

if (saveTeamSchedulingSettingsButton instanceof HTMLButtonElement) {
  saveTeamSchedulingSettingsButton.addEventListener("click", () => {
    try {
      const settings = readTeamSchedulingFormSettings();
      window.localStorage.setItem(
        teamSchedulingSettingsStorageKey,
        JSON.stringify({ version: 2, ...settings }),
      );
      if (teamSchedulingSettingsStatus) {
        teamSchedulingSettingsStatus.textContent =
          settings.staffingSlots.length === 0 && settings.teamworkPreferences.length > 0
            ? "Team preferences saved. Add extra shifts on the same weekdays for those groups to affect assignments."
            : "Teamwork and staffing preferences saved in this browser.";
      }
    } catch (error) {
      console.error("Team scheduling settings could not be saved.", error);
      if (teamSchedulingSettingsStatus) {
        teamSchedulingSettingsStatus.textContent =
          `Teamwork and staffing preferences could not be saved: ${error.message}`;
      }
    }
  });
}

function renderScheduleDraft(draft) {
  if (!(scheduleDraftSummary instanceof HTMLElement)) {
    return;
  }
  if (!(draft && Array.isArray(draft.shifts) && Array.isArray(draft.unfilled))) {
    scheduleDraftSummary.hidden = true;
    scheduleDraftSummary.replaceChildren();
    if (scheduleDraftAssignmentSection) {
      scheduleDraftAssignmentSection.hidden = true;
    }
    if (scheduleDraftAssignments) {
      scheduleDraftAssignments.replaceChildren();
    }
    if (schedulePreviewEmpty) {
      schedulePreviewEmpty.hidden = false;
    }
    if (publishScheduleDraftButton) {
      publishScheduleDraftButton.hidden = true;
      publishScheduleDraftButton.disabled = false;
    }
    return;
  }

  scheduleDraftSummary.hidden = false;
  scheduleDraftSummary.replaceChildren();
  if (schedulePreviewEmpty) {
    schedulePreviewEmpty.hidden = true;
  }
  scheduleDraftSummary.append(
    createTeamText(
      "p",
      "",
      `${draft.summary.assignedShifts} of ${draft.summary.requestedShifts} shifts assigned from ${formatLongDate(draft.startDate)} to ${formatLongDate(draft.endDate)}.`,
    ),
  );
  if (scheduleDraftAssignments) {
    if (scheduleDraftAssignmentSection) {
      scheduleDraftAssignmentSection.hidden = false;
    }
    scheduleDraftAssignments.replaceChildren();
    if (draft.shifts.length === 0) {
      scheduleDraftAssignments.append(
        createTeamText("p", "empty-state", "No shifts were assigned in this draft."),
      );
    } else {
      const shiftList = document.createElement("ol");
      shiftList.className = "schedule-draft-assignment-list";
      [...draft.shifts]
        .sort(
          (first, second) =>
            first.date.localeCompare(second.date) ||
            first.startTime.localeCompare(second.startTime) ||
            first.employeeName.localeCompare(second.employeeName),
        )
        .forEach((shift) => {
          const item = document.createElement("li");
          item.className = "schedule-draft-assignment";
          item.append(
            createTeamText("strong", "schedule-draft-employee", shift.employeeName),
            createTeamText(
              "p",
              "schedule-draft-shift-details",
              `${formatLongDate(shift.date)} · ${shift.startTime}–${shift.endTime}`,
            ),
            createTeamText("p", "schedule-draft-role", shift.role),
          );
          shiftList.append(item);
        });
      scheduleDraftAssignments.append(shiftList);
    }
  }
  if (draft.unfilled.length > 0) {
    scheduleDraftSummary.append(
      createTeamText(
        "p",
        "schedule-draft-warning",
        `${draft.unfilled.length} shift${draft.unfilled.length === 1 ? "" : "s"} still need coverage:`,
      ),
    );
    const unfilledList = document.createElement("ul");
    draft.unfilled.forEach((shift) => {
      unfilledList.append(
        createTeamText(
          "li",
          "",
          `${formatLongDate(shift.date)} · ${shift.role} · ${shift.startTime}–${shift.endTime}`,
        ),
      );
    });
    scheduleDraftSummary.append(unfilledList);
  }
  if (publishScheduleDraftButton) {
    publishScheduleDraftButton.hidden = false;
    publishScheduleDraftButton.disabled = draft.unfilled.length > 0;
    publishScheduleDraftButton.textContent =
      draft.unfilled.length > 0 ? "Resolve uncovered shifts to publish" : "Publish schedule";
  }
}

async function loadScheduleData() {
  try {
    const scheduleResult = await requestScheduleApi("/api/schedules");
    if (!Array.isArray(scheduleResult.shifts)) {
      throw new TypeError("The scheduling service returned an invalid shift list.");
    }
    publishedScheduleAssignments = scheduleResult.shifts;

    if (managerCalendarGrid) {
      const draftResult = await requestScheduleApi("/api/schedule-drafts/latest");
      latestScheduleDraft = draftResult.draft;
      if (latestScheduleDraft) {
        managerDisplayedDate = parseLocalDate(latestScheduleDraft.startDate);
        managerCalendarView =
          latestScheduleDraft.summary.requestedShifts > 7 ? "month" : "week";
      }
      renderScheduleDraft(latestScheduleDraft);
    }

    if (timetableGrid) {
      renderTimetable();
      if (timetableStatus) {
        timetableStatus.textContent =
          "Your Mukaka timetable is loaded from the backend. The demo schedule starts 01 Oct 2026.";
      }
    }
    if (managerCalendarGrid) {
      renderManagerCalendar();
      if (scheduleStatus) {
        scheduleStatus.textContent = latestScheduleDraft
          ? "Backend connected. A generated draft is ready for manager review; publish it to update the employee timetable."
          : "Backend connected. The sample Mukaka schedule starts 01 Oct 2026; generate a draft to create an updated roster.";
      }
    }
  } catch (error) {
    console.error("The schedule could not be loaded from the backend.", error);
    if (scheduleStatus) {
      scheduleStatus.textContent = `The scheduling service could not be reached: ${error.message}`;
    }
    if (timetableStatus) {
      timetableStatus.textContent = `Your timetable could not be loaded: ${error.message}`;
    }
    if (timetableGrid) {
      renderTimetable();
    }
    if (managerCalendarGrid) {
      renderManagerCalendar();
    }
  }
}

function renderTimetable() {
  if (!(timetableGrid instanceof HTMLElement)) {
    return;
  }

  const periodLabel = document.querySelector("#period-label");
  const timetableTitle = document.querySelector("#timetable-title");
  const weekViewButton = document.querySelector("#week-view");
  const monthViewButton = document.querySelector("#month-view");
  const previousPeriodButton = document.querySelector("#previous-period");
  const nextPeriodButton = document.querySelector("#next-period");

  if (periodLabel) {
    periodLabel.textContent =
      timetableView === "week"
        ? formatWeekRange(getMonday(displayedDate))
        : new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(displayedDate);
  }
  if (timetableTitle) {
    timetableTitle.textContent = `${timetableView === "week" ? "Weekly" : "Monthly"} timetable`;
  }
  if (weekViewButton) {
    weekViewButton.setAttribute("aria-pressed", String(timetableView === "week"));
  }
  if (monthViewButton) {
    monthViewButton.setAttribute("aria-pressed", String(timetableView === "month"));
  }
  if (previousPeriodButton) {
    previousPeriodButton.setAttribute("aria-label", `Previous ${timetableView}`);
  }
  if (nextPeriodButton) {
    nextPeriodButton.setAttribute("aria-label", `Next ${timetableView}`);
  }

  const todayKey = toDateKey(new Date());
  const assignments = getEmployeeScheduleAssignments();
  const dates = [];
  let visibleDate;
  let lastVisibleDate;

  if (timetableView === "week") {
    visibleDate = getMonday(displayedDate);
    lastVisibleDate = addDays(visibleDate, 6);
  } else {
    const firstOfMonth = new Date(
      displayedDate.getFullYear(),
      displayedDate.getMonth(),
      1,
      12,
    );
    const lastOfMonth = new Date(
      displayedDate.getFullYear(),
      displayedDate.getMonth() + 1,
      0,
      12,
    );
    visibleDate = getMonday(firstOfMonth);
    lastVisibleDate = addDays(getMonday(lastOfMonth), 6);
  }

  for (let date = visibleDate; date <= lastVisibleDate; date = addDays(date, 1)) {
    dates.push(date);
  }

  timetableGrid.classList.toggle("is-month-view", timetableView === "month");
  timetableGrid.replaceChildren();

  dates.forEach((date) => {
    const dateKey = toDateKey(date);
    const day = createTeamText("section", "timetable-day", "");
    day.setAttribute("aria-label", formatLongDate(dateKey));
    if (dateKey === todayKey) {
      day.classList.add("is-today");
    }
    if (timetableView === "month" && date.getMonth() !== displayedDate.getMonth()) {
      day.classList.add("is-outside-month");
    }

    const heading = createTeamText("div", "timetable-day-heading", "");
    heading.append(
      createTeamText(
        "span",
        "timetable-day-name",
        new Intl.DateTimeFormat("en", { weekday: "short" }).format(date),
      ),
    );
    heading.append(createTeamText("span", "timetable-day-date", formatShortDate(date)));
    day.append(heading);

    const dayShifts = createTeamText("div", "timetable-shifts", "");
    const dayAssignments = assignments.filter((assignment) => assignment.date === dateKey);
    if (dayAssignments.length === 0) {
      dayShifts.append(createTeamText("p", "no-shift", "No shift scheduled"));
    } else {
      dayAssignments.forEach((assignment) => {
        const card = createTeamText("article", "timetable-shift", "");
        card.append(createTeamText("span", "timetable-shift-title", assignment.title));
        card.append(createTeamText("span", "timetable-shift-time", assignment.time));
        card.append(createTeamText("span", "timetable-shift-place", assignment.business));
        dayShifts.append(card);
      });
    }
    day.append(dayShifts);
    timetableGrid.append(day);
  });
}

const previousPeriodButton = document.querySelector("#previous-period");
const nextPeriodButton = document.querySelector("#next-period");
const currentPeriodButton = document.querySelector("#current-period");
const weekViewButton = document.querySelector("#week-view");
const monthViewButton = document.querySelector("#month-view");

if (previousPeriodButton) {
  previousPeriodButton.addEventListener("click", () => {
    displayedDate =
      timetableView === "week"
        ? addDays(displayedDate, -7)
        : new Date(displayedDate.getFullYear(), displayedDate.getMonth() - 1, 1, 12);
    renderTimetable();
  });
}

if (nextPeriodButton) {
  nextPeriodButton.addEventListener("click", () => {
    displayedDate =
      timetableView === "week"
        ? addDays(displayedDate, 7)
        : new Date(displayedDate.getFullYear(), displayedDate.getMonth() + 1, 1, 12);
    renderTimetable();
  });
}

if (currentPeriodButton) {
  currentPeriodButton.addEventListener("click", () => {
    displayedDate = new Date();
    displayedDate.setHours(12, 0, 0, 0);
    renderTimetable();
  });
}

if (weekViewButton) {
  weekViewButton.addEventListener("click", () => {
    timetableView = "week";
    renderTimetable();
  });
}

if (monthViewButton) {
  monthViewButton.addEventListener("click", () => {
    timetableView = "month";
    renderTimetable();
  });
}

function isAvailability(value) {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof value.id === "string" &&
    (value.employeeId === undefined || typeof value.employeeId === "string") &&
    typeof value.employeeName === "string" &&
    (value.companyId === undefined || typeof value.companyId === "string") &&
    (value.companyName === undefined || typeof value.companyName === "string") &&
    typeof value.date === "string" &&
    typeof value.allDay === "boolean" &&
    typeof value.startTime === "string" &&
    typeof value.endTime === "string" &&
    typeof value.note === "string"
  );
}

function parseAvailability(serialized) {
  const parsed = JSON.parse(serialized);
  if (!Array.isArray(parsed) || !parsed.every(isAvailability)) {
    throw new TypeError("Saved availability data has an unexpected format.");
  }
  return parsed;
}

function reportAvailabilityError(message, error) {
  const status = document.querySelector("#availability-status, #manager-availability-status");
  if (status) {
    status.textContent = message;
  }
  console.error(message, error);
}

function readAvailability() {
  try {
    const saved = window.localStorage.getItem(availabilityStorageKey);
    return saved === null ? [] : parseAvailability(saved);
  } catch (error) {
    const message =
      error instanceof SyntaxError || error instanceof TypeError
        ? "Saved availability requests could not be read. Clear this site's saved data and reload."
        : "Browser storage is unavailable, so availability requests could not be loaded.";
    reportAvailabilityError(message, error);
    return [];
  }
}

function filterAvailabilityForPage(entries) {
  const companyId = document.body.dataset.companyId;
  if (availabilityForm) {
    const employeeId = document.body.dataset.employeeId;
    return entries.filter(
      (entry) => entry.companyId === companyId && entry.employeeId === employeeId,
    );
  }
  if (managerAvailabilityList) {
    return entries.filter((entry) => entry.companyId === companyId);
  }
  return entries;
}

let allAvailabilityEntries =
  availabilityForm || managerAvailabilityList ? readAvailability() : [];
let availabilityEntries = filterAvailabilityForPage(allAvailabilityEntries);
let managerCalendarView = "week";
let managerDisplayedDate = new Date(scheduleStartDate);

function formatAvailabilityTime(entry) {
  return entry.allDay ? "Unavailable all day" : `${entry.startTime}–${entry.endTime}`;
}

function getDemoAvailabilityEntries() {
  const employeeNames = readDemoEmployeeNames();
  return [
    {
      id: "demo-unavailability-ava-2026-10-04",
      employeeId: "demo-mukaka-employee-01",
      employeeName: "Ava Bennett",
      companyId: "business-mukaka",
      companyName: "Mukaka",
      date: "2026-10-04",
      allDay: true,
      startTime: "",
      endTime: "",
      note: "Sample unavailability request",
      isDemo: true,
    },
    {
      id: "demo-unavailability-noah-2026-10-06",
      employeeId: "demo-mukaka-employee-02",
      employeeName: "Noah Carter",
      companyId: "business-mukaka",
      companyName: "Mukaka",
      date: "2026-10-06",
      allDay: false,
      startTime: "17:00",
      endTime: "20:00",
      note: "Sample unavailability request",
      isDemo: true,
    },
    {
      id: "demo-unavailability-liam-2026-10-10",
      employeeId: "demo-mukaka-employee-04",
      employeeName: "Liam Foster",
      companyId: "business-mukaka",
      companyName: "Mukaka",
      date: "2026-10-10",
      allDay: true,
      startTime: "",
      endTime: "",
      note: "Sample unavailability request",
      isDemo: true,
    },
  ].map((entry) => ({
    ...entry,
    employeeName: employeeNames[entry.employeeId] ?? entry.employeeName,
  }));
}

const managerAvailabilityEntries =
  managerCalendarGrid || managerAvailabilityList
    ? [...availabilityEntries, ...getDemoAvailabilityEntries()]
    : availabilityEntries;

function renderManagerCalendar() {
  if (!(managerCalendarGrid instanceof HTMLElement)) {
    return;
  }

  if (managerCalendarPeriodLabel) {
    managerCalendarPeriodLabel.textContent =
      managerCalendarView === "week"
        ? formatWeekRange(getMonday(managerDisplayedDate))
        : new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(
            managerDisplayedDate,
          );
  }
  if (managerWeekViewButton) {
    managerWeekViewButton.setAttribute(
      "aria-pressed",
      String(managerCalendarView === "week"),
    );
  }
  if (managerMonthViewButton) {
    managerMonthViewButton.setAttribute(
      "aria-pressed",
      String(managerCalendarView === "month"),
    );
  }
  if (managerPreviousPeriodButton) {
    managerPreviousPeriodButton.setAttribute(
      "aria-label",
      `Previous ${managerCalendarView}`,
    );
  }
  if (managerNextPeriodButton) {
    managerNextPeriodButton.setAttribute(
      "aria-label",
      `Next ${managerCalendarView}`,
    );
  }

  let visibleDate;
  let lastVisibleDate;
  if (managerCalendarView === "week") {
    visibleDate = getMonday(managerDisplayedDate);
    lastVisibleDate = addDays(visibleDate, 6);
  } else {
    const firstOfMonth = new Date(
      managerDisplayedDate.getFullYear(),
      managerDisplayedDate.getMonth(),
      1,
      12,
    );
    const lastOfMonth = new Date(
      managerDisplayedDate.getFullYear(),
      managerDisplayedDate.getMonth() + 1,
      0,
      12,
    );
    visibleDate = getMonday(firstOfMonth);
    lastVisibleDate = addDays(getMonday(lastOfMonth), 6);
  }

  managerCalendarGrid.classList.toggle(
    "is-month-view",
    managerCalendarView === "month",
  );
  managerCalendarGrid.replaceChildren();

  const employeeNames = readDemoEmployeeNames();
  const scheduleAssignments = getManagerScheduleAssignments();
  const todayKey = toDateKey(new Date());
  for (let date = visibleDate; date <= lastVisibleDate; date = addDays(date, 1)) {
    const dateKey = toDateKey(date);
    const day = createTeamText("section", "timetable-day", "");
    day.setAttribute("aria-label", formatLongDate(dateKey));
    if (dateKey === todayKey) {
      day.classList.add("is-today");
    }
    if (managerCalendarView === "month" && date.getMonth() !== managerDisplayedDate.getMonth()) {
      day.classList.add("is-outside-month");
    }

    const heading = createTeamText("div", "timetable-day-heading", "");
    heading.append(
      createTeamText(
        "span",
        "timetable-day-name",
        new Intl.DateTimeFormat("en", { weekday: "short" }).format(date),
      ),
    );
    heading.append(createTeamText("span", "timetable-day-date", formatShortDate(date)));
    day.append(heading);

    const dayEvents = createTeamText("div", "timetable-shifts", "");
    const daySchedule = scheduleAssignments
      .filter((assignment) => assignment.date === dateKey)
      .map((assignment) => ({
        ...assignment,
        employeeName: employeeNames[assignment.employeeId] ?? assignment.employeeName,
      }));
    const dayAvailability = managerAvailabilityEntries.filter((entry) => entry.date === dateKey);
    if (daySchedule.length === 0 && dayAvailability.length === 0) {
      dayEvents.append(createTeamText("p", "no-shift", "No shifts or unavailability"));
    }

    daySchedule.forEach((assignment) => {
      const shift = createTeamText("article", "manager-calendar-shift", "");
      shift.append(
        createTeamText("span", "manager-calendar-employee", assignment.employeeName),
      );
      shift.append(
        createTeamText("span", "manager-calendar-role", assignment.role),
      );
      shift.append(
        createTeamText(
          "span",
          "manager-calendar-time",
          `${assignment.startTime}–${assignment.endTime}`,
        ),
      );
      dayEvents.append(shift);
    });

    dayAvailability.forEach((entry) => {
      const event = createTeamText("article", "manager-calendar-event", "");
      event.append(
        createTeamText("span", "manager-calendar-employee", entry.employeeName),
      );
      event.append(
        createTeamText("span", "manager-calendar-time", formatAvailabilityTime(entry)),
      );
      if (entry.isDemo) {
        event.append(createTeamText("span", "manager-calendar-source", "Sample request"));
      }
      dayEvents.append(event);
    });

    day.append(dayEvents);
    managerCalendarGrid.append(day);
  }
}

if (schedulerForm instanceof HTMLFormElement) {
  schedulerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(schedulerForm);
    const startDate = String(formData.get("startDate") ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      if (scheduleStatus) {
        scheduleStatus.textContent = "Choose a valid schedule start date.";
      }
      return;
    }
    const selectedStart = parseLocalDate(startDate);
    if (toDateKey(selectedStart) !== startDate) {
      if (scheduleStatus) {
        scheduleStatus.textContent = "Choose a valid schedule start date.";
      }
      return;
    }

    const period = String(formData.get("period") ?? "");
    const endDate =
      period === "week"
        ? toDateKey(addDays(selectedStart, 6))
        : period === "month"
          ? toDateKey(
              new Date(
                selectedStart.getFullYear(),
                selectedStart.getMonth() + 1,
                0,
                12,
              ),
            )
          : null;
    if (!endDate) {
      if (scheduleStatus) {
        scheduleStatus.textContent = "Choose a weekly or monthly schedule period.";
      }
      return;
    }

    const generateButton = schedulerForm.querySelector('button[type="submit"]');
    if (generateButton instanceof HTMLButtonElement) {
      generateButton.disabled = true;
    }
    if (scheduleStatus) {
      scheduleStatus.textContent = "Generating a draft from team roles and unavailability…";
    }

    try {
      const requestData = getManagerScheduleRequestData();
      latestScheduleDraft = await requestScheduleApi("/api/schedule-drafts/generate", {
        method: "POST",
        body: JSON.stringify({ startDate, endDate, ...requestData }),
      });
      managerDisplayedDate = selectedStart;
      managerCalendarView = period;
      renderScheduleDraft(latestScheduleDraft);
      renderManagerCalendar();
      if (scheduleStatus) {
        const unfilled = latestScheduleDraft.unfilled.length;
        scheduleStatus.textContent = unfilled
          ? `Draft generated with ${unfilled} uncovered shift${unfilled === 1 ? "" : "s"}. Assign eligible roles or update availability, then generate it again.`
          : `Draft generated with ${latestScheduleDraft.shifts.length} assigned shifts. Review it before publishing.`;
      }
    } catch (error) {
      console.error("Schedule draft generation failed.", error);
      if (scheduleStatus) {
        scheduleStatus.textContent = `Schedule generation failed: ${error.message}`;
      }
    } finally {
      if (generateButton instanceof HTMLButtonElement) {
        generateButton.disabled = false;
      }
    }
  });
}

if (publishScheduleDraftButton instanceof HTMLButtonElement) {
  publishScheduleDraftButton.addEventListener("click", async () => {
    if (!latestScheduleDraft || latestScheduleDraft.unfilled.length > 0) {
      return;
    }
    publishScheduleDraftButton.disabled = true;
    try {
      const result = await requestScheduleApi(
        `/api/schedule-drafts/${encodeURIComponent(latestScheduleDraft.id)}/publish`,
        { method: "POST" },
      );
      if (!Array.isArray(result.shifts)) {
        throw new TypeError("The scheduling service returned an invalid published schedule.");
      }
      publishedScheduleAssignments = result.shifts;
      latestScheduleDraft = null;
      renderScheduleDraft(null);
      renderManagerCalendar();
      if (scheduleStatus) {
        scheduleStatus.textContent =
          "Schedule published. The employee timetable now shows the updated roster.";
      }
    } catch (error) {
      console.error("The schedule draft could not be published.", error);
      if (scheduleStatus) {
        scheduleStatus.textContent = `Schedule publishing failed: ${error.message}`;
      }
      publishScheduleDraftButton.disabled = false;
    }
  });
}

function createAvailabilityCard(entry, managerView) {
  const card = createTeamText(
    "article",
    managerView ? "manager-availability-entry" : "availability-entry",
    "",
  );

  if (managerView) {
    if (entry.isDemo) {
      card.append(createTeamText("span", "demo-tag", "Sample request"));
    }
    card.append(createTeamText("h3", "", entry.employeeName));
    if (entry.companyName) {
      card.append(createTeamText("p", "", `Employee at ${entry.companyName}`));
    }
  }

  const information = createTeamText("div", "", "");
  const date = formatLongDate(entry.date);
  information.append(
    createTeamText("p", managerView ? "manager-entry-time" : "", `${date} · ${formatAvailabilityTime(entry)}`),
  );
  if (entry.note) {
    information.append(createTeamText("p", "", entry.note));
  }
  card.append(information);
  if (!managerView) {
    card.append(createTeamText("p", "", `Submitted for ${entry.employeeName}`));
  }

  return card;
}

function renderAvailabilityList(container, entries, managerView) {
  if (!(container instanceof HTMLElement)) {
    return;
  }

  container.replaceChildren();
  const sortedEntries = [...entries].sort((first, second) => {
    const dateOrder = first.date.localeCompare(second.date);
    return dateOrder || first.startTime.localeCompare(second.startTime);
  });

  if (sortedEntries.length === 0) {
    const message = managerView
      ? "No employee unavailability has been submitted yet."
      : "Submitted unavailability will appear here.";
    container.append(createTeamText("p", "empty-state", message));
    return;
  }

  sortedEntries.forEach((entry) => {
    container.append(createAvailabilityCard(entry, managerView));
  });
}

function saveAvailability(nextEntries) {
  try {
    window.localStorage.setItem(availabilityStorageKey, JSON.stringify(nextEntries));
    return true;
  } catch (error) {
    reportAvailabilityError(
      "Your unavailability could not be saved in this browser. Check storage access and try again.",
      error,
    );
    return false;
  }
}

if (employeeAvailabilityList) {
  renderAvailabilityList(employeeAvailabilityList, availabilityEntries, false);
}

if (managerAvailabilityList) {
  renderAvailabilityList(managerAvailabilityList, managerAvailabilityEntries, true);
}
if (managerPreviousPeriodButton) {
  managerPreviousPeriodButton.addEventListener("click", () => {
    managerDisplayedDate =
      managerCalendarView === "week"
        ? addDays(managerDisplayedDate, -7)
        : new Date(managerDisplayedDate.getFullYear(), managerDisplayedDate.getMonth() - 1, 1, 12);
    renderManagerCalendar();
  });
}

if (managerCurrentPeriodButton) {
  managerCurrentPeriodButton.addEventListener("click", () => {
    managerDisplayedDate = new Date();
    managerDisplayedDate.setHours(12, 0, 0, 0);
    renderManagerCalendar();
  });
}

if (managerNextPeriodButton) {
  managerNextPeriodButton.addEventListener("click", () => {
    managerDisplayedDate =
      managerCalendarView === "week"
        ? addDays(managerDisplayedDate, 7)
        : new Date(managerDisplayedDate.getFullYear(), managerDisplayedDate.getMonth() + 1, 1, 12);
    renderManagerCalendar();
  });
}

if (managerWeekViewButton) {
  managerWeekViewButton.addEventListener("click", () => {
    managerCalendarView = "week";
    renderManagerCalendar();
  });
}

if (managerMonthViewButton) {
  managerMonthViewButton.addEventListener("click", () => {
    managerCalendarView = "month";
    renderManagerCalendar();
  });
}

if (timetableGrid || managerCalendarGrid) {
  if (timetableGrid && document.body.dataset.workforceRole === "employee") {
    window.workforceSessionReady?.then((identity) => {
      if (identity?.role === "employee") {
        loadScheduleData();
      }
    });
  } else {
    loadScheduleData();
  }
}
if (teamworkPreferenceList || staffingSlotList) {
  loadTeamSchedulingSettings();
}

function updateTimeAvailabilityFields() {
  if (
    !(allDayInput instanceof HTMLInputElement) ||
    !(timeFields instanceof HTMLElement) ||
    !(startTimeInput instanceof HTMLInputElement) ||
    !(endTimeInput instanceof HTMLInputElement)
  ) {
    return;
  }

  timeFields.hidden = allDayInput.checked;
  startTimeInput.disabled = allDayInput.checked;
  endTimeInput.disabled = allDayInput.checked;
  startTimeInput.required = !allDayInput.checked;
  endTimeInput.required = !allDayInput.checked;
}

if (allDayInput instanceof HTMLInputElement) {
  allDayInput.addEventListener("change", updateTimeAvailabilityFields);
  updateTimeAvailabilityFields();
}

if (availabilityForm instanceof HTMLFormElement) {
  const dateInput = availabilityForm.querySelector("#unavailable-date");
  if (dateInput instanceof HTMLInputElement) {
    dateInput.min = toDateKey(new Date());
  }

  availabilityForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(availabilityForm);
    const allDay = formData.has("allDay");
    const startTime = String(formData.get("startTime") ?? "");
    const endTime = String(formData.get("endTime") ?? "");
    const formStatus = document.querySelector("#availability-form-status");

    if (!allDay && startTime >= endTime) {
      if (formStatus) {
        formStatus.textContent = "The end time must be later than the start time.";
      }
      endTimeInput?.focus();
      return;
    }

    const newEntry = {
      id: crypto.randomUUID(),
      employeeId: String(formData.get("employeeId") ?? ""),
      employeeName: String(formData.get("employeeName")).trim(),
      companyId: String(formData.get("companyId") ?? ""),
      companyName: String(formData.get("companyName") ?? "").trim(),
      date: String(formData.get("date")),
      allDay,
      startTime: allDay ? "" : startTime,
      endTime: allDay ? "" : endTime,
      note: String(formData.get("note")).trim(),
    };

    if (
      !newEntry.employeeName ||
      !newEntry.date ||
      newEntry.employeeId !== document.body.dataset.employeeId ||
      newEntry.companyId !== document.body.dataset.companyId ||
      !newEntry.companyName
    ) {
      if (formStatus) {
        formStatus.textContent =
          "Your employee and company account could not be verified. Sign in again before submitting.";
      }
      return;
    }

    const nextEntries = [...allAvailabilityEntries, newEntry];
    if (!saveAvailability(nextEntries)) {
      return;
    }

    allAvailabilityEntries = nextEntries;
    availabilityEntries = filterAvailabilityForPage(allAvailabilityEntries);
    renderAvailabilityList(employeeAvailabilityList, availabilityEntries, false);
    if (formStatus) {
      formStatus.textContent = "Your unavailability has been saved for your manager to review.";
    }
    availabilityForm.reset();
    updateTimeAvailabilityFields();
  });
}

window.addEventListener("storage", (event) => {
  if (event.key !== availabilityStorageKey) {
    return;
  }

  if (event.newValue === null) {
    allAvailabilityEntries = [];
  } else {
    try {
      allAvailabilityEntries = parseAvailability(event.newValue);
    } catch (error) {
      reportAvailabilityError(
        "Saved availability data could not be read in this tab. Reload after checking this site's saved data.",
        error,
      );
      return;
    }
  }

  availabilityEntries = filterAvailabilityForPage(allAvailabilityEntries);
  renderAvailabilityList(employeeAvailabilityList, availabilityEntries, false);
  renderAvailabilityList(managerAvailabilityList, availabilityEntries, true);
  renderManagerCalendar();
});
