"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const {
  COMPANY_ID,
  COMPANY_NAME,
  DEMO_AVAILABILITY,
  createDemoSchedule,
  generateSchedule,
} = require("./scheduler");
const { ShiftSwapService } = require("./shift-swap-service");
const { WorkforceError, createWorkforceService } = require("./workforce-service");
const { createWorkforceLocalService } = require("./workforce-local-service");
const { CvFeedbackError, createCvAiService } = require("./cv-ai-service");
const { AbTestError, createAbTestService } = require("./ab-test-service");
const { createAppStateStore } = require("./app-state-store");
const { SharedStateError, createSharedStateService } = require("./shared-state-service");
const { ApplicationError, createApplicationsService } = require("./applications-service");

const rootDirectory = __dirname;
const maximumRequestBytes = 64 * 1024;
const maximumCvFeedbackRequestBytes = 256 * 1024;
const cvFeedbackWindowMs = 10 * 60 * 1000;
const cvFeedbackRequestsPerWindow = 10;
const cvFeedbackRequestLog = new Map();
const abEventWindowMs = 10 * 60 * 1000;
const abEventsPerWindow = 60;
const abEventRequestLog = new Map();
const blockedStaticFiles = new Set([
  "package.json",
  "package-lock.json",
  "README.md",
  "render.yaml",
  "scheduler.js",
  "server.js",
  "scheduler.test.js",
  "shift-swap-service.js",
  "shift-swap-service.test.js",
  "workforce-service.js",
  "workforce-service.test.js",
  "workforce-local-service.js",
  "workforce-local-service.test.js",
  "cv-ai-service.js",
  "cv-ai-service.test.js",
  "ab-test-service.js",
  "ab-test-service.test.js",
  "supabase-shiftmatch.sql",
  "app-state-store.js",
  "app-state-store.test.js",
  "shared-state-service.js",
  "shared-state-service.test.js",
  "applications-service.js",
  "applications-service.test.js",
  "employee-catalog.js",
  "supabase-schema.sql",
  ".fieldwork-local-data.json",
]);
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

const today = new Date().toISOString().slice(0, 10);
let publishedSchedule = createDemoSchedule(today);
let latestDraft = null;
const shiftSwapService = new ShiftSwapService(publishedSchedule);
// Accounts use the simple demo logins (workforce-local-service.js). Their data is saved in
// Supabase's app_state table when SUPABASE_URL and SUPABASE_SECRET_KEY are set, otherwise in
// .fieldwork-local-data.json. The full Supabase Auth integration (workforce-service.js) is kept;
// set this to true to switch to real Supabase accounts with email confirmation instead.
const USE_SUPABASE_AUTH = false;
const appStateStore = createAppStateStore();
function createDemoWorkforceService(store) {
  return createWorkforceLocalService(
    store?.kind === "supabase"
      ? {
          storage: {
            kind: "supabase",
            load: () => store.get("workforce"),
            save: (value) => store.set("workforce", value),
          },
        }
      : {},
  );
}
let workforceService = USE_SUPABASE_AUTH
  ? createWorkforceService()
  : createDemoWorkforceService(appStateStore);
const sharedStateService = createSharedStateService({ store: appStateStore });
const applicationsService = createApplicationsService({ store: appStateStore });
const applicationRequestLog = new Map();
const applicationLookupLog = new Map();
const maximumSharedStateRequestBytes = 1024 * 1024;
const cvAiService = createCvAiService();
const abTestService = createAbTestService();
const accessCookieName = "fieldwork_access";
const refreshCookieName = "fieldwork_refresh";

function parseCookies(request) {
  const cookies = new Map();
  for (const part of (request.headers.cookie ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator > 0) {
      const value = part.slice(separator + 1).trim();
      try {
        cookies.set(part.slice(0, separator).trim(), decodeURIComponent(value));
      } catch {
        cookies.set(part.slice(0, separator).trim(), "");
      }
    }
  }
  return cookies;
}

function authCookie(name, value, maxAge) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function setAuthCookies(response, tokens) {
  response.setHeader("Set-Cookie", [
    authCookie(accessCookieName, tokens.access_token, Math.min(tokens.expires_in ?? 3600, 3600)),
    authCookie(refreshCookieName, tokens.refresh_token, 60 * 60 * 24 * 30),
  ]);
}

