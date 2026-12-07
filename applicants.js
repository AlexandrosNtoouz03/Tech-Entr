// Manager view of applications, shown on the employer page.
// Applicants are listed per job in the order they applied; the work-style table shows
// where the role and the applicant line up, to plan the conversation and trial shift.
// The manager marks each application pending, approved or denied and filters by status.
const applicantsList = document.querySelector("#applicants-list");
const applicantsRefresh = document.querySelector("#applicants-refresh");

const applicationStatuses = {
  pending: { label: "Pending", plural: "Pending" },
  approved: { label: "Approved", plural: "Approved" },
  denied: { label: "Denied", plural: "Denied" },
};
const statusActions = {
  pending: [
    ["approved", "Approve"],
    ["denied", "Deny"],
  ],
  approved: [
    ["pending", "Move back to pending"],
    ["denied", "Deny"],
  ],
  denied: [
    ["pending", "Move back to pending"],
    ["approved", "Approve"],
  ],
};

let allApplications = [];
let activeFilter = "pending";

function applicantText(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  element.textContent = text;
  return element;
}

function formatDateTime(value) {
  return new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

async function setApplicationStatus(application, status, card) {
  card.querySelectorAll("button").forEach((button) => {
    button.disabled = true;
  });
  const message = card.querySelector(".applicant-status-message");
  try {
    const response = await fetch(`/api/manager/applications/${encodeURIComponent(application.id)}/status`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.error || "The status could not be changed.");
    }
    application.status = result.status;
    application.statusUpdatedAt = result.statusUpdatedAt;
    renderApplicants();
  } catch (error) {
    if (message) {
      message.textContent = error instanceof TypeError ? "ShiftMatch couldn't be reached. Try again." : error.message;
    }
    card.querySelectorAll("button").forEach((button) => {
      button.disabled = false;
    });
  }
}

function renderApplicant(application) {
  const card = applicantText("article", `applicant-card applicant-${application.status}`, "");
  const header = applicantText("div", "applicant-header", "");
  header.append(applicantText("h4", "", application.name));
  header.append(
    applicantText("span", `status-badge status-${application.status}`, applicationStatuses[application.status].label),
  );
  card.append(header);
  card.append(
    applicantText(
      "span",
      "job-meta",
      `Applied ${formatDateTime(application.createdAt)}${
        application.statusUpdatedAt && application.status !== "pending"
          ? ` · ${applicationStatuses[application.status].label.toLowerCase()} ${formatDateTime(application.statusUpdatedAt)}`
          : ""
      }`,
    ),
  );

  const email = document.createElement("a");
  email.className = "job-meta";
  email.href = `mailto:${encodeURIComponent(application.email)}`;
  email.textContent = application.email;
  card.append(email);

  if (application.message) {
    card.append(applicantText("p", "applicant-message", application.message));
  }

  const comparison =
    application.workStyle && application.roleStyle
      ? workStyle.compare(application.roleStyle, application.workStyle)
      : null;
  if (comparison) {
    card.append(applicantText("p", "job-fit-summary", `Work style: ${workStyle.summaryText(comparison)}`));
    card.append(workStyle.renderComparison(comparison, application.name));
  } else {
    card.append(
      applicantText(
        "p",
        "job-fit-help",
        application.workStyle ? "This role had no work-style description when they applied." : "Work style not shared.",
      ),
    );
  }

  const actions = applicantText("div", "applicant-actions", "");
  if (application.status !== "denied") {
    const invite = document.createElement("a");
    invite.className = "button button-dark applicant-invite";
    invite.href = `mailto:${encodeURIComponent(application.email)}?subject=${encodeURIComponent(
      `Trial shift for ${application.jobTitle}`,
    )}&body=${encodeURIComponent(
      `Hi ${application.name},\n\nThanks for applying for ${application.jobTitle} at ${application.business}. Would you like to come in for a trial shift?\n\nBest,\n${application.manager || "The team"}`,
    )}`;
    invite.textContent = "Invite to a trial shift";
    actions.append(invite);
  }
  for (const [status, label] of statusActions[application.status]) {
    const button = applicantText("button", `status-button status-button-${status}`, label);
    button.type = "button";
    button.addEventListener("click", () => setApplicationStatus(application, status, card));
    actions.append(button);
  }
  card.append(actions);
  const message = applicantText("p", "applicant-status-message", "");
  message.setAttribute("role", "status");
  card.append(message);
  return card;
}

