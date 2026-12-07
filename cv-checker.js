const cvFileInput = document.querySelector("#cv-file");
const selectedFile = document.querySelector("#selected-file");
const cvStatus = document.querySelector("#cv-status");
const jobDataStatus = document.querySelector("#job-data-status");
const cvResults = document.querySelector("#cv-results");
const aiButton = document.querySelector("#cv-ai-button");
const aiStatus = document.querySelector("#cv-ai-status");
const aiResults = document.querySelector("#cv-ai-results");
const aiMaximumJobs = 20;
const aiMaximumCvCharacters = 40000;
const jobStorageKey = "fieldwork-employment-listings-v1";
const maximumFileSize = 10 * 1024 * 1024;
const pdfJsModuleUrl = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs";
const pdfJsWorkerUrl =
  "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs";
const allowedTypes = new Map([
  [".pdf", ["", "application/pdf"]],
  [
    ".docx",
    ["", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ],
]);
const ignoredTerms = new Set([
  "about",
  "across",
  "after",
  "along",
  "also",
  "among",
  "and",
  "are",
  "assistant",
  "been",
  "both",
  "business",
  "can",
  "contract",
  "could",
  "days",
  "does",
  "each",
  "employment",
  "experience",
  "from",
  "have",
  "help",
  "hours",
  "into",
  "join",
  "looking",
  "more",
  "need",
  "other",
  "part",
  "people",
  "role",
  "service",
  "team",
  "their",
  "this",
  "those",
  "through",
  "with",
  "work",
  "your",
]);

function createCvTextElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  element.textContent = text;
  return element;
}

function isJobListing(value) {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.business === "string" &&
    typeof value.contractType === "string" &&
    typeof value.hoursPerWeek === "string" &&
    typeof value.description === "string" &&
    typeof value.isDemo === "boolean"
  );
}

function readJobListings() {
  let serialized;
  try {
    serialized = window.localStorage.getItem(jobStorageKey);
  } catch (error) {
    console.error("Could not read saved employer listings.", error);
    return {
      jobs: null,
      message: "Browser storage is unavailable, so employer listings could not be loaded.",
    };
  }

  if (serialized === null) {
    // Nothing saved yet: use the sample jobs the jobs page shows (defined in script.js).
    const samples = typeof sampleJobs !== "undefined" && Array.isArray(sampleJobs) ? sampleJobs : [];
    return {
      jobs: samples,
      message: `${samples.length} job ${samples.length === 1 ? "listing is" : "listings are"} ready to compare.`,
    };
  }

  try {
    const savedListings = JSON.parse(serialized);
    if (!Array.isArray(savedListings) || !savedListings.every(isJobListing)) {
      throw new TypeError("Saved employer listing data has an unexpected format.");
    }

    return {
      jobs: savedListings,
      message:
        savedListings.length === 0
          ? "There are no job listings to compare yet."
          : `${savedListings.length} job ${savedListings.length === 1 ? "listing is" : "listings are"} ready to compare.`,
    };
  } catch (error) {
    console.error("Could not parse saved employer listings.", error);
    return {
      jobs: null,
      message: "Saved employer listing data could not be read. Clear this site's saved data and reload.",
    };
  }
}

function updateJobDataStatus() {
  const storedData = readJobListings();
  availableJobs = storedData.jobs;
  jobDataStatus.textContent = storedData.message;

  if (availableJobs === null) {
    cvResults.replaceChildren(createCvTextElement("p", "empty-state", storedData.message));
  } else if (cvText) {
    renderComparisons(cvText);
  } else if (availableJobs.length === 0) {
    cvResults.replaceChildren(
      createCvTextElement(
        "p",
        "empty-state",
        "There are no job listings yet. Once jobs are posted, upload your CV to compare automatically.",
      ),
    );
  } else if (availableJobs === null) {
    cvResults.replaceChildren(createCvTextElement("p", "empty-state", storedData.message));
  }
  updateAiAvailability();
}

