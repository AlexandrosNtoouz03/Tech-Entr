const workStyleForm = document.querySelector("#work-style-form");
const workStyleResult = document.querySelector("#work-style-result");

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

if (workStyleForm instanceof HTMLFormElement && workStyleResult instanceof HTMLElement) {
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
  });
}
