"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const {
  EXPERIMENT,
  chiSquarePValue,
  createAbTestService,
  summarise,
  validateEvent,
} = require("./ab-test-service");

function rows(variant, visitors, clickers) {
  const result = [];
  for (let index = 0; index < visitors; index += 1) {
    const visitor_id = `${variant}-visitor-${index}`;
    result.push({ variant, event: "view", visitor_id });
    result.push({ variant, event: "view", visitor_id }); // repeat visits count once
    if (index < clickers) {
      result.push({ variant, event: "click", visitor_id });
      result.push({ variant, event: "click", visitor_id });
    }
  }
  return result;
}

test("chi-square p-values match known critical values", () => {
  assert.ok(Math.abs(chiSquarePValue(3.841) - 0.05) < 0.0005);
  assert.ok(Math.abs(chiSquarePValue(6.635) - 0.01) < 0.0002);
  assert.equal(chiSquarePValue(0), 1);
});

test("summarise counts unique visitors and computes the 2x2 test", () => {
  const summary = summarise([...rows("A", 100, 10), ...rows("B", 100, 25)]);
  assert.equal(summary.variants.A.visitors, 100);
  assert.equal(summary.variants.A.clickers, 10);
  assert.equal(summary.variants.B.conversionRate, 0.25);
  // Expected chi-square for [[10, 90], [25, 75]] is 7.792.
  assert.ok(Math.abs(summary.test.chiSquare - 7.792) < 0.001);
  assert.ok(summary.test.pValue < 0.01);
  assert.equal(summary.test.smallSampleWarning, false);
});

test("summarise ignores clicks without a view and skips the test without data", () => {
  const summary = summarise([{ variant: "A", event: "click", visitor_id: "nobody-123" }]);
  assert.equal(summary.variants.A.clickers, 0);
  assert.equal(summary.test, null);
});

test("validateEvent rejects unknown variants, events and visitor ids", () => {
  assert.throws(() => validateEvent({ variant: "C", event: "view", visitorId: "abcdefgh" }), /variant/);
  assert.throws(() => validateEvent({ variant: "A", event: "buy", visitorId: "abcdefgh" }), /event/);
  assert.throws(() => validateEvent({ variant: "A", event: "view", visitorId: "<script>" }), /visitorId/);
  assert.equal(validateEvent({ variant: "B", event: "click", visitorId: "abcdefgh" }).experiment, EXPERIMENT);
});

test("local file mode saves events across restarts and exports CSV", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "shiftmatch-ab-test-"));
  const dataFile = path.join(directory, "events.json");
  try {
    const service = createAbTestService({ supabaseUrl: "", secretKey: "", dataFile });
    assert.equal(service.usesSupabase, false);
    await service.recordEvent({ variant: "A", event: "view", visitorId: "visitor-0001" });
    await service.recordEvent({ variant: "A", event: "click", visitorId: "visitor-0001" });

    const restarted = createAbTestService({ supabaseUrl: "", secretKey: "", dataFile });
    const results = await restarted.getResults();
    assert.equal(results.variants.A.clickers, 1);
    assert.equal(results.storage, "local-file");
    const csv = await restarted.getCsv();
    assert.equal(csv.trim().split("\n").length, 3);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("Supabase mode inserts with the secret key and pages through results", async () => {
  const requests = [];
  const stored = Array.from({ length: 1500 }, (_, index) => ({
    created_at: "2026-12-07T10:00:00Z",
    experiment: EXPERIMENT,
    variant: index % 2 ? "B" : "A",
    event: "view",
    visitor_id: `visitor-${index}`,
  }));
  const fetchImpl = async (url, options = {}) => {
    requests.push({ url, options });
    if (options.method === "POST") {
      return new Response(null, { status: 201 });
    }
    const offset = Number(new URL(url).searchParams.get("offset"));
    return Response.json(stored.slice(offset, offset + 1000));
  };
  const service = createAbTestService({
    supabaseUrl: "https://example.supabase.co/",
    secretKey: "sb_secret_test",
    fetchImpl,
  });

  await service.recordEvent({ variant: "B", event: "view", visitorId: "visitor-new1" });
  const insert = requests[0];
  assert.equal(insert.url, "https://example.supabase.co/rest/v1/ab_events");
  assert.equal(insert.options.headers.apikey, "sb_secret_test");
  assert.equal(insert.options.headers.Authorization, undefined);
  assert.equal(JSON.parse(insert.options.body).visitor_id, "visitor-new1");

  const results = await service.getResults();
  assert.equal(results.totalEvents, 1500);
  assert.equal(results.variants.A.visitors + results.variants.B.visitors, 1500);
  assert.equal(requests.length, 3);
});
