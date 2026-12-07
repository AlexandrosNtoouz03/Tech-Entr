"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createAppStateStore, createFileStore, createSupabaseStore } = require("./app-state-store");
const { createWorkforceLocalService } = require("./workforce-local-service");

test("without Supabase settings the store uses a local file that survives restarts", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "shiftmatch-state-"));
  const filePath = path.join(directory, "state.json");
  try {
    const store = createAppStateStore({ supabaseUrl: "", secretKey: "", filePath });
    assert.equal(store.kind, "local-file");
    await store.set("browser:jobs", "[1]");
    await store.set("workforce", { manager: {} });

    const restarted = createFileStore(filePath);
    assert.equal(await restarted.get("browser:jobs"), "[1]");
    assert.equal(await restarted.get("missing"), null);
    assert.deepEqual([...(await restarted.getAll("browser:")).keys()], ["browser:jobs"]);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("Supabase store upserts by key with the secret key and filters by prefix", async () => {
  const requests = [];
  const store = createSupabaseStore({
    baseUrl: "https://example.supabase.co",
    secretKey: "sb_secret_test",
    fetchImpl: async (url, options = {}) => {
      requests.push({ url, options });
      if (options.method === "POST") {
        return new Response(null, { status: 201 });
      }
      return Response.json([{ key: "browser:jobs", value: "[]" }]);
    },
  });

  await store.set("workforce", { entries: [] });
  const upsert = requests[0];
  assert.equal(upsert.url, "https://example.supabase.co/rest/v1/app_state?on_conflict=key");
  assert.match(upsert.options.headers.Prefer, /resolution=merge-duplicates/);
  assert.equal(upsert.options.headers.apikey, "sb_secret_test");
  assert.deepEqual(JSON.parse(upsert.options.body).value, { entries: [] });

  const all = await store.getAll("browser:");
  assert.equal(new URL(requests[1].url).searchParams.get("key"), "like.browser:*");
  assert.equal(all.get("browser:jobs"), "[]");
});

test("Supabase store reports a missing table as an error", async () => {
  const store = createSupabaseStore({
    baseUrl: "https://example.supabase.co",
    secretKey: "sb_secret_test",
    fetchImpl: async () => Response.json({ message: "relation app_state does not exist" }, { status: 404 }),
  });
  await assert.rejects(store.get("workforce"), /could not load app state \(404\)/);
});

test("demo accounts and timesheets can be kept in a custom storage", async () => {
  let saved = null;
  const storage = {
    kind: "memory",
    load: async () => (saved ? JSON.parse(JSON.stringify(saved)) : null),
    save: async (value) => {
      saved = value;
    },
  };
  const service = createWorkforceLocalService({ storage });
  await service.initialize();
  assert.ok(saved.manager);

  const restarted = createWorkforceLocalService({ storage });
  await restarted.initialize();
  const session = await restarted.signIn("manager", "123");
  assert.equal(session.identity.role, "manager");
  assert.equal(restarted.storageKind, "memory");
});
