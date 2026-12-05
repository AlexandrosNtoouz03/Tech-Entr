const demoAccountStorageKey = "fieldwork-demo-account-v1";
const demoEmployeeAccounts = [
  { id: "employee-thomas-watson", name: "Thomas Watson" },
  { id: "demo-mukaka-employee-01", name: "Ava Bennett" },
  { id: "demo-mukaka-employee-02", name: "Noah Carter" },
  { id: "demo-mukaka-employee-03", name: "Mila van Dijk" },
  { id: "demo-mukaka-employee-04", name: "Liam Foster" },
  { id: "demo-mukaka-employee-05", name: "Sofia Reed" },
  { id: "demo-mukaka-employee-06", name: "Oliver Janssen" },
  { id: "demo-mukaka-employee-07", name: "Emma Cole" },
  { id: "demo-mukaka-employee-08", name: "Mateo de Vries" },
  { id: "demo-mukaka-employee-09", name: "Zoe Martin" },
  { id: "demo-mukaka-employee-10", name: "Elias Brown" },
  { id: "demo-mukaka-employee-11", name: "Nina Bakker" },
  { id: "demo-mukaka-employee-12", name: "Theo Walker" },
  { id: "demo-mukaka-employee-13", name: "Maya Visser" },
  { id: "demo-mukaka-employee-14", name: "Amir Khan" },
  { id: "demo-mukaka-employee-15", name: "Finn Peters" },
  { id: "demo-mukaka-employee-16", name: "Layla Moore" },
  { id: "demo-mukaka-employee-17", name: "Lucas Smit" },
  { id: "demo-mukaka-employee-18", name: "Sara Green" },
  { id: "demo-mukaka-employee-19", name: "Hugo Mitchell" },
  { id: "demo-mukaka-employee-20", name: "Isla Cooper" },
].map((employee) => ({
  ...employee,
  role: "employee",
  companyId: "business-mukaka",
  companyName: "Mukaka",
}));
const demoAccounts = {
  business: {
    id: "business-mukaka",
    role: "business",
    name: "Mukaka",
  },
  student: {
    id: "student-demo",
    role: "student",
    name: "Demo Student",
  },
  employee: demoEmployeeAccounts[0],
};
const recognizedDemoAccounts = [
  ...Object.values(demoAccounts),
  ...demoEmployeeAccounts,
];

function reportDemoAccountError(message, error) {
  const status = document.querySelector("#demo-account-status, #storage-status");
  if (status) {
    status.textContent = message;
  }
  console.error(message, error);
}

function readDemoAccount() {
  let savedAccount;
  try {
    const serialized = window.sessionStorage.getItem(demoAccountStorageKey);
    if (serialized === null) {
      return null;
    }
    savedAccount = JSON.parse(serialized);
  } catch (error) {
    reportDemoAccountError(
      "Demo account information could not be read. Clear this site's saved data and try again.",
      error,
    );
    return null;
  }

  const matchingAccount =
    typeof savedAccount === "object" && savedAccount !== null
      ? recognizedDemoAccounts.find(
          (account) =>
            Object.keys(account).length === Object.keys(savedAccount).length &&
            Object.entries(account).every(([key, value]) => savedAccount[key] === value),
        )
      : null;
  if (!matchingAccount) {
    reportDemoAccountError(
      "The saved demo account is not recognized. Choose an account again to continue.",
      new TypeError("Saved demo account data has an unexpected format."),
    );
    return null;
  }
  return matchingAccount;
}

function readEmployeeDisplayName(account) {
  try {
    const saved = window.localStorage.getItem("fieldwork-employee-scheduling-roles-v1");
    if (saved === null) {
      return account.name;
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
      return account.name;
    }

    const name = directoryState.employeeNames?.[account.companyId]?.[account.id];
    if (
      name !== undefined &&
      (typeof name !== "string" || name.trim() !== name || name.length === 0 || name.length > 60)
    ) {
      throw new TypeError("Saved employee name has an unexpected format.");
    }
    return name ?? account.name;
  } catch (error) {
    reportDemoAccountError(
      "The saved employee name could not be read. Clear this site's saved data and try again.",
      error,
    );
    return account.name;
  }
}

document.querySelectorAll("[data-demo-signin]").forEach((link) => {
  link.addEventListener("click", (event) => {
    const account = demoAccounts[link.dataset.demoSignin];
    if (!account) {
      event.preventDefault();
      reportDemoAccountError(
        "That demo account is not available. Choose another account.",
        new TypeError("Unknown demo account selection."),
      );
      return;
    }

    try {
      window.sessionStorage.setItem(demoAccountStorageKey, JSON.stringify(account));
    } catch (error) {
      event.preventDefault();
      reportDemoAccountError(
        "Demo sign-in could not be saved in this browser. Check storage access and try again.",
        error,
      );
    }
  });
});

