"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { calculateWorkedMinutes, createWorkforceService, WorkforceError } = require("./workforce-service");

test("worked time excludes each recorded break period", () => {
  const minutes = calculateWorkedMinutes({
    clock_in: "2026-11-23T09:00:00.000Z",
    clock_out: "2026-11-23T17:00:00.000Z",
    breaks: [
      { start: "2026-11-23T12:00:00.000Z", end: "2026-11-23T12:20:00.000Z" },
      { start: "2026-11-23T15:00:00.000Z", end: "2026-11-23T15:10:00.000Z" },
    ],
  });
  assert.equal(minutes, 450);
});

test("worked time stays unavailable until a shift has ended", () => {
  assert.equal(
    calculateWorkedMinutes({
      clock_in: "2026-11-23T09:00:00.000Z",
      clock_out: null,
      breaks: [],
    }),
    null,
  );
});

test("worked time rounds only after all break seconds are combined", () => {
  const minutes = calculateWorkedMinutes({
    clock_in: "2026-11-23T09:00:00.000Z",
    clock_out: "2026-11-23T10:00:00.000Z",
    breaks: [
      { start: "2026-11-23T09:10:00.000Z", end: "2026-11-23T09:10:30.000Z" },
      { start: "2026-11-23T09:20:00.000Z", end: "2026-11-23T09:20:30.000Z" },
    ],
  });
  assert.equal(minutes, 59);
});

test("time clock records shift and break events using server time", async () => {
  let timestamp = new Date("2026-11-23T09:00:00.000Z");
  let activeEntry = null;
  const service = createWorkforceService({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "anon",
    serviceRoleKey: "service",
    now: () => timestamp,
    fetchImpl: async (url, options) => {
      if (options.method === "GET" && url.includes("/rest/v1/time_entries?")) {
        return new Response(JSON.stringify(activeEntry ? [activeEntry] : []), { status: 200 });
      }
      if (options.method === "POST") {
        activeEntry = {
          id: "00000000-0000-4000-8000-000000000001",
          ...JSON.parse(options.body),
        };
        return new Response(JSON.stringify([activeEntry]), { status: 201 });
      }
      if (options.method === "PATCH") {
        activeEntry = { ...activeEntry, ...JSON.parse(options.body) };
        return new Response(JSON.stringify([activeEntry]), { status: 200 });
      }
      throw new Error(`Unexpected request: ${options.method} ${url}`);
    },
  });
  const identity = {
    role: "employee",
    employeeId: "employee-thomas-watson",
    companyId: "business-mukaka",
  };

  await service.clockAction(identity, "clock-in");
  timestamp = new Date("2026-11-23T12:00:00.000Z");
  await service.clockAction(identity, "break-start");
  timestamp = new Date("2026-11-23T12:30:00.000Z");
  await service.clockAction(identity, "break-end");
  timestamp = new Date("2026-11-23T17:00:00.000Z");
  await service.clockAction(identity, "clock-out");

  assert.equal(activeEntry.status, "pending");
  assert.equal(activeEntry.clock_in, "2026-11-23T09:00:00.000Z");
  assert.equal(activeEntry.clock_out, "2026-11-23T17:00:00.000Z");
  assert.deepEqual(activeEntry.breaks, [
    { start: "2026-11-23T12:00:00.000Z", end: "2026-11-23T12:30:00.000Z" },
  ]);
  assert.equal(calculateWorkedMinutes(activeEntry), 450);
});

test("clocking out while a break is open is rejected", async () => {
  const service = createWorkforceService({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "anon",
    serviceRoleKey: "service",
    fetchImpl: async () => new Response(JSON.stringify([{
      id: "00000000-0000-4000-8000-000000000001",
      status: "on_break",
      current_break_started_at: "2026-11-23T12:00:00.000Z",
    }]), { status: 200 }),
  });
  await assert.rejects(
    service.clockAction(
      { role: "employee", employeeId: "employee-thomas-watson", companyId: "business-mukaka" },
      "clock-out",
    ),
    (error) => error instanceof WorkforceError && error.statusCode === 409,
  );
});