function clearAuthCookies(response) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader("Set-Cookie", [
    `${accessCookieName}=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
    `${refreshCookieName}=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
  ]);
}

function requireSameOrigin(request) {
  const origin = request.headers.origin;
  let originHost;
  try {
    originHost = typeof origin === "string" ? new URL(origin).host : "";
  } catch {
    originHost = "";
  }
  if (!originHost || originHost !== request.headers.host) {
    throw new WorkforceError(403, "This request must come from the ShiftMatch website.");
  }
}

async function getWorkforceSession(request, response) {
  const cookies = parseCookies(request);
  const accessToken = cookies.get(accessCookieName);
  if (accessToken) {
    try {
      const identity = await workforceService.authenticate(accessToken);
      identity.accessToken = accessToken;
      return identity;
    } catch (error) {
      if (!(error instanceof WorkforceError) || error.statusCode !== 401) {
        throw error;
      }
    }
  }
  const refreshToken = cookies.get(refreshCookieName);
  if (!refreshToken) {
    return null;
  }
  try {
    const session = await workforceService.refreshSession(refreshToken);
    setAuthCookies(response, session.tokens);
    session.identity.accessToken = session.tokens.access_token;
    return session.identity;
  } catch (error) {
    clearAuthCookies(response);
    if (error instanceof WorkforceError && error.statusCode >= 500) {
      throw error;
    }
    return null;
  }
}

async function requireWorkforceRole(request, response, allowedRoles) {
  const identity = await getWorkforceSession(request, response);
  if (!identity) {
    throw new WorkforceError(401, "Please sign in to continue.");
  }
  if (!allowedRoles.includes(identity.role)) {
    throw new WorkforceError(403, "This account does not have access to that page.");
  }
  return identity;
}

function safeIdentity(identity) {
  const { accessToken, ...publicIdentity } = identity;
  return publicIdentity;
}

