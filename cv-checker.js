const cvFileInput = document.querySelector("#cv-file");
const selectedFile = document.querySelector("#selected-file");
const cvStatus = document.querySelector("#cv-status");
const jobDataStatus = document.querySelector("#job-data-status");
const cvResults = document.querySelector("#cv-results");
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
    return {
      jobs: [],
      message: "No employer listings are saved in this browser yet.",
    };
  }

  try {
    const savedListings = JSON.parse(serialized);
    if (!Array.isArray(savedListings) || !savedListings.every(isJobListing)) {
      throw new TypeError("Saved employer listing data has an unexpected format.");
    }

    const activeListings = savedListings.filter((job) => !job.isDemo);
    return {
      jobs: activeListings,
      message:
        activeListings.length === 0
          ? "No employer-posted listings are saved in this browser yet."
          : `${activeListings.length} employer ${activeListings.length === 1 ? "listing is" : "listings are"} ready to compare.`,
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
        "No employer-posted listings are saved in this browser. Once listings are posted here, upload your CV to compare automatically.",
      ),
    );
  } else if (availableJobs === null) {
    cvResults.replaceChildren(createCvTextElement("p", "empty-state", storedData.message));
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
        "No employer-posted listings are saved in this browser, so there is nothing to compare yet.",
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

    if (!file) {
      selectedFile.textContent = "No CV selected.";
      cvStatus.textContent = "Select a CV file to compare it with current employer listings.";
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
      cvStatus.textContent = "Employer listings could not be loaded, so the CV was not processed.";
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
      cvStatus.textContent = "CV text extracted locally. Comparing it with saved employer listings.";
      renderComparisons(cvText);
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

  window.addEventListener("storage", (event) => {
    if (event.key === jobStorageKey || event.key === null) {
      updateJobDataStatus();
    }
  });
}
