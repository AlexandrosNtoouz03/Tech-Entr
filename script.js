const menuToggle = document.querySelector(".menu-toggle");
const navigation = document.querySelector("#primary-navigation");
const currentYear = document.querySelector("#current-year");
const storageKey = "fieldwork-employment-listings-v1";

if (menuToggle instanceof HTMLButtonElement && navigation instanceof HTMLElement) {
  menuToggle.addEventListener("click", () => {
    const isExpanded = menuToggle.getAttribute("aria-expanded") === "true";
    menuToggle.setAttribute("aria-expanded", String(!isExpanded));
    menuToggle.setAttribute(
      "aria-label",
      isExpanded
        ? "Open navigation menu"
        : "Close navigation menu",
    );
    navigation.classList.toggle("is-open", !isExpanded);
  });

  navigation.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest("a") : null;

    if (link) {
      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.setAttribute("aria-label", "Open navigation menu");
      navigation.classList.remove("is-open");
    }
  });
}

if (currentYear) {
  currentYear.textContent = String(new Date().getFullYear());
}

const audienceHome = document.querySelector(".audience-home");

if (audienceHome instanceof HTMLElement && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const audienceCards = [...audienceHome.querySelectorAll(".audience-card")];
  let targetX = 0;
  let targetY = 0;
  let currentX = 0;
  let currentY = 0;
  let animationFrame = null;

  const animatePointer = () => {
    currentX += (targetX - currentX) * 0.08;
    currentY += (targetY - currentY) * 0.08;

    audienceHome.style.setProperty("--pointer-x", currentX.toFixed(3));
    audienceHome.style.setProperty("--pointer-y", currentY.toFixed(3));

    if (Math.abs(targetX - currentX) > 0.001 || Math.abs(targetY - currentY) > 0.001) {
      animationFrame = window.requestAnimationFrame(animatePointer);
    } else {
      animationFrame = null;
    }
  };

  const startAnimation = () => {
    if (animationFrame === null) {
      animationFrame = window.requestAnimationFrame(animatePointer);
    }
  };

  audienceHome.addEventListener("pointermove", (event) => {
    const bounds = audienceHome.getBoundingClientRect();
    targetX = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2;
    targetY = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2;
    startAnimation();
  });

  audienceHome.addEventListener("pointerleave", () => {
    targetX = 0;
    targetY = 0;
    startAnimation();
  });

  audienceCards.forEach((card) => {
    card.addEventListener("pointermove", (event) => {
      const bounds = card.getBoundingClientRect();
      const spotX = ((event.clientX - bounds.left) / bounds.width) * 100;
      const spotY = ((event.clientY - bounds.top) / bounds.height) * 100;
      card.style.setProperty("--spot-x", `${spotX.toFixed(1)}%`);
      card.style.setProperty("--spot-y", `${spotY.toFixed(1)}%`);
      const tiltX = (((event.clientY - bounds.top) / bounds.height) - 0.5) * -5;
      const tiltY = (((event.clientX - bounds.left) / bounds.width) - 0.5) * 5;
      card.style.setProperty("--card-tilt-x", `${tiltX.toFixed(2)}deg`);
      card.style.setProperty("--card-tilt-y", `${tiltY.toFixed(2)}deg`);
    });

    card.addEventListener("pointerleave", () => {
      card.style.setProperty("--spot-x", "50%");
      card.style.setProperty("--spot-y", "50%");
      card.style.setProperty("--card-tilt-x", "0deg");
      card.style.setProperty("--card-tilt-y", "0deg");
    });
  });
}