async function handleWorkforceApiRequest(request, response, requestUrl) {
  const { pathname } = requestUrl;

  if (request.method === "GET" && pathname === "/api/auth/session") {
    if (!workforceService.isConfigured) {
      sendJson(response, 200, { configured: false, authenticated: false });
      return true;
    }
    const identity = await getWorkforceSession(request, response);
    sendJson(response, 200, {
      configured: true,
      mode: workforceService.mode || "supabase",
      authenticated: Boolean(identity),
      ...(identity ? { identity: safeIdentity(identity) } : {}),
    });
    return true;
  }

  if (request.method === "POST" && pathname === "/api/auth/login") {
    requireSameOrigin(request);
    const body = await readJsonBody(request);
    const session = await workforceService.signIn(body.email, body.password);
    setAuthCookies(response, session.tokens);
    sendJson(response, 200, { identity: safeIdentity(session.identity) });
    return true;
  }

  if (request.method === "POST" && pathname === "/api/auth/register") {
    requireSameOrigin(request);
    const body = await readJsonBody(request);
    const registration = await workforceService.registerEmployee(body.email, body.password);
    sendJson(response, 202, {
      message: workforceService.isLocal && registration.registered
        ? "Demo account created. You can now sign in with that email and password."
        : workforceService.isLocal
          ? "If that email is on the local employee directory, an account can be created for it."
        : "If your work email is on the employee directory, check your inbox for a confirmation link. After confirming, return here to sign in.",
    });
    return true;
  }

  if (request.method === "POST" && pathname === "/api/auth/logout") {
    requireSameOrigin(request);
    const cookies = parseCookies(request);
    clearAuthCookies(response);
    if (workforceService.isLocal) {
      workforceService.revokeSession(
        cookies.get(accessCookieName),
        cookies.get(refreshCookieName),
      );
    } else if (workforceService.isConfigured && cookies.has(accessCookieName)) {
      try {
        await fetch(`${process.env.SUPABASE_URL.replace(/\/+$/, "")}/auth/v1/logout`, {
          method: "POST",
          headers: {
            apikey:
              process.env.SUPABASE_PUBLISHABLE_KEY ||
              process.env.SUPABASE_ANON_KEY,
            Authorization: `Bearer ${cookies.get(accessCookieName)}`,
          },
        });
      } catch (error) {
        console.error("Could not revoke the Supabase session during sign-out.", error);
      }
    }
    sendJson(response, 200, { signedOut: true });
    return true;
  }

  if (request.method === "POST" && pathname === "/api/auth/password") {
    requireSameOrigin(request);
    const identity = await requireWorkforceRole(request, response, ["employee", "manager"]);
    const body = await readJsonBody(request);
    const updatedIdentity = await workforceService.setPassword(identity, body.password);
    sendJson(response, 200, { identity: safeIdentity(updatedIdentity) });
    return true;
  }

  if (request.method === "GET" && pathname === "/api/manager/employees") {
    const identity = await requireWorkforceRole(request, response, ["manager"]);
    sendJson(response, 200, {
      companyId: identity.companyId,
      employees: await workforceService.listEmployees(),
    });
    return true;
  }

  if (request.method === "POST" && pathname === "/api/manager/employees/directory") {
    requireSameOrigin(request);
    await requireWorkforceRole(request, response, ["manager"]);
    const body = await readJsonBody(request);
    sendJson(response, 201, await workforceService.addEmployeeToDirectory(body.name, body.email));
    return true;
  }

  const directoryEmailMatch = pathname.match(
    /^\/api\/manager\/employees\/([a-z0-9-]+)\/directory$/,
  );
  if (request.method === "PUT" && directoryEmailMatch) {
    requireSameOrigin(request);
    await requireWorkforceRole(request, response, ["manager"]);
    const body = await readJsonBody(request);
    sendJson(
      response,
      200,
      await workforceService.setEmployeeDirectoryEmail(directoryEmailMatch[1], body.email),
    );
    return true;
  }

  if (request.method === "GET" && pathname === "/api/timeclock/entries") {
    const identity = await requireWorkforceRole(request, response, ["employee"]);
    sendJson(response, 200, {
      entries: await workforceService.listTimeEntries(identity),
    });
    return true;
  }

  if (request.method === "GET" && pathname === "/api/manager/timesheets") {
    const identity = await requireWorkforceRole(request, response, ["manager"]);
    sendJson(response, 200, {
      entries: await workforceService.listTimeEntries(identity, true),
    });
    return true;
  }

  const clockActionMatch = pathname.match(
    /^\/api\/timeclock\/(clock-in|break-start|break-end|clock-out)$/,
  );
  if (request.method === "POST" && clockActionMatch) {
    requireSameOrigin(request);
    const identity = await requireWorkforceRole(request, response, ["employee"]);
    if (identity.mustChangePassword) {
      throw new WorkforceError(403, "Change your temporary password before using the time clock.");
    }
    const entry = await workforceService.clockAction(identity, clockActionMatch[1]);
    sendJson(response, 200, { entry });
    return true;
  }

  const timeEntryDecisionMatch = pathname.match(
    /^\/api\/manager\/timesheets\/([0-9a-f-]+)\/decision$/,
  );
  if (request.method === "POST" && timeEntryDecisionMatch) {
    requireSameOrigin(request);
    const identity = await requireWorkforceRole(request, response, ["manager"]);
    const body = await readJsonBody(request);
    const entry = await workforceService.reviewTimeEntry(
      identity,
      timeEntryDecisionMatch[1],
      body.decision,
      body.note,
    );
    sendJson(response, 200, { entry });
    return true;
  }

  const resubmitMatch = pathname.match(
    /^\/api\/timeclock\/entries\/([0-9a-f-]+)\/resubmit$/,
  );
  if (request.method === "POST" && resubmitMatch) {
    requireSameOrigin(request);
    const identity = await requireWorkforceRole(request, response, ["employee"]);
    const entry = await workforceService.resubmitTimeEntry(identity, resubmitMatch[1]);
    sendJson(response, 200, { entry });
    return true;
  }
  return false;
}

