const expectedWorkforceRole = document.body.dataset.workforceRole;
const workforceStatus = document.querySelector("#workforce-page-status");

window.workforceSessionReady = (async () => {
  try {
    const response = await fetch("/api/auth/session", { credentials: "same-origin" });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "Could not verify your account.");
    }
    if (!result.configured) {
      if (workforceStatus) {
        workforceStatus.textContent = "Secure employee accounts are not configured. See the setup instructions in README.";
      }
      return null;
    }
    if (!result.authenticated) {
      const next = expectedWorkforceRole === "manager" ? "timesheets.html" : "timeclock.html";
      window.location.replace(`signin.html?next=${encodeURIComponent(next)}`);
      return null;
    }
    if (expectedWorkforceRole && result.identity.role !== expectedWorkforceRole) {
      window.location.replace(result.identity.role === "manager" ? "timesheets.html" : "timeclock.html");
      return null;
    }
    if (result.identity.role === "employee") {
      document.body.dataset.employeeId = result.identity.employeeId;
      document.body.dataset.companyId = result.identity.companyId;
      document.body.dataset.companyName = result.identity.companyName;
      const companyName = document.querySelector("#employee-company-name");
      if (companyName) {
        companyName.textContent = result.identity.companyName;
      }
    }
    window.fieldworkIdentity = result.identity;
    const badge = document.querySelector("#workforce-account-badge");
    if (badge) {
      badge.textContent =
        result.identity.role === "manager"
          ? `Manager · ${result.identity.companyName}`
          : `${result.identity.employeeName} · ${result.identity.companyName}`;
      badge.hidden = false;
    }
    if (workforceStatus) {
      workforceStatus.textContent =
        result.mode === "local"
          ? "Local MVP demo mode: this session uses demo accounts and local computer storage, not Supabase."
          : "";
    }
    return result.identity;
  } catch (error) {
    if (workforceStatus) {
      workforceStatus.textContent = error.message;
    }
    return null;
  }
})();

document.querySelectorAll("[data-workforce-signout]").forEach((button) => {
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Could not sign out.");
      }
      window.sessionStorage.removeItem("fieldwork-demo-account-v1");
      window.location.assign("signin.html");
    } catch (error) {
      button.disabled = false;
      if (workforceStatus) {
        workforceStatus.textContent = `Sign-out failed: ${error.message}`;
      }
    }
  });
});
