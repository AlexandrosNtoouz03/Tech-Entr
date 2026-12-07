// Home page A/B test: variant A keeps the original job seeker card text,
// variant B shows a student-focused message. Each visitor keeps the same variant.
// Add ?variant=A or ?variant=B to the URL to preview a version without recording anything.
(() => {
  const variantStorageKey = "shiftmatch-ab-job-seeker-card-v1";
  const visitorStorageKey = "shiftmatch-ab-visitor-id";
  const title = document.querySelector("#job-seeker-card-title");
  const card = document.querySelector("#student-account-button");
  if (!(title instanceof HTMLElement) || !(card instanceof HTMLElement)) {
    return;
  }

  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Storage blocked: the visitor still sees a variant, it just isn't remembered.
    }
  }

  const forcedVariant = new URLSearchParams(window.location.search).get("variant");
  const isPreview = forcedVariant === "A" || forcedVariant === "B";

  let variant = isPreview ? forcedVariant : readStorage(variantStorageKey);
  if (variant !== "A" && variant !== "B") {
    variant = Math.random() < 0.5 ? "A" : "B";
    writeStorage(variantStorageKey, variant);
  }

  if (variant === "B") {
    title.replaceChildren(
      document.createTextNode("Flexible hospitality jobs"),
      document.createElement("br"),
      document.createTextNode("around your studies."),
    );
  }
  card.dataset.abVariant = variant;

  if (isPreview) {
    return;
  }

  let visitorId = readStorage(visitorStorageKey);
  if (!visitorId || !/^[A-Za-z0-9-]{8,64}$/.test(visitorId)) {
    visitorId =
      typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    writeStorage(visitorStorageKey, visitorId);
  }

  function send(event) {
    fetch("/api/ab/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variant, event, visitorId }),
      keepalive: true,
    }).catch(() => {
      // Tracking must never break the page.
    });
  }

  send("view");
  card.addEventListener("click", () => send("click"));
})();