test("rejected hours require corrected break periods not to overlap", async () => {
  const service = createWorkforceService({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "anon",
    serviceRoleKey: "service",
    fetchImpl: async () => {
      throw new Error("Invalid corrections must be rejected before the database is called.");
    },
  });
  await assert.rejects(
    service.resubmitTimeEntry(
      { role: "employee", employeeId: "employee-thomas-watson", companyId: "business-mukaka" },
      "00000000-0000-4000-8000-000000000001",
      {
        clockIn: "2026-11-23T09:00:00.000Z",
        clockOut: "2026-11-23T17:00:00.000Z",
        breaks: [
          { start: "2026-11-23T12:00:00.000Z", end: "2026-11-23T12:30:00.000Z" },
          { start: "2026-11-23T12:20:00.000Z", end: "2026-11-23T12:45:00.000Z" },
        ],
      },
    ),
    (error) => error instanceof WorkforceError && error.statusCode === 400,
  );
});

test("a manager must leave a note when rejecting submitted hours", async () => {
  const service = createWorkforceService({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "anon",
    serviceRoleKey: "service",
    fetchImpl: async () => {
      throw new Error("A rejection without a note must be rejected before the database is called.");
    },
  });
  await assert.rejects(
    service.reviewTimeEntry(
      { role: "manager", companyId: "business-mukaka", id: "manager-user-id" },
      "00000000-0000-4000-8000-000000000001",
      "rejected",
      "   ",
    ),
    (error) => error instanceof WorkforceError && error.statusCode === 400,
  );
});

test("initial manager bootstrap does not replace an existing password", async () => {
  const requests = [];
  const service = createWorkforceService({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "anon",
    serviceRoleKey: "service",
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return new Response(
        JSON.stringify({ msg: "A user with this email address has already been registered" }),
        { status: 422 },
      );
    },
  });
  const created = await service.ensureInitialManager("manager@example.com", "temporary-secret");
  assert.equal(created, false);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].options.method, "POST");
  assert.equal(JSON.parse(requests[0].options.body).password, "temporary-secret");
});

test("employee registration reaches Supabase Auth only for a company-directory email", async () => {
  const requests = [];
  let directoryEmail = "";
  const service = createWorkforceService({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "publishable",
    serviceRoleKey: "secret",
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      if (url.includes("/rest/v1/employee_directory?")) {
        return new Response(
          JSON.stringify(directoryEmail ? [{ employee_id: "employee-thomas-watson" }] : []),
          { status: 200 },
        );
      }
      if (url.endsWith("/auth/v1/signup")) {
        return new Response(JSON.stringify({ user: { id: "new-user" } }), { status: 200 });
      }
      throw new Error(`Unexpected request: ${options.method} ${url}`);
    },
  });

  await service.registerEmployee("outside@example.com", "a-strong-password");
  assert.equal(requests.some(({ url }) => url.endsWith("/auth/v1/signup")), false);

  directoryEmail = "employee@example.com";
  await service.registerEmployee("Employee@Example.com", "a-strong-password");
  const signup = requests.find(({ url }) => url.endsWith("/auth/v1/signup"));
  assert.ok(signup);
  assert.equal(JSON.parse(signup.options.body).email, "employee@example.com");
  assert.equal(signup.options.headers.apikey, "publishable");
  assert.equal(signup.options.headers.Authorization, undefined);
});