function updateAiAvailability() {
  if (!(aiButton instanceof HTMLButtonElement) || !(aiStatus instanceof HTMLElement)) {
    return;
  }
  if (aiRequest) {
    aiButton.disabled = true;
    return;
  }
  if (!cvText) {
    aiButton.disabled = true;
    aiStatus.textContent = "Choose a CV first.";
    return;
  }
  if (!Array.isArray(availableJobs) || availableJobs.length === 0) {
    aiButton.disabled = true;
    aiStatus.textContent = "AI feedback needs at least one job listing.";
    return;
  }
  if (cvText.trim().length > aiMaximumCvCharacters) {
    aiButton.disabled = true;
    aiStatus.textContent = "This CV is too long for AI feedback. Shorten it to under 40,000 characters.";
    return;
  }
  aiButton.disabled = false;
  const count = Math.min(availableJobs.length, aiMaximumJobs);
  aiStatus.textContent =
    availableJobs.length > aiMaximumJobs
      ? `Ready. AI feedback covers the first ${aiMaximumJobs} of ${availableJobs.length} listings.`
      : `Ready to review your CV against ${count} ${count === 1 ? "listing" : "listings"}.`;
}

function resetAiFeedback() {
  if (aiRequest) {
    aiRequest.abort();
    aiRequest = null;
  }
  if (aiResults instanceof HTMLElement) {
    aiResults.hidden = true;
    aiResults.replaceChildren();
  }
  updateAiAvailability();
}

function appendAiList(container, headingText, items, emptyText) {
  const section = document.createElement("section");
  section.className = "cv-result-section";
  section.append(createCvTextElement("h3", "", headingText));
  if (items.length === 0) {
    section.append(createCvTextElement("p", "cv-keyword-empty", emptyText));
  } else {
    const list = document.createElement("ul");
    list.className = "cv-ai-list";
    items.forEach((item) => list.append(createCvTextElement("li", "", item)));
    section.append(list);
  }
  container.append(section);
}

function renderAiFeedback(feedback, jobs) {
  const jobsById = new Map(jobs.map((job) => [job.id, job]));
  const fragment = document.createDocumentFragment();
  fragment.append(createCvTextElement("p", "eyebrow", "AI feedback"));

  const overall = document.createElement("article");
  overall.className = "cv-job-result";
  overall.append(createCvTextElement("h3", "cv-job-title", "Your CV overall"));
  overall.append(createCvTextElement("p", "cv-ai-summary", feedback.overallSummary));
  fragment.append(overall);

  feedback.jobs.forEach((entry) => {
    const job = jobsById.get(entry.jobId);
    if (!job) {
      return;
    }
    const card = document.createElement("article");
    card.className = "cv-job-result";
    card.append(createCvTextElement("h3", "cv-job-title", job.title));
    card.append(
      createCvTextElement("p", "cv-job-meta", `${job.business} · ${job.contractType} · ${job.hoursPerWeek}`),
    );
    card.append(createCvTextElement("p", "cv-ai-summary", entry.fitSummary));
    appendAiList(card, "Things to know before applying", entry.thingsToKnow || [], "Nothing extra to flag for this listing.");
    appendAiList(card, "What matches", entry.strengths, "No clear matches were found.");
    appendAiList(card, "Not shown in your CV", entry.gaps, "No gaps were found.");
    appendAiList(card, "Suggested edits", entry.suggestions, "No suggestions for this listing.");
    fragment.append(card);
  });

  fragment.append(
    createCvTextElement(
      "p",
      "cv-comparison-note",
      "AI feedback can be wrong. It is a prompt to review your CV, not a hiring decision, and something missing from your CV doesn't mean you lack the skill.",
    ),
  );
  aiResults.replaceChildren(fragment);
  aiResults.hidden = false;
}

