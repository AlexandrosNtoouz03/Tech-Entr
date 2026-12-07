// Reasons a manager can give when denying an application. Shared by the server
// (validation) and the browser (manager form and applicant view).
// Every reason is about the job, never about who the person is: no personality or
// work style, age or year of study, nationality, work permit or appearance.
const applicationReasons = [
  {
    code: "position-filled",
    label: "Position filled",
    applicantText: "The position has been filled.",
  },
  {
    code: "hiring-paused",
    label: "Hiring paused for this role",
    applicantText: "We've paused hiring for this role.",
  },
  {
    code: "availability",
    label: "Availability doesn't match the shifts",
    applicantText: "Your availability doesn't match the shifts we need to fill.",
  },
  {
    code: "hours",
    label: "Can't offer the hours they want",
    applicantText: "We can't offer the number of hours you're looking for.",
  },
  {
    code: "length-of-stay",
    label: "Need someone who can stay longer",
    applicantText: "We're looking for someone who can stay for a longer period, as training takes a few months.",
  },
  {
    code: "experience",
    label: "Need more hands-on experience",
    applicantText: "This role needs more hands-on experience than your application shows.",
  },
  {
    code: "language",
    label: "Needs a language they didn't mention",
    applicantText: "This role needs a language your application didn't mention.",
    managerHint: "Only use this if the language is genuinely needed to do the job.",
  },
  {
    code: "closer-match",
    label: "Another applicant was a closer match",
    applicantText: "We chose another applicant whose experience and availability were a closer match.",
  },
  {
    code: "no-response",
    label: "Couldn't reach them / missed the trial shift",
    applicantText: "We couldn't reach you, or you weren't able to attend the trial shift.",
  },
  {
    code: "after-trial",
    label: "Not continuing after the trial shift",
    applicantText: "After the trial shift, we decided not to continue.",
  },
  {
    code: "other",
    label: "Other (explain below)",
    applicantText: "",
    requiresComment: true,
  },
];

if (typeof module !== "undefined" && module.exports) {
  module.exports = { applicationReasons };
}