test("a manager can update an employee email in the approved directory", async () => {
  const requests = [];
  const service = createWorkforceService({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "publishable",
    serviceRoleKey: "secret",
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      if (url.includes("/rest/v1/employee_accounts?")) {
        return new Response("[]", { status: 200 });
      }
      if (url.includes("/rest/v1/employee_directory?")) {
        return new Response(
          JSON.stringify([{
            employee_id: "employee-thomas-watson",
            employee_name: "Thomas Watson",
            email: options.method === "PATCH" ? "worker@example.com" : "old@example.com",
          }]),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected request: ${options.method} ${url}`);
    },
  });

  const result = await service.setEmployeeDirectoryEmail(
    "employee-thomas-watson",
    "Worker@Example.com",
  );
  assert.equal(result.email, "worker@example.com");
  assert.equal(
    JSON.parse(requests.find(({ options }) => options.method === "PATCH").options.body).email,
    "worker@example.com",
  );
});

test("a manager can add a named employee directly to the Supabase directory", async () => {
  const requests = [];
  const service = createWorkforceService({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "publishable",
    serviceRoleKey: "secret",
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      if (url.includes("/rest/v1/employee_directory?") || url.includes("/rest/v1/employee_accounts?")) {
        return new Response("[]", { status: 200 });
      }
      if (url.endsWith("/rest/v1/employee_directory") && options.method === "POST") {
        return new Response("[]", { status: 201 });
      }
      throw new Error(`Unexpected request: ${options.method} ${url}`);
    },
  });

  const result = await service.addEmployeeToDirectory("Jordan Lee", "Jordan@Example.com");
  assert.equal(result.name, "Jordan Lee");
  assert.equal(result.email, "jordan@example.com");
  const insert = requests.find(({ options }) => options.method === "POST");
  assert.equal(JSON.parse(insert.options.body).employee_name, "Jordan Lee");
});

test("self-registration refuses to keep an account when Supabase email confirmation is off", async () => {
  const requests = [];
  const service = createWorkforceService({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "publishable",
    serviceRoleKey: "secret",
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      if (url.includes("/rest/v1/employee_directory?")) {
        return new Response(JSON.stringify([{ employee_id: "employee-thomas-watson" }]), {
          status: 200,
        });
      }
      if (url.endsWith("/auth/v1/signup")) {
        return new Response(
          JSON.stringify({ access_token: "unverified-session", user: { id: "new-user" } }),
          { status: 200 },
        );
      }
      if (url.endsWith("/auth/v1/admin/users/new-user") && options.method === "DELETE") {
        return new Response("{}", { status: 200 });
      }
      throw new Error(`Unexpected request: ${options.method} ${url}`);
    },
  });

  await assert.rejects(
    service.registerEmployee("worker@example.com", "a-strong-password"),
    (error) => error instanceof WorkforceError && error.statusCode === 503,
  );
  assert.equal(
    requests.some(({ url, options }) => url.endsWith("/auth/v1/admin/users/new-user") && options.method === "DELETE"),
    true,
  );
});

test("a confirmed directory employee is linked to their own auth account on sign-in", async () => {
  const service = createWorkforceService({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "publishable",
    serviceRoleKey: "secret",
    fetchImpl: async (url, options) => {
      if (url.endsWith("/auth/v1/user")) {
        return new Response(
          JSON.stringify({
            id: "auth-user-id",
            email: "worker@example.com",
            email_confirmed_at: "2026-11-23T09:00:00.000Z",
          }),
          { status: 200 },
        );
      }
      if (url.includes("/rest/v1/employee_accounts?")) {
        return new Response("[]", { status: 200 });
      }
      if (url.includes("/rest/v1/employee_directory?")) {
        return new Response(
          JSON.stringify([{
            employee_id: "employee-thomas-watson",
            company_id: "business-mukaka",
            company_name: "Mukaka",
            employee_name: "Thomas Watson",
            email: "worker@example.com",
          }]),
          { status: 200 },
        );
      }
      if (url.endsWith("/rest/v1/employee_accounts") && options.method === "POST") {
        return new Response(
          JSON.stringify([{
            employee_id: "employee-thomas-watson",
            company_id: "business-mukaka",
            company_name: "Mukaka",
            employee_name: "Thomas Watson",
            must_change_password: false,
          }]),
          { status: 201 },
        );
      }
      throw new Error(`Unexpected request: ${options.method} ${url}`);
    },
  });

  const identity = await service.authenticate("access-token");
  assert.equal(identity.role, "employee");
  assert.equal(identity.email, "worker@example.com");
  assert.equal(identity.employeeId, "employee-thomas-watson");
});

test("Supabase publishable and secret keys are sent as API keys, not JWT bearer tokens", async () => {
  const requests = [];
  const service = createWorkforceService({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "sb_publishable_example",
    serviceRoleKey: "sb_secret_example",
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return new Response(JSON.stringify([]), { status: 200 });
    },
  });
  await service.listEmployees();
  await service.ensureInitialManager("manager@example.com", "temporary-secret");

  assert.equal(requests[0].options.headers.apikey, "sb_secret_example");
  assert.equal(requests[0].options.headers.Authorization, undefined);
  assert.equal(requests[1].options.headers.apikey, "sb_secret_example");
  assert.equal(requests[1].options.headers.Authorization, undefined);
});