async function requestAiFeedback() {
  if (aiRequest || !cvText || !Array.isArray(availableJobs) || availableJobs.length === 0) {
    return;
  }
  const jobs = availableJobs.slice(0, aiMaximumJobs).map((job) => ({
    id: job.id,
    title: job.title,
    business: job.business,
    location: typeof job.location === "string" ? job.location : "",
    contractType: job.contractType,
    hoursPerWeek: job.hoursPerWeek,
    description: job.description,
    ...(typeof job.hourlyRate === "number" ? { hourlyRate: job.hourlyRate } : {}),
  }));
  const controller = new AbortController();
  aiRequest = controller;
  aiButton.disabled = true;
  aiButton.textContent = "Reviewing…";
  aiStatus.textContent = "Claude is reading your CV. This usually takes under a minute.";

  try {
    const response = await fetch("/api/cv-feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cvText, jobs }),
      signal: controller.signal,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.error || "The AI checker failed. Try again later.");
    }
    if (aiRequest !== controller) {
      return;
    }
    renderAiFeedback(result, jobs);
    aiRequest = null;
    updateAiAvailability();
    aiStatus.textContent = "AI feedback is ready above the keyword comparison.";
  } catch (error) {
    if (controller.signal.aborted || aiRequest !== controller) {
      return;
    }
    aiRequest = null;
    updateAiAvailability();
    aiStatus.textContent =
      error instanceof TypeError
        ? "The AI checker couldn't be reached. Make sure the ShiftMatch server is running."
        : error.message;
    console.error("AI CV feedback failed.", error);
  } finally {
    if (aiButton instanceof HTMLButtonElement) {
      aiButton.textContent = "Get AI feedback";
    }
  }
}

function extractKeywords(text, maximumTerms = Number.POSITIVE_INFINITY) {
  const tokens = text.toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return [...new Set(tokens.filter((token) => !ignoredTerms.has(token)))].slice(0, maximumTerms);
}

function matchesKeyword(requirement, cvTerms) {
  return cvTerms.some((term) => {
    if (term === requirement) {
      return true;
    }

    const compareLength = Math.min(requirement.length, term.length);
    let commonCharacters = 0;
    while (
      commonCharacters < compareLength &&
      requirement[commonCharacters] === term[commonCharacters]
    ) {
      commonCharacters += 1;
    }
    return commonCharacters >= Math.min(6, requirement.length, term.length);
  });
}

function appendKeywordSection(container, headingText, keywords, emptyText, suggestionMode) {
  const section = document.createElement("section");
  section.className = "cv-result-section";
  section.append(createCvTextElement("h3", "", headingText));

  if (keywords.length === 0) {
    section.append(createCvTextElement("p", "cv-keyword-empty", emptyText));
    container.append(section);
    return;
  }

  const list = document.createElement("ul");
  list.className = "cv-keyword-list";
  keywords.forEach((keyword) => {
    const item = document.createElement("li");
    item.textContent = suggestionMode
      ? `If accurate, add an example that demonstrates "${keyword}".`
      : keyword;
    list.append(item);
  });
  section.append(list);
  container.append(section);
}

function renderComparisons(text) {
  if (availableJobs === null) {
    return;
  }
  if (availableJobs.length === 0) {
    cvResults.replaceChildren(
      createCvTextElement(
        "p",
        "empty-state",
        "There are no job listings yet, so there is nothing to compare.",
      ),
    );
    return;
  }

  const results = document.createDocumentFragment();
  results.append(
    createCvTextElement(
      "p",
      "cv-comparison-note",
      "These suggestions compare words in each listing with selectable text in your CV. They are prompts to review your CV, not a measure of your suitability.",
    ),
  );

  availableJobs.forEach((job) => {
    const listingTerms = extractKeywords(`${job.title} ${job.description}`, 12);
    const cvTerms = extractKeywords(text);
    const matchedTerms = listingTerms.filter((term) => matchesKeyword(term, cvTerms));
    const matchedTermSet = new Set(matchedTerms);
    const missingTerms = listingTerms.filter((term) => !matchedTermSet.has(term));
    const card = document.createElement("article");
    card.className = "cv-job-result";
    card.append(createCvTextElement("h3", "cv-job-title", job.title));
    card.append(
      createCvTextElement(
        "p",
        "cv-job-meta",
        `${job.business} · ${job.contractType} · ${job.hoursPerWeek}`,
      ),
    );
    appendKeywordSection(
      card,
      "Terms found in your CV",
      matchedTerms,
      "No listing keywords were found in the CV text.",
      false,
    );
    appendKeywordSection(
      card,
      "Consider mentioning, if relevant",
      missingTerms,
      "The listing keywords are represented in the CV text.",
      true,
    );
    results.append(card);
  });

  cvResults.replaceChildren(results);
}