if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const magneticButtons = [
    ...document.querySelectorAll(".button, .nav-cta, .account-signout, .audience-card-action"),
  ];

  magneticButtons.forEach((button) => {
    if (!(button instanceof HTMLElement)) {
      return;
    }

    button.addEventListener("pointermove", (event) => {
      const bounds = button.getBoundingClientRect();
      const x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 7;
      const y = ((event.clientY - bounds.top) / bounds.height - 0.5) * 5;
      button.style.setProperty("--magnet-x", `${x.toFixed(2)}px`);
      button.style.setProperty("--magnet-y", `${y.toFixed(2)}px`);
    });

    button.addEventListener("pointerleave", () => {
      button.style.setProperty("--magnet-x", "0px");
      button.style.setProperty("--magnet-y", "0px");
    });
  });
}

const defaultHiringManager = "Tom Watson";

const sampleJobs = [
  {
    id: "demo-barista",
    roleStyle: { pace: "busy", setting: "guest-facing", structure: "balance", teamwork: "collaborative" },
    title: "Barista & counter assistant",
    business: "Demo Café",
    manager: defaultHiringManager,
    location: "Maastricht city centre",
    contractType: "Zero-hours contract",
    hoursPerWeek: "No guaranteed weekly hours",
    hourlyRate: 14.5,
    email: "demo@example.com",
    description:
      "Join the café team, prepare coffee, and welcome guests. Experience is welcome but not essential. This is an example of an on-call, zero-hours employment contract.",
    isDemo: true,
  },
  {
    id: "demo-waiter",
    roleStyle: { pace: "busy", setting: "guest-facing", structure: "clear", teamwork: "collaborative" },
    title: "Waiter / Waitress",
    business: "Sample Bistro",
    manager: defaultHiringManager,
    location: "Wyck, Maastricht",
    contractType: "Fixed-hours contract",
    hoursPerWeek: "12–16 hours per week",
    hourlyRate: 15,
    email: "demo@example.com",
    description:
      "Join a small front-of-house team and help with guest service. This sample role has regular part-time hours alongside your studies.",
    isDemo: true,
  },
  {
    id: "demo-kitchen",
    roleStyle: { pace: "varied", setting: "behind-scenes", structure: "clear", teamwork: "both" },
    title: "Kitchen assistant",
    business: "Example Hotel",
    manager: defaultHiringManager,
    location: "Maastricht",
    contractType: "Min-max contract",
    hoursPerWeek: "8–20 hours per week (8 guaranteed)",
    hourlyRate: 15.5,
    email: "demo@example.com",
    description:
      "Support the kitchen team with preparation and service. This example shows a min-max contract with a guaranteed minimum.",
    isDemo: true,
  },
];

const studentJobList = document.querySelector("#job-list");
const employerJobList = document.querySelector("#employer-jobs");
const jobForm = document.querySelector("#job-form");
const contractTypeSelect = document.querySelector("#contract-type");
const hoursPerWeekInput = document.querySelector("#hours-per-week");
const hoursHelp = document.querySelector("#hours-help");

function isJob(value) {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.business === "string" &&
    (value.manager === undefined || typeof value.manager === "string") &&
    (value.roleStyle === undefined || (typeof value.roleStyle === "object" && value.roleStyle !== null)) &&
    typeof value.location === "string" &&
    typeof value.contractType === "string" &&
    typeof value.hoursPerWeek === "string" &&
    typeof value.hourlyRate === "number" &&
    Number.isFinite(value.hourlyRate) &&
    typeof value.email === "string" &&
    typeof value.description === "string" &&
    typeof value.isDemo === "boolean"
  );
}

function parseJobs(serialized) {
  const parsed = JSON.parse(serialized);

  if (!Array.isArray(parsed) || !parsed.every(isJob)) {
    throw new TypeError("Saved employment listing data has an unexpected format.");
  }

  return parsed;
}

function reportStorageError(message, error) {
  const status = document.querySelector("#storage-status");
  if (status) {
    status.textContent = message;
  }
  console.error(message, error);
}

