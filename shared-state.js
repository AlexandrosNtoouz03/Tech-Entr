// Keeps shared data (posted jobs, availability, employee roles, team settings) the
// same on every device. The server puts the latest values into the page; this script
// copies them into localStorage before the page's own scripts run, and sends every
// later change to those keys back to the server.
(() => {
  const sharedKeys = Array.isArray(window.__SHIFTMATCH_SHARED_KEYS__)
    ? window.__SHIFTMATCH_SHARED_KEYS__
    : [];
  const sharedState = window.__SHIFTMATCH_SHARED_STATE__ || {};
  let storage;
  try {
    storage = window.localStorage;
  } catch {
    return;
  }
  if (!storage || sharedKeys.length === 0) {
    return;
  }

  const originalSetItem = Storage.prototype.setItem;
  const originalRemoveItem = Storage.prototype.removeItem;

  for (const key of sharedKeys) {
    if (!Object.prototype.hasOwnProperty.call(sharedState, key)) {
      continue;
    }
    try {
      if (sharedState[key] === null) {
        originalRemoveItem.call(storage, key);
      } else {
        originalSetItem.call(storage, key, sharedState[key]);
      }
    } catch (error) {
      console.error("Could not load shared data into this browser.", error);
    }
  }

  function sendToServer(key, value) {
    const body = JSON.stringify({ key, value });
    fetch("/api/shared-state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      // keepalive lets the save finish if the page navigates away, but is limited to 64 KB.
      keepalive: body.length < 60000,
    })
      .then((response) => {
        if (!response.ok) {
          console.warn(`Shared data was saved in this browser only (server answered ${response.status}).`);
        }
      })
      .catch((error) => {
        console.warn("Shared data was saved in this browser only.", error);
      });
  }

  Storage.prototype.setItem = function setItem(key, value) {
    originalSetItem.call(this, key, value);
    if (this === storage && sharedKeys.includes(String(key))) {
      sendToServer(String(key), String(value));
    }
  };

  Storage.prototype.removeItem = function removeItem(key) {
    originalRemoveItem.call(this, key);
    if (this === storage && sharedKeys.includes(String(key))) {
      sendToServer(String(key), null);
    }
  };
})();
