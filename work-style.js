// Work-style fit: the same four questions describe a job seeker's preferences and a role.
// A job seeker's answers are kept on their own device and are only sent to a manager
// when they apply and choose to share them. The comparison is a transparent per-question
// match to start a conversation, never a hiring decision or a ranking.
const workStyle = (() => {
  const storageKey = "shiftmatch-work-style-v1";

  const dimensions = [
    {
      key: "pace",
      label: "Pace",
      flexible: "varied",
      options: {
        busy: { you: "A lively, fast-paced shift", role: "Lively and fast-paced" },
        steady: { you: "A steady, predictable pace", role: "Steady and predictable" },
        varied: { you: "A mix, depending on the day", role: "A mix of busy and quiet" },
      },
    },
    {
      key: "setting",
      label: "Type of work",
      flexible: "both",
      options: {
        "guest-facing": { you: "Welcoming and helping guests", role: "Mostly with guests" },
        "behind-scenes": { you: "Preparing, organising or supporting the team", role: "Mostly behind the scenes" },
        both: { you: "A combination of both", role: "Both guests and behind the scenes" },
      },
    },
    {
      key: "structure",
      label: "Structure",
      flexible: "balance",
      options: {
        clear: { you: "Clear routines and expectations", role: "Clear routines" },
        variety: { you: "Variety and room to adapt", role: "Lots of variety" },
        balance: { you: "A balance of structure and variety", role: "Some routine, some variety" },
      },
    },
    {
      key: "teamwork",
      label: "Teamwork",
      flexible: "both",
      options: {
        collaborative: { you: "Closely with a team", role: "Close teamwork" },
        independent: { you: "Independently, with support nearby", role: "Mostly independent tasks" },
        both: { you: "A mix of teamwork and independent tasks", role: "A mix of both" },
      },
    },
  ];

  function isValid(style) {
    return (
      typeof style === "object" &&
      style !== null &&
      dimensions.every((dimension) => Object.hasOwn(dimension.options, style[dimension.key]))
    );
  }

  function pick(style) {
    return Object.fromEntries(dimensions.map((dimension) => [dimension.key, style[dimension.key]]));
  }

  function readProfile() {
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey));
      return isValid(saved) ? pick(saved) : null;
    } catch {
      return null;
    }
  }

  function saveProfile(style) {
    if (!isValid(style)) {
      return false;
    }
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(pick(style)));
      return true;
    } catch {
      return false;
    }
  }

  function clearProfile() {
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Storage unavailable: nothing was saved.
    }
  }

  // "match": same answer. "close": one side chose the flexible middle option. "different": opposite answers.
  function compare(roleStyle, personStyle) {
    if (!isValid(roleStyle) || !isValid(personStyle)) {
      return null;
    }
    const rows = dimensions.map((dimension) => {
      const roleValue = roleStyle[dimension.key];
      const personValue = personStyle[dimension.key];
      const result =
        roleValue === personValue
          ? "match"
          : roleValue === dimension.flexible || personValue === dimension.flexible
            ? "close"
            : "different";
      return {
        key: dimension.key,
        label: dimension.label,
        role: dimension.options[roleValue].role,
        person: dimension.options[personValue].you,
        result,
      };
    });
    return {
      rows,
      matches: rows.filter((row) => row.result === "match").length,
      close: rows.filter((row) => row.result === "close").length,
      total: rows.length,
    };
  }

  const resultLabels = { match: "Match", close: "Partly", different: "Different" };

  function summaryText(comparison) {
    const parts = [`Matches ${comparison.matches} of ${comparison.total}`];
    if (comparison.close > 0) {
      parts.push(`${comparison.close} partly`);
    }
    return parts.join(", ");
  }

  // Builds a small table: question, the role, the person, and the result.
  function renderComparison(comparison, personHeading) {
    const table = document.createElement("table");
    table.className = "fit-table";
    const head = document.createElement("thead");
    const headRow = document.createElement("tr");
    for (const text of ["", "This role", personHeading, ""]) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = text;
      headRow.append(cell);
    }
    head.append(headRow);
    const body = document.createElement("tbody");
    for (const row of comparison.rows) {
      const tableRow = document.createElement("tr");
      const label = document.createElement("th");
      label.scope = "row";
      label.textContent = row.label;
      const role = document.createElement("td");
      role.textContent = row.role;
      role.dataset.label = "This role";
      const person = document.createElement("td");
      person.textContent = row.person;
      person.dataset.label = personHeading;
      const result = document.createElement("td");
      const chip = document.createElement("span");
      chip.className = `fit-chip fit-${row.result}`;
      chip.textContent = resultLabels[row.result];
      result.append(chip);
      tableRow.append(label, role, person, result);
      body.append(tableRow);
    }
    table.append(head, body);
    return table;
  }

  function describeRole(roleStyle) {
    if (!isValid(roleStyle)) {
      return "";
    }
    return dimensions.map((dimension) => dimension.options[roleStyle[dimension.key]].role).join(" · ");
  }

  return {
    dimensions,
    isValid,
    readProfile,
    saveProfile,
    clearProfile,
    compare,
    summaryText,
    renderComparison,
    describeRole,
  };
})();