function readJobs() {
  try {
    const savedJobs = window.localStorage.getItem(storageKey);
    return savedJobs === null ? [...sampleJobs] : parseJobs(savedJobs);
  } catch (error) {
    const message =
      error instanceof SyntaxError || error instanceof TypeError
        ? "Saved job data could not be read. Clear this site's saved data and reload."
        : "Browser storage is unavailable, so job listings could not be loaded.";
    reportStorageError(message, error);
    return [];
  }
}

let jobs = studentJobList || employerJobList ? readJobs() : [];
let selectedJobId = null;

function createTextElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  element.textContent = text;
  return element;
}

function hiringManager(job) {
  return job.manager || defaultHiringManager;
}

function formatHourlyRate(rate) {
  return `€${rate.toFixed(2)} / hr`;
}

function renderJobDetails(job) {
  const details = document.querySelector("#job-details");
  if (!(details instanceof HTMLElement)) {
    return;
  }

  details.replaceChildren();
  const card = createTextElement("article", "job-detail-card", "");
  if (job.isDemo) {
    card.append(createTextElement("span", "demo-tag", "Sample job"));
  }
  card.append(createTextElement("h3", "", job.title));
  card.append(createTextElement("p", "job-detail-business", job.business));
  card.append(createTextElement("p", "job-meta", `Hiring manager: ${hiringManager(job)}`));

  const facts = createTextElement("div", "job-detail-facts", "");
  facts.append(createTextElement("span", "job-detail-fact", job.location));
  facts.append(createTextElement("span", "job-detail-fact", job.contractType));
  facts.append(createTextElement("span", "job-detail-fact", job.hoursPerWeek));
  facts.append(createTextElement("span", "job-detail-fact", formatHourlyRate(job.hourlyRate)));
  card.append(facts);
  card.append(createTextElement("p", "job-detail-description", job.description));

  renderWorkStyleFit(card, job);
  renderApplySection(card, job);

  const contactLink = document.createElement("a");
  contactLink.className = "text-link job-contact-link";
  contactLink.href = `mailto:${encodeURIComponent(job.email)}?subject=${encodeURIComponent(
    `Interest in ${job.title}`,
  )}`;
  contactLink.append(document.createTextNode("Or email the employer "));
  const arrow = createTextElement("span", "", "↗");
  arrow.setAttribute("aria-hidden", "true");
  contactLink.append(arrow);
  card.append(contactLink);
  if (job.isDemo) {
    card.append(
      createTextElement(
        "p",
        "job-apply-note",
        "This is sample content. The demo contact address is not a real employer.",
      ),
    );
  }

  details.append(card);
}

function workStyleAvailable(job) {
  return typeof workStyle !== "undefined" && workStyle.isValid(job.roleStyle);
}

function renderWorkStyleFit(card, job) {
  if (!workStyleAvailable(job)) {
    return;
  }
  const section = createTextElement("section", "job-fit", "");
  section.append(createTextElement("h4", "", "Work-style fit"));
  const profile = workStyle.readProfile();

  if (!profile) {
    section.append(createTextElement("p", "job-fit-role", `This role: ${workStyle.describeRole(job.roleStyle)}`));
    const help = createTextElement(
      "p",
      "job-fit-help",
      "See how this role's pace, type of work, structure and teamwork compare with how you like to work. ",
    );
    const link = document.createElement("a");
    link.href = "personality.html?from=jobs";
    link.textContent = "Answer 4 quick questions";
    help.append(link);
    section.append(help);
  } else {
    const comparison = workStyle.compare(job.roleStyle, profile);
    section.append(
      createTextElement(
        "p",
        "job-fit-summary",
        `${workStyle.summaryText(comparison)}. Differences aren't a problem: ask about them on a trial shift.`,
      ),
    );
    section.append(workStyle.renderComparison(comparison, "You"));
    const change = document.createElement("a");
    change.className = "job-fit-change";
    change.href = "personality.html?from=jobs";
    change.textContent = "Change my answers";
    section.append(change);
  }
  card.append(section);
}

