// Manager view of applications, shown on the employer page.
// Applicants are listed per job in the order they applied; the work-style table shows
// where the role and the applicant line up, to plan the conversation and trial shift.
// The manager marks each application pending, approved or denied and filters by status.
const applicantsList = document.querySelector("#applicants-list");
const applicantsRefresh = document.querySelector("#applicants-refresh");
const applicantsSummary = document.querySelector("#applicants-summary");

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
// The page can be opened on a tab, e.g. applicants.html?status=approved.
const requestedFilter = new URLSearchParams(window.location.search).get("status");
let activeFilter = ["pending", "approved", "denied", "all"].includes(requestedFilter) ? requestedFilter : "pending";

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

async function setApplicationStatus(application, status, card, extra = {}) {
  card.querySelectorAll("button").forEach((button) => {
    button.disabled = true;
  });
  const message = card.querySelector(".applicant-status-message");
  try {
    const response = await fetch(`/api/manager/applications/${encodeURIComponent(application.id)}/status`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, ...extra }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.error || "The status could not be changed.");
    }
    application.status = result.status;
    application.reason = result.reason;
    application.comment = result.comment;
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

function reasonFor(code) {
  return typeof applicationReasons !== "undefined"
    ? applicationReasons.find((reason) => reason.code === code)
    : null;
}

// Denying needs a reason from the list; the applicant sees the reason and any comment.
function openDenyForm(application, card, actions) {
  if (card.querySelector(".deny-form")) {
    return;
  }
  const form = applicantText("form", "deny-form", "");
  form.append(applicantText("h5", "", `Decline ${application.name}`));
  form.append(
    applicantText(
      "p",
      "role-style-help",
      `${application.name} will see the reason and your comment in My applications. Keep it about the job.`,
    ),
  );

  const reasonField = applicantText("label", "form-field", "");
  reasonField.append(applicantText("span", "", "Reason"));
  const select = document.createElement("select");
  select.name = "reason";
  select.required = true;
  const placeholder = applicantText("option", "", "Choose a reason");
  placeholder.value = "";
  placeholder.disabled = true;
  placeholder.selected = true;
  select.append(placeholder);
  for (const reason of applicationReasons) {
    const option = applicantText("option", "", reason.label);
    option.value = reason.code;
    select.append(option);
  }
  reasonField.append(select);
  const hint = applicantText("p", "deny-hint", "");

  const commentField = applicantText("label", "form-field", "");
  const commentLabel = applicantText("span", "", "Comment for the applicant (optional)");
  const comment = document.createElement("textarea");
  comment.name = "comment";
  comment.rows = 2;
  comment.maxLength = 300;
  commentField.append(commentLabel, comment);

  select.addEventListener("change", () => {
    const reason = reasonFor(select.value);
    hint.textContent = reason
      ? [reason.applicantText && `They'll see: "${reason.applicantText}"`, reason.managerHint].filter(Boolean).join(" ")
      : "";
    comment.required = Boolean(reason?.requiresComment);
    comment.minLength = reason?.requiresComment ? 5 : 0;
    commentLabel.textContent = reason?.requiresComment
      ? "Explanation for the applicant (required)"
      : "Comment for the applicant (optional)";
  });

  const buttons = applicantText("div", "applicant-actions", "");
  const confirm = applicantText("button", "status-button status-button-denied", "Decline application");
  confirm.type = "submit";
  const cancel = applicantText("button", "status-button", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => {
    form.remove();
    actions.hidden = false;
  });
  buttons.append(confirm, cancel);
  form.append(reasonField, hint, commentField, buttons);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form.reportValidity()) {
      return;
    }
    setApplicationStatus(application, "denied", card, { reason: select.value, comment: comment.value });
  });

  actions.hidden = true;
  actions.after(form);
  select.focus();
}

function renderApplicant(application) {
  const card = applicantText("article", `applicant-card applicant-${application.status}`, "");
  const header = applicantText("div", "applicant-header", "");
  header.append(applicantText("h4", "", application.name));
  header.append(
    applicantText("span", `status-badge status-${application.status}`, applicationStatuses[application.status].label),
  );
  card.append(header);
  if (application.isDemo) {
    card.append(
      applicantText(
        "p",
        "sample-applicant-note",
        "Sample applicant made up for the demo, so you can see how the work-style fit looks.",
      ),
    );
  }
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

  if (application.status === "denied") {
    const reason = reasonFor(application.reason);
    const decision = applicantText("p", "decision-reason", "");
    decision.append(
      applicantText("strong", "", "Reason given: "),
      document.createTextNode(reason ? reason.label : "No reason recorded"),
    );
    card.append(decision);
  }
  if (application.status !== "pending" && application.comment) {
    const note = applicantText("p", "decision-reason", "");
    note.append(applicantText("strong", "", "Your comment: "), document.createTextNode(application.comment));
    card.append(note);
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
    button.addEventListener("click", () =>
      status === "denied"
        ? openDenyForm(application, card, actions)
        : setApplicationStatus(application, status, card),
    );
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
      const url = new URL(window.location.href);
      url.searchParams.set("status", key);
      history.replaceState(null, "", url);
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

// On the jobs page: a one-line count that links to the Applicants page.
async function loadApplicantsSummary() {
  try {
    const response = await fetch("/api/manager/applications", { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) {
      return;
    }
    const { applications } = await response.json();
    const counts = { pending: 0, approved: 0, denied: 0 };
    for (const application of applications) {
      counts[application.status in counts ? application.status : "pending"] += 1;
    }
    applicantsSummary.replaceChildren();
    for (const [status, label] of [["pending", "pending"], ["approved", "approved"], ["denied", "declined"]]) {
      if (applicantsSummary.childNodes.length > 0) {
        applicantsSummary.append(document.createTextNode(" · "));
      }
      const link = document.createElement("a");
      link.href = `applicants.html?status=${status}`;
      link.textContent = `${counts[status]} ${label}`;
      applicantsSummary.append(link);
    }
  } catch {
    // Keep the default text if the count can't be loaded.
  }
}

if (applicantsSummary instanceof HTMLElement) {
  loadApplicantsSummary();
}

if (applicantsList instanceof HTMLElement && typeof workStyle !== "undefined") {
  loadApplicants();
  applicantsRefresh?.addEventListener("click", loadApplicants);
}