function sendJson(response, statusCode, value) {
  response.writeHead(statusCode, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

function sendError(response, statusCode, message) {
  sendJson(response, statusCode, { error: message });
}

function readJsonBody(request, maximumBytes = maximumRequestBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let byteCount = 0;
    let tooLarge = false;

    request.on("data", (chunk) => {
      byteCount += chunk.length;
      if (byteCount > maximumBytes) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    request.on("error", reject);
    request.on("end", () => {
      if (tooLarge) {
        const error = new Error(`Request body exceeds the ${Math.round(maximumBytes / 1024)} KB limit.`);
        error.statusCode = 413;
        reject(error);
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        const error = new Error("Request body must contain valid JSON.");
        error.statusCode = 400;
        reject(error);
      }
    });
  });
}

function createRequestData(body) {
  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    typeof body.startDate !== "string" ||
    typeof body.endDate !== "string"
  ) {
    throw new TypeError("Provide startDate and endDate in YYYY-MM-DD format.");
  }

  const roleAssignments = body.roleAssignments ?? {};
  const employeeNames = body.employeeNames ?? {};
  const submittedAvailability = body.availability ?? [];
  const staffingSlots = body.staffingSlots ?? [];
  const teamworkPreferences = body.teamworkPreferences ?? [];
  if (!Array.isArray(submittedAvailability)) {
    throw new TypeError("availability must be an array.");
  }

  return {
    startDate: body.startDate,
    endDate: body.endDate,
    roleAssignments,
    employeeNames,
    availability: [...DEMO_AVAILABILITY, ...submittedAvailability],
    staffingSlots,
    teamworkPreferences,
  };
}

function handleJsonBody(request, response, operation, errorContext) {
  readJsonBody(request)
    .then((body) => {
      const result = operation(body);
      sendJson(response, result.statusCode ?? 200, result.value);
    })
    .catch((error) => {
      if (error.statusCode) {
        sendError(response, error.statusCode, error.message);
      } else if (error instanceof TypeError || error instanceof RangeError) {
        sendError(response, 400, error.message);
      } else {
        console.error(`${errorContext} failed.`, error);
        sendError(response, 500, `${errorContext} failed. Please try again.`);
      }
    });
}

function handleApiRequest(request, response, requestUrl) {
  if (request.method === "GET" && requestUrl.pathname === "/api/health") {
    sendJson(response, 200, { status: "ok", company: COMPANY_NAME });
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/schedules") {
    sendJson(response, 200, { companyId: COMPANY_ID, shifts: publishedSchedule });
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/schedule-drafts/latest") {
    sendJson(response, 200, { draft: latestDraft });
    return;
  }

  if (
    request.method === "GET" &&
    requestUrl.pathname === "/api/shift-swaps/permissions"
  ) {
    sendJson(response, 200, {
      employees: shiftSwapService.getEmployees(),
      permissions: shiftSwapService.getPermissions(),
    });
    return;
  }

  if (
    request.method === "PUT" &&
    requestUrl.pathname === "/api/shift-swaps/permissions"
  ) {
    handleJsonBody(
      request,
      response,
      (body) => ({
        value: { permissions: shiftSwapService.setPermissions(body.permissions) },
      }),
      "Saving shift-change permissions",
    );
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/shift-swaps") {
    try {
      const employeeId = requestUrl.searchParams.get("employeeId") ?? undefined;
      sendJson(response, 200, { requests: shiftSwapService.list(employeeId) });
    } catch (error) {
      sendError(response, error.statusCode ?? 500, error.message);
    }
    return;
  }

  if (request.method === "POST" && requestUrl.pathname === "/api/shift-swaps") {
    handleJsonBody(
      request,
      response,
      (body) => ({
        statusCode: 201,
        value: shiftSwapService.create(body),
      }),
      "Creating shift-change request",
    );
    return;
  }

  const counterpartyResponseMatch = requestUrl.pathname.match(
    /^\/api\/shift-swaps\/([0-9a-f-]+)\/counterparty-response$/,
  );
  if (request.method === "POST" && counterpartyResponseMatch) {
    handleJsonBody(
      request,
      response,
      (body) => {
        const requestResult = shiftSwapService.respond({
          swapId: counterpartyResponseMatch[1],
          employeeId: body.employeeId,
          decision: body.decision,
        });
        if (requestResult.status === "approved") {
          publishedSchedule = shiftSwapService.schedule;
        }
        return { value: requestResult };
      },
      "Recording employee shift-change response",
    );
    return;
  }

  const managerDecisionMatch = requestUrl.pathname.match(
    /^\/api\/shift-swaps\/([0-9a-f-]+)\/manager-decision$/,
  );
  if (request.method === "POST" && managerDecisionMatch) {
    handleJsonBody(
      request,
      response,
      (body) => {
        const requestResult = shiftSwapService.decide({
          swapId: managerDecisionMatch[1],
          decision: body.decision,
          roleCheckOverride: body.roleCheckOverride,
        });
        if (requestResult.status === "approved") {
          publishedSchedule = shiftSwapService.schedule;
        }
        return { value: requestResult };
      },
      "Recording manager shift-change decision",
    );
    return;
  }

  if (
    request.method === "POST" &&
    requestUrl.pathname === "/api/schedule-drafts/generate"
  ) {
    handleJsonBody(
      request,
      response,
      (body) => {
        const requestData = createRequestData(body);
        const generated = generateSchedule(requestData);
        latestDraft = {
          id: crypto.randomUUID(),
          companyId: COMPANY_ID,
          companyName: COMPANY_NAME,
          startDate: generated.summary.startDate,
          endDate: generated.summary.endDate,
          createdAt: new Date().toISOString(),
          ...generated,
        };
        return { statusCode: 201, value: latestDraft };
      },
      "Schedule draft generation",
    );
    return;
  }

  const publishMatch = requestUrl.pathname.match(
    /^\/api\/schedule-drafts\/([0-9a-f-]+)\/publish$/,
  );
  if (request.method === "POST" && publishMatch) {
    if (!latestDraft || latestDraft.id !== publishMatch[1]) {
      sendError(response, 404, "That schedule draft was not found.");
      return;
    }
    if (latestDraft.unfilled.length > 0) {
      sendError(response, 409, "Resolve all unfilled shifts before publishing this draft.");
      return;
    }

    publishedSchedule = [
      ...publishedSchedule.filter(
        (shift) => shift.date < latestDraft.startDate || shift.date > latestDraft.endDate,
      ),
      ...latestDraft.shifts,
    ].sort(
      (first, second) =>
        first.date.localeCompare(second.date) ||
        first.startTime.localeCompare(second.startTime) ||
        first.employeeId.localeCompare(second.employeeId),
    );
    shiftSwapService.setSchedule(publishedSchedule);
    latestDraft = null;
    sendJson(response, 200, { companyId: COMPANY_ID, shifts: publishedSchedule });
    return;
  }

  sendError(response, 404, "API route not found.");
}

function serveStaticFile(request, response, pathname) {
  const requestedPath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.resolve(rootDirectory, `.${requestedPath}`);
  const relativePath = path.relative(rootDirectory, filePath);
  if (
    relativePath.startsWith("..") ||
    path.isAbsolute(relativePath) ||
    relativePath.split(path.sep)[0] === "node_modules" ||
    blockedStaticFiles.has(path.basename(filePath)) ||
    path.basename(filePath).startsWith(".")
  ) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  const extension = path.extname(filePath).toLowerCase();
  const contentType = mimeTypes[extension];
  if (!contentType) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    if (extension === ".html") {
      fs.readFile(filePath, "utf8", (readError, html) => {
        if (readError) {
          console.error("Static file read failed.", readError);
          response.writeHead(500);
          response.end("Server error");
          return;
        }
        // Put the shared data at the start of <head> so it is in localStorage before page scripts run.
        const page = html.replace(/<head(\s[^>]*)?>/i, (tag) => `${tag}${sharedStateService.headScripts()}`);
        const body = Buffer.from(page, "utf8");
        response.writeHead(200, {
          "Cache-Control": "no-store",
          "Content-Length": body.length,
          "Content-Type": contentType,
          "X-Content-Type-Options": "nosniff",
        });
        response.end(request.method === "HEAD" ? undefined : body);
      });
      return;
    }

    response.writeHead(200, {
      "Cache-Control": "no-cache",
      "Content-Length": stats.size,
      "Content-Type": contentType,
      "X-Content-Type-Options": "nosniff",
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }

    const fileStream = fs.createReadStream(filePath);
    fileStream.on("error", (error) => {
      console.error("Static file read failed.", error);
      response.destroy(error);
    });
    fileStream.pipe(response);
  });
}