function createFormField(labelText, name, type, options = {}) {
  const label = createTextElement("label", "form-field", "");
  label.append(createTextElement("span", "", labelText));
  const input = document.createElement(type === "textarea" ? "textarea" : "input");
  input.name = name;
  if (type !== "textarea") {
    input.type = type;
  } else {
    input.rows = 3;
  }
  Object.assign(input, options);
  label.append(input);
  return label;
}

const myApplicationsKey = "shiftmatch-my-applications-v1";

// Remembers the applicant's applications (id + private code) on this device only.
function rememberApplication(id, token) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(myApplicationsKey)) || [];
    const list = Array.isArray(saved) ? saved.filter((entry) => entry && entry.id !== id) : [];
    list.push({ id, token });
    window.localStorage.setItem(myApplicationsKey, JSON.stringify(list.slice(-50)));
  } catch (error) {
    console.error("Could not remember the application on this device.", error);
  }
}

function renderApplySection(card, job) {
  const toggle = createTextElement("button", "button button-dark", "Apply with my profile ");
  toggle.type = "button";
  const arrow = createTextElement("span", "", "↗");
  arrow.setAttribute("aria-hidden", "true");
  toggle.append(arrow);

  const form = document.createElement("form");
  form.className = "apply-form";
  form.hidden = true;
  form.noValidate = false;
  form.append(createTextElement("h4", "", `Apply for ${job.title}`));
  form.append(
    createTextElement(
      "p",
      "apply-note",
      `${hiringManager(job)} at ${job.business} will see your name, email and message. This is a demo: please use made-up details.`,
    ),
  );
  form.append(createFormField("Your name", "name", "text", { required: true, maxLength: 100, autocomplete: "name" }));
  form.append(createFormField("Your email", "email", "email", { required: true, maxLength: 254, autocomplete: "email" }));
  form.append(
    createFormField("Message (optional)", "message", "textarea", {
      maxLength: 1000,
      placeholder: "When can you work, and why this job?",
    }),
  );

  const profile = typeof workStyle !== "undefined" ? workStyle.readProfile() : null;
  const share = createTextElement("label", "apply-share", "");
  const shareBox = document.createElement("input");
  shareBox.type = "checkbox";
  shareBox.name = "shareWorkStyle";
  shareBox.checked = Boolean(profile);
  shareBox.disabled = !profile;
  share.append(
    shareBox,
    document.createTextNode(
      profile
        ? " Share my work-style answers with the hiring manager"
        : " Answer the work-style questions first if you'd like to share them (optional)",
    ),
  );
  form.append(share);

  const submit = createTextElement("button", "button button-dark", "Send application");
  submit.type = "submit";
  const status = createTextElement("p", "form-status", "");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  form.append(submit, status);

  toggle.addEventListener("click", () => {
    form.hidden = !form.hidden;
    if (!form.hidden) {
      form.querySelector("input")?.focus();
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) {
      return;
    }
    const data = new FormData(form);
    submit.disabled = true;
    status.textContent = "Sending…";
    try {
      const response = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: job.id,
          jobTitle: job.title,
          business: job.business,
          manager: hiringManager(job),
          name: data.get("name"),
          email: data.get("email"),
          message: data.get("message"),
          workStyle: shareBox.checked && profile ? profile : null,
          roleStyle: workStyleAvailable(job) ? job.roleStyle : null,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || "Your application could not be sent. Try again.");
      }
      rememberApplication(result.id, result.accessToken);
      const trackLink = document.createElement("a");
      trackLink.href = "my-applications.html";
      trackLink.textContent = "See its status in My applications";
      const privateLink = `${window.location.origin}/my-applications.html#${result.id}.${result.accessToken}`;
      const copyNote = createTextElement(
        "p",
        "apply-note",
        "To check from another device, keep this private link: ",
      );
      const privateAnchor = document.createElement("a");
      privateAnchor.href = privateLink;
      privateAnchor.textContent = "private status link";
      copyNote.append(privateAnchor);
      const sentNote = createTextElement(
        "p",
        "apply-note",
        `${hiringManager(job)} can now see your application and will approve or decline it. `,
      );
      sentNote.append(trackLink, document.createTextNode("."));
      form.replaceChildren(createTextElement("h4", "", "Application sent"), sentNote, copyNote);
      toggle.hidden = true;
    } catch (error) {
      status.textContent =
        error instanceof TypeError ? "ShiftMatch couldn't be reached. Check your connection and try again." : error.message;
      submit.disabled = false;
    }
  });

  card.append(toggle, form);
}