const employeeDemoSignInForm = document.querySelector("#employee-demo-signin-form");
if (employeeDemoSignInForm instanceof HTMLFormElement) {
  employeeDemoSignInForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const employeeSelect = employeeDemoSignInForm.querySelector(
      "[data-demo-employee-select]",
    );
    const employeeAccount = demoEmployeeAccounts.find(
      (account) => account.id === employeeSelect?.value,
    );
    if (!employeeAccount) {
      reportDemoAccountError(
        "Choose a recognized Mukaka employee account.",
        new TypeError("Unknown demo employee account selection."),
      );
      return;
    }

    try {
      window.sessionStorage.setItem(
        demoAccountStorageKey,
        JSON.stringify(employeeAccount),
      );
      window.location.assign("employee.html");
    } catch (error) {
      reportDemoAccountError(
        "Demo sign-in could not be saved in this browser. Check storage access and try again.",
        error,
      );
    }
  });
}

document.querySelectorAll("[data-demo-signout]").forEach((button) => {
  button.addEventListener("click", async () => {
    if (button instanceof HTMLButtonElement) {
      button.disabled = true;
    }
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Server sign-out failed.");
      }
      window.sessionStorage.removeItem(demoAccountStorageKey);
      window.location.assign("index.html#audience-cards");
    } catch (error) {
      reportDemoAccountError(
        "Sign-out could not be completed. Check your connection and try again.",
        error,
      );
      if (button instanceof HTMLButtonElement) {
        button.disabled = false;
      }
    }
  });
});

const pageRoles = (
  document.body.dataset.accountRoles ?? document.body.dataset.accountRole ?? ""
)
  .split(",")
  .map((role) => role.trim())
  .filter(Boolean);
const pageAccount = readDemoAccount();
const pageAccountName =
  pageAccount?.role === "employee" ? readEmployeeDisplayName(pageAccount) : pageAccount?.name;
if (pageRoles.length > 0 && !pageRoles.includes(pageAccount?.role)) {
  const accountButton =
    pageRoles.length === 1
      ? {
          business: "business-account-button",
          student: "student-account-button",
          employee: "employee-account-button",
        }[pageRoles[0]]
      : "student-account-button";
  window.location.replace(`index.html#${accountButton}`);
} else if (pageRoles.length > 0 && pageAccount) {
  const badge = document.querySelector("#demo-account-badge");
  const signOutButton = document.querySelector("[data-demo-signout]");
  if (badge) {
    badge.textContent =
      pageAccount.role === "employee"
        ? `Employee: ${pageAccountName} · ${pageAccount.companyName}`
        : pageAccount.role === "business"
          ? `Manager: ${pageAccountName}`
          : `Job seeker: ${pageAccountName}`;
    badge.hidden = false;
  }
  if (signOutButton) {
    signOutButton.hidden = false;
  }

  const businessName = document.querySelector('input[name="business"]');
  if (pageAccount.role === "business" && businessName instanceof HTMLInputElement) {
    businessName.value = pageAccount.name;
  }

  const employeeName = document.querySelector('input[name="employeeName"]');
  if (pageAccount.role === "employee" && employeeName instanceof HTMLInputElement) {
    employeeName.value = pageAccountName;
    employeeName.defaultValue = pageAccountName;
  }

  if (pageAccount.role === "employee") {
    document.body.dataset.companyId = pageAccount.companyId;
    document.body.dataset.employeeId = pageAccount.id;
    const companyName = document.querySelector("#employee-company-name");
    if (companyName) {
      companyName.textContent = pageAccount.companyName;
    }

    const employeeIdInput = document.querySelector('input[name="employeeId"]');
    const companyIdInput = document.querySelector('input[name="companyId"]');
    const companyNameInput = document.querySelector('input[name="companyName"]');
    if (employeeIdInput instanceof HTMLInputElement) {
      employeeIdInput.value = pageAccount.id;
      employeeIdInput.defaultValue = pageAccount.id;
    }
    if (companyIdInput instanceof HTMLInputElement) {
      companyIdInput.value = pageAccount.companyId;
      companyIdInput.defaultValue = pageAccount.companyId;
    }
    if (companyNameInput instanceof HTMLInputElement) {
      companyNameInput.value = pageAccount.companyName;
      companyNameInput.defaultValue = pageAccount.companyName;
    }
  } else if (pageAccount.role === "business") {
    document.body.dataset.companyId = pageAccount.id;
  } else if (pageAccount.role === "student") {
    const employeeName = document.querySelector('input[name="employeeName"]');
    if (employeeName instanceof HTMLInputElement) {
      employeeName.value = pageAccount.name;
    }
  }
}
