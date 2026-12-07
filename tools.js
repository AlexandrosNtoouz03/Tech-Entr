const workStyleForm = document.querySelector("#work-style-form");
const workStyleResult = document.querySelector("#work-style-result");
const workStyleSaved = document.querySelector("#work-style-saved");
const cameFromJobs = new URLSearchParams(window.location.search).get("from") === "jobs";

const preferenceDescriptions = {
  pace: {
    busy: "You enjoy a lively, fast-paced shift.",
    steady: "You prefer a steady, predictable pace.",
    varied: "You like a mix of busy and steady periods.",
  },
  setting: {
    "guest-facing": "You are drawn to welcoming and helping guests.",
    "behind-scenes": "You are drawn to preparation, organization, and team support.",
    both: "You enjoy a combination of guest-facing and behind-the-scenes work.",
  },
  structure: {
    clear: "Clear routines and expectations help you feel confident.",
    variety: "You enjoy variety and room to adapt.",
    balance: "A balance of clear routines and variety works well for you.",
  },
  teamwork: {
    collaborative: "You prefer working closely with a team.",
    independent: "You prefer independent tasks with support nearby.",
    both: "You like a mix of teamwork and independent tasks.",
  },
};

function showSavedStatus(saved) {
  if (!(workStyleSaved instanceof HTMLElement)) {
    return;
  }
  workStyleSaved.replaceChildren();
  if (!saved) {
    workStyleSaved.textContent = "Your answers could not be saved on this device, so jobs can't show your fit.";
    return;
  }
  workStyleSaved.append(
    document.createTextNode("Saved on this device. Each job now shows how it fits you. "),
  );
  const jobsLink = document.createElement("a");
  jobsLink.href = "students.html";
  jobsLink.textContent = cameFromJobs ? "Back to the jobs" : "See how jobs fit you";
  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.className = "work-style-clear";
  clearButton.textContent = "Delete my answers";
  clearButton.addEventListener("click", () => {
    workStyle.clearProfile();
    workStyleForm.reset();
    workStyleResult.replaceChildren();
    workStyleSaved.textContent = "Your answers were deleted from this device.";
  });
  workStyleSaved.append(jobsLink, document.createTextNode(" · "), clearButton);
}

if (workStyleForm instanceof HTMLFormElement && workStyleResult instanceof HTMLElement) {
  // Fill in answers saved earlier on this device.
  const savedProfile = typeof workStyle !== "undefined" ? workStyle.readProfile() : null;
  if (savedProfile) {
    for (const [name, value] of Object.entries(savedProfile)) {
      const input = workStyleForm.querySelector(`input[name="${name}"][value="${value}"]`);
      if (input instanceof HTMLInputElement) {
        input.checked = true;
      }
    }
    showSavedStatus(true);
  }

  workStyleForm.addEventListener("submit", (event) => {
    event.preventDefault();

    if (!workStyleForm.reportValidity()) {
      return;
    }

    const answers = new FormData(workStyleForm);
    const preferences = [
      ["Pace", preferenceDescriptions.pace[String(answers.get("pace"))]],
      ["Type of work", preferenceDescriptions.setting[String(answers.get("setting"))]],
      ["Structure", preferenceDescriptions.structure[String(answers.get("structure"))]],
      ["Teamwork", preferenceDescriptions.teamwork[String(answers.get("teamwork"))]],
    ];

    const list = document.createElement("ul");
    list.className = "reflection-list";

    preferences.forEach(([label, description]) => {
      const item = document.createElement("li");
      const heading = document.createElement("strong");
      heading.textContent = label;
      item.append(heading, document.createTextNode(description));
      list.append(item);
    });

    const discussionHeading = document.createElement("h3");
    discussionHeading.textContent = "Things to discuss with a manager";
    const discussion = document.createElement("p");
    discussion.className = "tool-help";
    discussion.textContent =
      "Ask what a typical busy period looks like, how tasks are shared, and how the team communicates expectations. Compare the answers with what helps you thrive.";

    workStyleResult.replaceChildren(list, discussionHeading, discussion);

    if (typeof workStyle !== "undefined") {
      showSavedStatus(
        workStyle.saveProfile({
          pace: String(answers.get("pace")),
          setting: String(answers.get("setting")),
          structure: String(answers.get("structure")),
          teamwork: String(answers.get("teamwork")),
        }),
      );
    }
  });
}