function renderStudentJobs() {
  if (!(studentJobList instanceof HTMLElement)) {
    return;
  }

  studentJobList.replaceChildren();
  const count = document.querySelector("#job-count");
  if (count) {
    count.textContent = `${jobs.length} ${jobs.length === 1 ? "job" : "jobs"}`;
  }

  if (jobs.length === 0) {
    studentJobList.append(
      createTextElement(
        "p",
        "empty-state",
        "There are no employment listings yet. Check back later for new opportunities.",
      ),
    );
    const details = document.querySelector("#job-details");
    if (details) {
      details.replaceChildren(
        createTextElement("p", "empty-state", "Employment details will appear here when a job is available."),
      );
    }
    return;
  }

  jobs.forEach((job) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "job-card";
    button.setAttribute("aria-pressed", String(job.id === selectedJobId));

    const top = createTextElement("span", "job-card-top", "");
    top.append(createTextElement("span", "", job.title));
    top.append(createTextElement("span", "job-rate", formatHourlyRate(job.hourlyRate)));
    button.append(top);
    button.append(createTextElement("span", "job-business", job.business));
    button.append(createTextElement("span", "job-meta", job.location));

    const terms = createTextElement("span", "job-meta job-terms", "");
    terms.append(createTextElement("span", "", job.contractType));
    terms.append(createTextElement("span", "", job.hoursPerWeek));
    if (job.isDemo) {
      terms.append(createTextElement("span", "demo-tag", "Sample"));
    }
    button.append(terms);

    button.addEventListener("click", () => {
      selectedJobId = job.id;
      renderStudentJobs();
    });
    studentJobList.append(button);
  });

  const selectedJob = jobs.find((job) => job.id === selectedJobId) ?? jobs[0];
  selectedJobId = selectedJob.id;
  studentJobList.querySelectorAll(".job-card").forEach((button, index) => {
    button.setAttribute("aria-pressed", String(jobs[index].id === selectedJobId));
  });
  renderJobDetails(selectedJob);
}

function renderEmployerJobs() {
  if (!(employerJobList instanceof HTMLElement)) {
    return;
  }

  employerJobList.replaceChildren();
  const postedJobs = jobs.filter((job) => !job.isDemo);
  const count = document.querySelector("#employer-job-count");
  if (count) {
    count.textContent = `${postedJobs.length} posted`;
  }

  if (postedJobs.length === 0) {
    employerJobList.append(
      createTextElement("p", "empty-state", "Your posted jobs will appear here."),
    );
    return;
  }

  postedJobs.forEach((job) => {
    const card = createTextElement("article", "employer-job", "");
    card.append(createTextElement("h3", "", job.title));
    card.append(createTextElement("p", "", job.business));
    card.append(createTextElement("p", "job-meta", `Hiring manager: ${hiringManager(job)}`));
    card.append(createTextElement("p", "job-meta", job.location));
    if (workStyleAvailable(job)) {
      card.append(createTextElement("p", "job-meta", `Work style: ${workStyle.describeRole(job.roleStyle)}`));
    }
    card.append(
      createTextElement("p", "job-meta", `${job.contractType} · ${job.hoursPerWeek}`),
    );
    card.append(createTextElement("span", "job-rate", formatHourlyRate(job.hourlyRate)));
    employerJobList.append(card);
  });
}