function allowRequest(request, log, windowMs, maximumRequests) {
  const clientKey = request.socket.remoteAddress || "unknown";
  const now = Date.now();
  const recent = (log.get(clientKey) || []).filter((timestamp) => now - timestamp < windowMs);
  if (recent.length >= maximumRequests) {
    log.set(clientKey, recent);
    return false;
  }
  recent.push(now);
  log.set(clientKey, recent);
  return true;
}

function allowCvFeedbackRequest(request) {
  return allowRequest(request, cvFeedbackRequestLog, cvFeedbackWindowMs, cvFeedbackRequestsPerWindow);
}

async function handleApplicationsRequest(request, response, pathname) {
  if (request.method === "POST" && pathname === "/api/applications") {
    requireSameOrigin(request);
    if (!allowRequest(request, applicationRequestLog, 10 * 60 * 1000, 10)) {
      sendError(response, 429, "Too many applications from this device. Wait a few minutes and try again.");
      return;
    }
    sendJson(response, 201, await applicationsService.submit(await readJsonBody(request)));
    return;
  }
  if (request.method === "POST" && pathname === "/api/applications/lookup") {
    requireSameOrigin(request);
    if (!allowRequest(request, applicationLookupLog, 10 * 60 * 1000, 120)) {
      sendError(response, 429, "Too many checks from this device. Wait a few minutes and try again.");
      return;
    }
    sendJson(response, 200, await applicationsService.lookup(await readJsonBody(request)));
    return;
  }
  if (request.method === "GET" && pathname === "/api/manager/applications") {
    await requireWorkforceRole(request, response, ["manager"]);
    sendJson(response, 200, { applications: await applicationsService.list() });
    return;
  }
  const statusMatch = pathname.match(/^\/api\/manager\/applications\/([A-Za-z0-9-]{1,64})\/status$/);
  if (request.method === "POST" && statusMatch) {
    requireSameOrigin(request);
    await requireWorkforceRole(request, response, ["manager"]);
    sendJson(response, 200, await applicationsService.updateStatus(statusMatch[1], await readJsonBody(request)));
    return;
  }
  sendError(response, 404, "Not found.");
}

