"use strict";

// A/B test on the home page's job seeker card.
// Events are stored in Supabase (table public.ab_events, see supabase-shiftmatch.sql)
// when SUPABASE_URL and SUPABASE_SECRET_KEY are set, otherwise in a local JSON file.

const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const EXPERIMENT = "job-seeker-card-v1";
const VARIANTS = ["A", "B"];
const EVENTS = ["view", "click"];
const VARIANT_DESCRIPTIONS = {
  A: "Find work that fits real life.",
  B: "Flexible hospitality jobs around your studies.",
};
const PAGE_SIZE = 1000;

class AbTestError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = "AbTestError";
    this.statusCode = statusCode;
  }
}

function validateEvent(body) {
  if (typeof body !== "object" || body === null) {
    throw new AbTestError(400, "Send the A/B event as JSON.");
  }
  const { variant, event, visitorId } = body;
  if (!VARIANTS.includes(variant)) {
    throw new AbTestError(400, "variant must be A or B.");
  }
  if (!EVENTS.includes(event)) {
    throw new AbTestError(400, "event must be view or click.");
  }
  if (typeof visitorId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(visitorId)) {
    throw new AbTestError(400, "visitorId is not valid.");
  }
  return { experiment: EXPERIMENT, variant, event, visitor_id: visitorId };
}