function saveJobs(nextJobs) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(nextJobs));
    return true;
  } catch (error) {
    reportStorageError(
      "Your job could not be saved in this browser. Check storage access and try again.",
      error,
    );
    return false;
  }
}

function updateHoursRequirement() {
  if (
    !(contractTypeSelect instanceof HTMLSelectElement) ||
    !(hoursPerWeekInput instanceof HTMLInputElement) ||
    !(hoursHelp instanceof HTMLElement)
  ) {
    return;
  }

  const isZeroHours = contractTypeSelect.value === "Zero-hours contract";
  hoursPerWeekInput.required = !isZeroHours && contractTypeSelect.value !== "";
  hoursPerWeekInput.placeholder = isZeroHours
    ? "Optional, e.g. 8–12 expected hours"
    : "e.g. 12–16 hours per week";
  hoursHelp.textContent = isZeroHours
    ? "Zero-hours contracts do not guarantee work; add expected hours if known."
    : "Enter the expected weekly hours or the min-max range.";
}

if (studentJobList) {
  renderStudentJobs();
}

if (employerJobList) {
  renderEmployerJobs();
}

if (contractTypeSelect) {
  contractTypeSelect.addEventListener("change", updateHoursRequirement);
  updateHoursRequirement();
}

if (jobForm instanceof HTMLFormElement) {
  jobForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(jobForm);
    const hourlyRate = Number(formData.get("hourlyRate"));
    const hoursPerWeek = String(formData.get("hoursPerWeek")).trim();

    if (!Number.isFinite(hourlyRate) || hourlyRate <= 0) {
      const status = document.querySelector("#form-status");
      if (status) {
        status.textContent = "Enter a valid hourly pay amount.";
      }
      return;
    }

    const newJob = {
      id: crypto.randomUUID(),
      title: String(formData.get("title")).trim(),
      business: String(formData.get("business")).trim(),
      manager: String(formData.get("manager") ?? defaultHiringManager).trim() || defaultHiringManager,
      location: String(formData.get("location")).trim(),
      contractType: String(formData.get("contractType")),
      hoursPerWeek: hoursPerWeek || "No guaranteed weekly hours",
      hourlyRate,
      email: String(formData.get("email")).trim(),
      description: String(formData.get("description")).trim(),
      roleStyle: {
        pace: String(formData.get("rolePace")),
        setting: String(formData.get("roleSetting")),
        structure: String(formData.get("roleStructure")),
        teamwork: String(formData.get("roleTeamwork")),
      },
      isDemo: false,
    };

    if (typeof workStyle !== "undefined" && !workStyle.isValid(newJob.roleStyle)) {
      const status = document.querySelector("#form-status");
      if (status) {
        status.textContent = "Describe what the role is like before publishing the job.";
      }
      return;
    }

    if (Object.values(newJob).some((value) => typeof value === "string" && value.length === 0)) {
      const status = document.querySelector("#form-status");
      if (status) {
        status.textContent = "Complete each required field before publishing the job.";
      }
      return;
    }

    const nextJobs = [newJob, ...jobs];
    if (!saveJobs(nextJobs)) {
      return;
    }

    jobs = nextJobs;
    renderEmployerJobs();
    const status = document.querySelector("#form-status");
    if (status) {
      status.textContent = "Job published. Students can now view it and apply.";
    }
    jobForm.reset();
    updateHoursRequirement();
  });
}

window.addEventListener("storage", (event) => {
  if (event.key !== storageKey) {
    return;
  }

  if (event.newValue === null) {
    jobs = [...sampleJobs];
  } else {
    try {
      jobs = parseJobs(event.newValue);
    } catch (error) {
      reportStorageError(
        "Saved job data could not be read in this tab. Reload after checking this site's saved data.",
        error,
      );
      return;
    }
  }

  renderStudentJobs();
  renderEmployerJobs();
});
