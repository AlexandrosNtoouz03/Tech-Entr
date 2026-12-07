// Manager view of applications, shown on the employer page.
// Applicants are listed per job in the order they applied; the work-style table shows
// where the role and the applicant line up, to plan the conversation and trial shift.
const applicantsList = document.querySelector("#applicants-list");
const applicantsRefresh = document.querySelector("#applicants-refresh");

function applicantText(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  element.textContent = text;
  return element;
}

function renderApplicant(application) {
  const card = applicantText("article", "applicant-card", "");
  const header = applicantText("div", "applicant-header", "");
  header.append(applicantText("h4", "", application.name));
  header.append(
    applicantText(
      "span",
      "job-meta",
      `Applied ${new Date(application.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`,
    ),
  );
  card.append(header);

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

  const invite = document.createElement("a");
  invite.className = "button button-dark applicant-invite";
  invite.href = `mailto:${encodeURIComponent(application.email)}?subject=${encodeURIComponent(
    `Trial shift for ${application.jobTitle}`,
  )}&body=${encodeURIComponent(
    `Hi ${application.name},\n\nThanks for applying for ${application.jobTitle} at ${application.business}. Would you like to come in for a trial shift?\n\nBest,\n${application.manager || "The team"}`,
  )}`;
  invite.textContent = "Invite to a trial shift";
  card.append(invite);
  return card;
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
    if (result.applications.length === 0) {
      applicantsList.replaceChildren(
        applicantText("p", "empty-state", "No applications yet. They appear here when students apply to a job."),
      );
      return;
    }

    const byJob = new Map();
    for (const application of result.applications) {
      const key = application.jobId;
      if (!byJob.has(key)) {
        byJob.set(key, []);
      }
      byJob.get(key).push(application);
    }

    const fragment = document.createDocumentFragment();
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
