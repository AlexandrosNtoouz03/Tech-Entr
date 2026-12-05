const signInForm = document.querySelector("#workforce-signin-form");
const signInStatus = document.querySelector("#workforce-signin-status");
const registerButton = document.querySelector("#workforce-register-button");
const demoAccountStorageKey = "fieldwork-demo-account-v1";

function mirrorLegacyWorkspaceAccount(identity) {
  const demoAccount =
    identity.role === "manager"
      ? { id: "business-mukaka", role: "business", name: "Mukaka" }
      : {
          id: identity.employeeId,
          name: identity.employeeName,
          role: "employee",
          companyId: identity.companyId,
          companyName: identity.companyName,
        };
  try {
    window.sessionStorage.setItem(demoAccountStorageKey, JSON.stringify(demoAccount));
  } catch (error) {
    console.error("Could not prepare the legacy demo workspace session.", error);
    if (signInStatus) {
      signInStatus.textContent =
        "You are signed in, but legacy timetable links may not work because browser session storage is unavailable.";
    }
  }
}

async function getWorkforceSession() {
  const response = await fetch("/api/auth/session", { credentials: "same-origin" });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || "Could not check the sign-in service.");
  }
  return result;
}

if (signInForm instanceof HTMLFormElement) {
  getWorkforceSession()
    .then((session) => {
      if (session.mode === "local" && signInStatus) {
        signInStatus.textContent =
          "Local MVP demo mode is active. Demo sign-in details are in the README; this mode does not connect to Supabase.";
      }
      if (session.authenticated) {
        mirrorLegacyWorkspaceAccount(session.identity);
        window.location.replace(session.identity.role === "manager" ? "timesheets.html" : "timeclock.html");
      } else if (!session.configured && signInStatus) {
        signInStatus.textContent = "Secure sign-in is not configured yet. Ask the site administrator to finish the Supabase setup.";
      }
    })
    .catch((error) => {
      if (signInStatus) {
        signInStatus.textContent = error.message;
      }
    });

  signInForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = signInForm.querySelector('button[type="submit"]');
    const formData = new FormData(signInForm);
    if (submitButton instanceof HTMLButtonElement) {
      submitButton.disabled = true;
    }
    if (signInStatus) {
      signInStatus.textContent = "Signing in…";
    }
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: formData.get("email"),
          password: formData.get("password"),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Sign-in failed. Check your details and try again.");
      }
      mirrorLegacyWorkspaceAccount(result.identity);
      window.location.assign(result.identity.role === "manager" ? "timesheets.html" : "timeclock.html");
    } catch (error) {
      if (signInStatus) {
        signInStatus.textContent = error.message;
      }
      if (submitButton instanceof HTMLButtonElement) {
        submitButton.disabled = false;
      }
    }
  });

  registerButton?.addEventListener("click", async () => {
    const email = signInForm.elements.namedItem("email");
    const password = signInForm.elements.namedItem("password");
    if (
      !(email instanceof HTMLInputElement) ||
      !(password instanceof HTMLInputElement) ||
      !signInForm.reportValidity()
    ) {
      return;
    }
    if (password.value.length < 12) {
      if (signInStatus) {
        signInStatus.textContent = "Choose a password with at least 12 characters.";
      }
      return;
    }

    registerButton.disabled = true;
    if (signInStatus) {
      signInStatus.textContent = "Submitting your account request…";
    }
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.value, password: password.value }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Could not submit the account request.");
      }
      if (signInStatus) {
        signInStatus.textContent = result.message;
      }
    } catch (error) {
      if (signInStatus) {
        signInStatus.textContent = error.message;
      }
    } finally {
      registerButton.disabled = false;
    }
  });
}