// Upper-tail probability of a chi-square value with 1 degree of freedom.
function chiSquarePValue(chiSquare) {
  const x = Math.sqrt(chiSquare / 2);
  // erfc approximation (Numerical Recipes), accurate to about 1e-7.
  const t = 1 / (1 + 0.5 * x);
  const erfc =
    t *
    Math.exp(
      -x * x -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return Math.min(1, Math.max(0, erfc));
}

function summarise(rows) {
  const viewers = { A: new Set(), B: new Set() };
  const clickers = { A: new Set(), B: new Set() };
  for (const row of rows) {
    if (!VARIANTS.includes(row.variant)) {
      continue;
    }
    if (row.event === "view") {
      viewers[row.variant].add(row.visitor_id);
    } else if (row.event === "click") {
      clickers[row.variant].add(row.visitor_id);
    }
  }

  const variants = {};
  for (const variant of VARIANTS) {
    // A click only counts for visitors who were also recorded viewing this variant.
    const visitors = viewers[variant].size;
    const converted = [...clickers[variant]].filter((id) => viewers[variant].has(id)).length;
    variants[variant] = {
      text: VARIANT_DESCRIPTIONS[variant],
      visitors,
      clickers: converted,
      conversionRate: visitors === 0 ? null : converted / visitors,
    };
  }

  // Pearson chi-square test on the 2x2 table (clicked / did not click by variant), no continuity correction.
  const a = variants.A.clickers;
  const b = variants.A.visitors - a;
  const c = variants.B.clickers;
  const d = variants.B.visitors - c;
  const total = a + b + c + d;
  let test = null;
  if (total > 0 && a + c > 0 && b + d > 0 && variants.A.visitors > 0 && variants.B.visitors > 0) {
    const chiSquare = (total * (a * d - b * c) ** 2) / ((a + b) * (c + d) * (a + c) * (b + d));
    const expected = [
      ((a + b) * (a + c)) / total,
      ((a + b) * (b + d)) / total,
      ((c + d) * (a + c)) / total,
      ((c + d) * (b + d)) / total,
    ];
    test = {
      method: "Pearson chi-square, 2x2, 1 degree of freedom, no continuity correction",
      chiSquare,
      pValue: chiSquarePValue(chiSquare),
      smallSampleWarning: expected.some((value) => value < 5),
    };
  }

  return { experiment: EXPERIMENT, metric: "Share of visitors who clicked the job seeker card", variants, test };
}

function toCsv(rows) {
  const lines = ["created_at,experiment,variant,event,visitor_id"];
  for (const row of rows) {
    lines.push([row.created_at, row.experiment, row.variant, row.event, row.visitor_id].join(","));
  }
  return `${lines.join("\n")}\n`;
}

function createAbTestService({
  supabaseUrl = process.env.SUPABASE_URL,
  secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
  dataFile = path.resolve(
    process.env.AB_TEST_DATA_PATH || path.join(process.cwd(), ".shiftmatch-ab-events.json"),
  ),
  fetchImpl = fetch,
  now = () => new Date(),
} = {}) {
  const baseUrl = typeof supabaseUrl === "string" ? supabaseUrl.replace(/\/+$/, "") : "";
  const usesSupabase = Boolean(baseUrl && secretKey);
  let localRows = null;
  let writeQueue = Promise.resolve();

  function supabaseHeaders(extra = {}) {
    const headers = { apikey: secretKey, Accept: "application/json", ...extra };
    if (!secretKey.startsWith("sb_secret_")) {
      headers.Authorization = `Bearer ${secretKey}`;
    }
    return headers;
  }

  async function supabaseFailure(response, action) {
    let detail = "";
    try {
      const payload = await response.json();
      detail = payload?.message || payload?.msg || "";
    } catch {
      // ignore unreadable error bodies
    }
    console.error(`Supabase could not ${action} A/B events (${response.status}). ${detail}`);
    return new AbTestError(502, "The A/B test results could not be saved or loaded. Check the Supabase setup.");
  }

  async function loadLocalRows() {
    if (localRows) {
      return localRows;
    }
    try {
      const parsed = JSON.parse(await fs.readFile(dataFile, "utf8"));
      localRows = Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      if (error.code !== "ENOENT") {
        throw error;
      }
      localRows = [];
    }
    return localRows;
  }

  async function saveLocalRows() {
    const serialized = JSON.stringify(localRows);
    writeQueue = writeQueue.then(async () => {
      await fs.mkdir(path.dirname(dataFile), { recursive: true });
      const temporaryPath = `${dataFile}.${crypto.randomUUID()}.tmp`;
      await fs.writeFile(temporaryPath, serialized, "utf8");
      await fs.rename(temporaryPath, dataFile);
    });
    await writeQueue;
  }

  async function recordEvent(body) {
    const row = validateEvent(body);
    if (usesSupabase) {
      const response = await fetchImpl(`${baseUrl}/rest/v1/ab_events`, {
        method: "POST",
        headers: supabaseHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" }),
        body: JSON.stringify(row),
      });
      if (!response.ok) {
        throw await supabaseFailure(response, "save");
      }
      return;
    }
    const rows = await loadLocalRows();
    rows.push({ ...row, created_at: now().toISOString() });
    await saveLocalRows();
  }

  async function listEvents() {
    if (!usesSupabase) {
      return [...(await loadLocalRows())].filter((row) => row.experiment === EXPERIMENT);
    }
    const rows = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const query = new URLSearchParams({
        select: "created_at,experiment,variant,event,visitor_id",
        experiment: `eq.${EXPERIMENT}`,
        order: "id.asc",
        limit: String(PAGE_SIZE),
        offset: String(offset),
      });
      const response = await fetchImpl(`${baseUrl}/rest/v1/ab_events?${query}`, {
        headers: supabaseHeaders(),
      });
      if (!response.ok) {
        throw await supabaseFailure(response, "load");
      }
      const page = await response.json();
      rows.push(...page);
      if (page.length < PAGE_SIZE) {
        return rows;
      }
    }
  }

  async function getResults() {
    const rows = await listEvents();
    return {
      ...summarise(rows),
      storage: usesSupabase ? "supabase" : "local-file",
      totalEvents: rows.length,
      generatedAt: now().toISOString(),
    };
  }

  async function getCsv() {
    return toCsv(await listEvents());
  }

  return { usesSupabase, recordEvent, getResults, getCsv };
}

module.exports = {
  AbTestError,
  EXPERIMENT,
  chiSquarePValue,
  createAbTestService,
  summarise,
  validateEvent,
};
