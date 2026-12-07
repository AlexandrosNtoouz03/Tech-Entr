const abResultsBody = document.querySelector("#ab-results-body");
const abTestSummary = document.querySelector("#ab-test-summary");
const abStorageNote = document.querySelector("#ab-storage-note");
const abRefreshButton = document.querySelector("#ab-refresh");

function percentage(value) {
  return value === null ? "–" : `${(value * 100).toFixed(1)}%`;
}

function abCell(text) {
  const cell = document.createElement("td");
  cell.textContent = text;
  return cell;
}

async function loadAbResults() {
  abTestSummary.textContent = "Loading…";
  try {
    const response = await fetch("/api/ab/results", { cache: "no-store" });
    const results = await response.json();
    if (!response.ok) {
      throw new Error(results.error || "The results could not be loaded.");
    }

    const rows = ["A", "B"].map((variant) => {
      const data = results.variants[variant];
      const row = document.createElement("tr");
      row.append(
        abCell(variant),
        abCell(data.text),
        abCell(String(data.visitors)),
        abCell(String(data.clickers)),
        abCell(percentage(data.conversionRate)),
      );
      return row;
    });
    abResultsBody.replaceChildren(...rows);

    if (!results.test) {
      abTestSummary.textContent = "Not enough data yet for a statistical test: both variants need visitors, and at least one click and one non-click overall.";
    } else {
      const { chiSquare, pValue, smallSampleWarning } = results.test;
      const verdict =
        pValue < 0.05
          ? "The difference is statistically significant at the 5% level."
          : "The difference is not statistically significant at the 5% level (a null result is fine to report).";
      abTestSummary.textContent =
        `Chi-square = ${chiSquare.toFixed(3)}, p = ${pValue.toFixed(4)}. ${verdict}` +
        (smallSampleWarning
          ? " Caution: some expected counts are below 5, so the test is unreliable at this sample size."
          : "");
    }

    abStorageNote.textContent =
      `${results.totalEvents} events recorded. Last updated ${new Date(results.generatedAt).toLocaleString()}. ` +
      (results.storage === "supabase"
        ? "Saved in Supabase."
        : "Saved in a local file on the server: download the CSV regularly, as it can be lost when the server restarts.");
  } catch (error) {
    abResultsBody.replaceChildren();
    abTestSummary.textContent = error.message;
  }
}

if (abResultsBody && abTestSummary && abStorageNote) {
  loadAbResults();
  abRefreshButton?.addEventListener("click", loadAbResults);
}