async function handleSharedStateRequest(request, response) {
  requireSameOrigin(request);
  await sharedStateService.update(await readJsonBody(request, maximumSharedStateRequestBytes));
  response.writeHead(204, { "Cache-Control": "no-store" });
  response.end();
}

async function handleAbTestRequest(request, response, pathname) {
  if (request.method === "POST" && pathname === "/api/ab/event") {
    requireSameOrigin(request);
    if (!allowRequest(request, abEventRequestLog, abEventWindowMs, abEventsPerWindow)) {
      sendError(response, 429, "Too many events from this device.");
      return;
    }
    await abTestService.recordEvent(await readJsonBody(request));
    response.writeHead(204, { "Cache-Control": "no-store" });
    response.end();
    return;
  }
  if (request.method === "GET" && pathname === "/api/ab/results") {
    sendJson(response, 200, await abTestService.getResults());
    return;
  }
  if (request.method === "GET" && pathname === "/api/ab/results.csv") {
    const csv = await abTestService.getCsv();
    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="shiftmatch-ab-events.csv"',
      "X-Content-Type-Options": "nosniff",
    });
    response.end(csv);
    return;
  }
  sendError(response, 404, "Not found.");
}

async function handleCvFeedbackRequest(request, response) {
  requireSameOrigin(request);
  if (!allowCvFeedbackRequest(request)) {
    sendError(response, 429, "Too many AI checks from this device. Wait a few minutes and try again.");
    return;
  }
  const body = await readJsonBody(request, maximumCvFeedbackRequestBytes);
  const feedback = await cvAiService.reviewCv(body);
  sendJson(response, 200, feedback);
}