async function extractPdfText(file) {
  let pdfJs;
  try {
    pdfJs = await import(pdfJsModuleUrl);
  } catch (error) {
    throw new Error("The PDF reader could not load. Check your internet connection and reload.", {
      cause: error,
    });
  }
  pdfJs.GlobalWorkerOptions.workerSrc = pdfJsWorkerUrl;
  const loadingTask = pdfJs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  });
  const pdf = await loadingTask.promise;

  try {
    const pageTexts = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      pageTexts.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
    }
    return pageTexts.join("\n");
  } finally {
    await loadingTask.destroy();
  }
}

async function extractDocxText(file) {
  if (!(window.mammoth && typeof window.mammoth.extractRawText === "function")) {
    throw new Error("The Word document reader could not load. Check your internet connection and reload.");
  }
  const result = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return result.value;
}

let availableJobs = [];
let cvText = "";
let processingRequest = 0;
let aiRequest = null;

if (
  cvFileInput instanceof HTMLInputElement &&
  selectedFile instanceof HTMLElement &&
  cvStatus instanceof HTMLElement &&
  jobDataStatus instanceof HTMLElement &&
  cvResults instanceof HTMLElement
) {
  updateJobDataStatus();

  cvFileInput.addEventListener("change", async () => {
    const requestId = processingRequest + 1;
    processingRequest = requestId;
    const file = cvFileInput.files?.[0];
    cvText = "";
    cvResults.replaceChildren();
    resetAiFeedback();

    if (!file) {
      selectedFile.textContent = "No CV selected.";
      cvStatus.textContent = "Select a CV file to compare it with the current job listings.";
      return;
    }

    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    const acceptedMimeTypes = allowedTypes.get(extension);
    if (!acceptedMimeTypes || !acceptedMimeTypes.includes(file.type)) {
      cvFileInput.value = "";
      selectedFile.textContent = "No CV selected.";
      cvStatus.textContent = "Choose a PDF or DOCX file. This file type is not supported.";
      return;
    }

    if (file.size > maximumFileSize) {
      cvFileInput.value = "";
      selectedFile.textContent = "No CV selected.";
      cvStatus.textContent = "The selected file is larger than 10 MB. Choose a smaller file.";
      return;
    }

    if (availableJobs === null) {
      cvStatus.textContent = "Job listings could not be loaded, so the CV was not processed.";
      cvResults.replaceChildren(
        createCvTextElement("p", "empty-state", jobDataStatus.textContent),
      );
      return;
    }

    selectedFile.textContent = `${file.name} selected.`;
    cvStatus.textContent = "Reading your CV locally. It is not being uploaded or saved.";

    try {
      const extractedText =
        extension === ".pdf" ? await extractPdfText(file) : await extractDocxText(file);
      if (requestId !== processingRequest) {
        return;
      }
      if (extractedText.trim().length === 0) {
        throw new Error(
          "No selectable text was found. Scanned PDFs need OCR, which is not included in this tool.",
        );
      }

      cvText = extractedText;
      const sizeInMegabytes = (file.size / (1024 * 1024)).toFixed(2);
      selectedFile.textContent = `${file.name} processed locally (${sizeInMegabytes} MB).`;
      cvStatus.textContent = "CV text extracted locally. Comparing it with the current job listings.";
      renderComparisons(cvText);
      updateAiAvailability();
    } catch (error) {
      if (requestId !== processingRequest) {
        return;
      }
      cvText = "";
      cvResults.replaceChildren(createCvTextElement("p", "empty-state", error.message));
      cvStatus.textContent = "The CV could not be compared. Review the message in the results panel.";
      console.error("CV extraction and comparison failed.", error);
    }
  });

  if (aiButton instanceof HTMLButtonElement) {
    aiButton.addEventListener("click", requestAiFeedback);
  }

  window.addEventListener("storage", (event) => {
    if (event.key === jobStorageKey || event.key === null) {
      updateJobDataStatus();
    }
  });
}