function renderFilterTabs() {
  const counts = { all: allApplications.length, pending: 0, approved: 0, denied: 0 };
  for (const application of allApplications) {
    counts[application.status] += 1;
  }
  const tabs = applicantText("div", "applicant-filters", "");
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "Show applications by status");
  for (const [key, label] of [
    ["pending", applicationStatuses.pending.plural],
    ["approved", applicationStatuses.approved.plural],
    ["denied", applicationStatuses.denied.plural],
    ["all", "All"],
  ]) {
    const tab = applicantText("button", "applicant-filter", `${label} (${counts[key]})`);
    tab.type = "button";
    tab.setAttribute("aria-pressed", String(key === activeFilter));
    tab.addEventListener("click", () => {
      activeFilter = key;
      renderApplicants();
    });
    tabs.append(tab);
  }
  return tabs;
}

function renderApplicants() {
  if (!(applicantsList instanceof HTMLElement)) {
    return;
  }
  if (allApplications.length === 0) {
    applicantsList.replaceChildren(
      applicantText("p", "empty-state", "No applications yet. They appear here when students apply to a job."),
    );
    return;
  }

  const visible =
    activeFilter === "all"
      ? allApplications
      : allApplications.filter((application) => application.status === activeFilter);
  const fragment = document.createDocumentFragment();
  fragment.append(renderFilterTabs());

  if (visible.length === 0) {
    fragment.append(
      applicantText(
        "p",
        "empty-state",
        activeFilter === "pending"
          ? "No pending applications: you're all caught up."
          : `No ${applicationStatuses[activeFilter].plural.toLowerCase()} applications.`,
      ),
    );
    applicantsList.replaceChildren(fragment);
    return;
  }

  const byJob = new Map();
  for (const application of visible) {
    if (!byJob.has(application.jobId)) {
      byJob.set(application.jobId, []);
    }
    byJob.get(application.jobId).push(application);
  }

  for (const applications of byJob.values()) {
    const first = applications[0];
    const group = applicantText("section", "applicant-group", "");
    group.append(
      applicantText(
        "h3",
        "",
        `${first.jobTitle}${first.business ? ` · ${first.business}` : ""} (${applications.length} ${applications.length === 1 ? "applicant" : "applicants"})`,
      ),
    );
    if (first.roleStyle) {
      group.append(applicantText("p", "job-meta", `Role: ${workStyle.describeRole(first.roleStyle)}`));
    }
    const grid = applicantText("div", "applicant-grid", "");
    applications.forEach((application) => grid.append(renderApplicant(application)));
    group.append(grid);
    fragment.append(group);
  }
  applicantsList.replaceChildren(fragment);
}

async function loadApplicants() {
  if (!(applicantsList instanceof HTMLElement)) {
    return;
  }
  applicantsList.replaceChildren(applicantText("p", "empty-state", "Loading applicants…"));
  try {
    const response = await fetch("/api/manager/applications", { credentials: "same-origin", cache: "no-store" });
    if (response.status === 401 || response.status === 403) {
      const message = applicantText("p", "empty-state", "Sign in as a manager to see who applied. ");
      const link = document.createElement("a");
      link.href = "signin.html";
      link.textContent = "Manager sign in";
      message.append(link);
      applicantsList.replaceChildren(message);
      return;
    }
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "Applicants could not be loaded.");
    }
    allApplications = result.applications.map((application) => ({
      ...application,
      status: Object.hasOwn(applicationStatuses, application.status) ? application.status : "pending",
    }));
    renderApplicants();
  } catch (error) {
    applicantsList.replaceChildren(
      applicantText(
        "p",
        "empty-state",
        error instanceof TypeError ? "ShiftMatch couldn't be reached. Try again." : error.message,
      ),
    );
  }
}

if (applicantsList instanceof HTMLElement && typeof workStyle !== "undefined") {
  loadApplicants();
  applicantsRefresh?.addEventListener("click", loadApplicants);
}