const server = http.createServer((request, response) => {
  let requestUrl;
  try {
    requestUrl = new URL(request.url, "http://localhost");
  } catch {
    response.writeHead(400);
    response.end("Bad request");
    return;
  }

  if (request.method === "POST" && requestUrl.pathname === "/api/cv-feedback") {
    handleCvFeedbackRequest(request, response).catch((error) => {
      if (error instanceof CvFeedbackError || error instanceof WorkforceError || error.statusCode) {
        sendError(response, error.statusCode ?? 400, error.message);
        return;
      }
      console.error("CV feedback request failed.", error);
      sendError(response, 500, "The AI checker failed. Please try again.");
    });
    return;
  }

  if (
    requestUrl.pathname === "/api/applications" ||
    requestUrl.pathname === "/api/applications/lookup" ||
    requestUrl.pathname === "/api/manager/applications" ||
    requestUrl.pathname.startsWith("/api/manager/applications/")
  ) {
    handleApplicationsRequest(request, response, requestUrl.pathname).catch((error) => {
      if (error instanceof ApplicationError || error instanceof WorkforceError || error.statusCode) {
        if (error.statusCode >= 500) {
          console.error("Application request failed.", error.message);
        }
        sendError(response, error.statusCode ?? 400, error.message);
        return;
      }
      console.error("Application request failed.", error);
      sendError(response, 500, "The application could not be processed.");
    });
    return;
  }

  if (request.method === "POST" && requestUrl.pathname === "/api/shared-state") {
    handleSharedStateRequest(request, response).catch((error) => {
      if (error instanceof SharedStateError || error instanceof WorkforceError || error.statusCode) {
        if (error.statusCode >= 500) {
          console.error("Shared data could not be saved.", error.message);
        }
        sendError(response, error.statusCode ?? 400, error.message);
        return;
      }
      console.error("Shared data request failed.", error);
      sendError(response, 500, "The shared data could not be saved.");
    });
    return;
  }

  if (requestUrl.pathname.startsWith("/api/ab/")) {
    handleAbTestRequest(request, response, requestUrl.pathname).catch((error) => {
      if (error instanceof AbTestError || error instanceof WorkforceError || error.statusCode) {
        sendError(response, error.statusCode ?? 400, error.message);
        return;
      }
      console.error("A/B test request failed.", error);
      sendError(response, 500, "The A/B test request failed.");
    });
    return;
  }

  if (requestUrl.pathname.startsWith("/api/")) {
    handleWorkforceApiRequest(request, response, requestUrl)
      .then((handled) => {
        if (!handled) {
          handleApiRequest(request, response, requestUrl);
        }
      })
      .catch((error) => {
        if (error instanceof WorkforceError || error.statusCode) {
          sendError(response, error.statusCode ?? 400, error.message);
          return;
        }
        console.error("Authenticated workforce request failed.", error);
        sendError(response, 500, "The workforce request failed. Please try again.");
      });
    return;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end("Method not allowed");
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(requestUrl.pathname);
  } catch {
    response.writeHead(400);
    response.end("Bad request");
    return;
  }
  serveStaticFile(request, response, pathname);
});

async function startServer() {
  console.log(
    abTestService.usesSupabase
      ? "A/B test events are saved in Supabase."
      : "A/B test events are saved in a local file (.shiftmatch-ab-events.json). Set SUPABASE_URL and SUPABASE_SECRET_KEY to save them in Supabase.",
  );
  console.log(
    appStateStore.kind === "supabase"
      ? "Demo accounts, timesheets and shared page data are saved in Supabase."
      : "Demo accounts, timesheets and shared page data are saved in local files. Set SUPABASE_URL and SUPABASE_SECRET_KEY to save them in Supabase.",
  );
  try {
    await sharedStateService.initialize();
  } catch (error) {
    console.error(
      `Shared page data could not be loaded, so pages start without it. Did you run supabase-shiftmatch.sql? ${error.message}`,
    );
  }
  try {
    if (await applicationsService.ensureSampleApplications()) {
      console.log("Added a sample applicant (Jamie de Vries) so managers can see a work-style fit.");
    }
  } catch (error) {
    console.error(`The sample applicant could not be added. ${error.message}`);
  }
  if (workforceService.isLocal) {
    try {
      await workforceService.initialize();
    } catch (error) {
      if (workforceService.storageKind !== "supabase") {
        throw error;
      }
      console.error(
        `Demo accounts could not be loaded from Supabase, so this run uses a local file that resets on restart. Did you run supabase-shiftmatch.sql? ${error.message}`,
      );
      workforceService = createDemoWorkforceService(null);
      await workforceService.initialize();
    }
    console.warn(
      "Demo workforce mode is enabled (logins manager/123 and employee/123). Do not use real employee or payroll data.",
    );
  }

  const initialManagerEmail = process.env.INITIAL_MANAGER_EMAIL;
  const initialManagerPassword = process.env.INITIAL_MANAGER_PASSWORD;
  if (!workforceService.isLocal && initialManagerPassword) {
    if (!initialManagerEmail) {
      throw new Error("Set INITIAL_MANAGER_EMAIL when bootstrapping with INITIAL_MANAGER_PASSWORD.");
    }
    const created = await workforceService.ensureInitialManager(
      initialManagerEmail,
      initialManagerPassword,
    );
    console.log(
      created
        ? "Created the initial manager account from deployment configuration."
        : "The initial manager account already exists; its password was not changed.",
    );
  }

  server.listen(Number(process.env.PORT) || 8000, "0.0.0.0", () => {
    const address = server.address();
    console.log(`ShiftMatch is listening on http://localhost:${address.port}`);
  });
}

startServer().catch((error) => {
  console.error("ShiftMatch could not start.", error);
  process.exitCode = 1;
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
