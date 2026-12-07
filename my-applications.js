// Applicant view: the status of applications sent from this device (or opened with a
// private status link). Each application is checked with its id and private code.
const myApplicationsStorageKey = "shiftmatch-my-applications-v1";
const myApplicationsList = document.querySelector("#my-applications-list");
const myApplicationsRefresh = document.querySelector("#my-applications-refresh");

const applicantStatusText = {
  pending: { label: "Pending", explanation: (application) => `${application.manager || "The manager"} hasn't decided yet.` },
  approved: {
    label: "Approved",
    explanation: (application) =>
      `${application.manager || "The manager"} would like to meet you. Expect an email about a trial shift.`,
  },
  denied: { label: "Not selected", explanation: () => "This application wasn't successful." },
};

function readSavedApplications() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(myApplicationsStorageKey));
    return Array.isArray(saved)
      ? saved.filter((entry) => entry && typeof entry.id === "string" && typeof entry.token === "string")
      : [];
  } catch {
    return [];
  }
}

function saveApplications(list) {
  try {
    window.localStorage.setItem(myApplicationsStorageKey, JSON.stringify(list.slice(-50)));
  } catch {
    // Storage blocked: the link still works for this visit.
  }
}

// A private status link looks like my-applications.html#<id>.<code>; remember it on this device.
function addApplicationFromLink() {
  const match = window.location.hash.slice(1).match(/^([A-Za-z0-9-]{1,64})\.([A-Za-z0-9_-]{16,100})$/);
  if (!match) {
    return;
  }
  const [, id, token] = match;
  const saved = readSavedApplications().filter((entry) => entry.id !== id);
  saved.push({ id, token });
  saveApplications(saved);
  history.replaceState(null, "", window.location.pathname);
}

function statusElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  element.textContent = text;
  return element;
}

function formatWhen(value) {
  return new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function renderMyApplication(application) {
  const status = applicantStatusText[application.status] || applicantStatusText.pending;
  const card = statusElement("article", `applicant-card applicant-${application.status}`, "");
  const header = statusElement("div", "applicant-header", "");
  header.append(statusElement("h4", "", application.jobTitle));
  header.append(statusElement("span", `status-badge status-${application.status}`, status.label));
  card.append(header);
  card.append(
    statusElement(
      "span",
      "job-meta",
      `${application.business}${application.manager ? ` · ${application.manager}` : ""} · applied ${formatWhen(application.createdAt)}`,
    ),
  );
  card.append(statusElement("p", "applicant-message", status.explanation(application)));
  if (application.status === "denied" && application.reasonText) {
    const reason = statusElement("p", "decision-reason", "");
    reason.append(statusElement("strong", "", "Reason: "), document.createTextNode(application.reasonText));
    card.append(reason);
  }
  if (application.comment) {
    const comment = statusElement("p", "decision-reason", "");
    comment.append(
      statusElement("strong", "", `${application.manager || "Manager"} wrote: `),
      document.createTextNode(application.comment),
    );
    card.append(comment);
  }
  if (application.statusUpdatedAt && application.status !== "pending") {
    card.append(statusElement("span", "job-meta", `Updated ${formatWhen(application.statusUpdatedAt)}`));
  }
  return card;
}

async function loadMyApplications() {
  if (!(myApplicationsList instanceof HTMLElement)) {
    return;
  }
  const saved = readSavedApplications();
  if (saved.length === 0) {
    const empty = statusElement("p", "empty-state", "You haven't applied from this device yet. ");
    const link = document.createElement("a");
    link.href = "students.html";
    link.textContent = "Find a job to apply for";
    empty.append(link);
    myApplicationsList.replaceChildren(empty);
    return;
  }
  myApplicationsList.replaceChildren(statusElement("p", "empty-state", "Checking your applications…"));
  try {
    const response = await fetch("/api/applications/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ applications: saved }),
      cache: "no-store",
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.error || "Your applications could not be checked.");
    }
    if (result.applications.length === 0) {
      myApplicationsList.replaceChildren(
        statusElement("p", "empty-state", "We couldn't find the applications saved on this device."),
      );
      return;
    }
    const grid = statusElement("div", "applicant-grid", "");
    // Newest first for the applicant.
    [...result.applications]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .forEach((application) => grid.append(renderMyApplication(application)));
    myApplicationsList.replaceChildren(grid);
  } catch (error) {
    myApplicationsList.replaceChildren(
      statusElement(
        "p",
        "empty-state",
        error instanceof TypeError ? "ShiftMatch couldn't be reached. Try again." : error.message,
      ),
    );
  }
}

addApplicationFromLink();
loadMyApplications();
myApplicationsRefresh?.addEventListener("click", loadMyApplications);
