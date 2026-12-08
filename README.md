# ShiftMatch

A responsive hospitality employment-board demo for businesses and students. The site and its scheduling API run together in a dependency-free Node.js server.

- `index.html` has manager and employee sign-in links, plus a demo job-seeker sign-in.
- `signin.html` authenticates employee and manager accounts through local demo accounts. Supabase Auth support is kept in the code but switched off (see below). Managers approve employee work emails in the employee directory from `timesheets.html`; employees with approved emails can register themselves.
- `timeclock.html` lets each authenticated employee start a shift, time breaks, and submit worked hours for manager approval. Rejected hours can be corrected and resubmitted.
- The app currently runs in local mode only: demo accounts and file-backed timekeeping, no Supabase connection. To switch back to Supabase, set `USE_SUPABASE = true` in `server.js`.
- `timesheets.html` lets an authenticated manager review pending submissions and approve or reject them with a note.
- `businesses.html` lets a business post ongoing employment opportunities with a contract type, weekly hours, and hourly pay.
- `students.html` lists hospitality jobs and shows the employment details for the selected listing.
- `employee-signin.html` redirects to the secure employee/manager sign-in page.
- `employee.html` shows the published demo Mukaka timetable loaded from the backend, with demo shifts beginning 01 Oct 2026. Individual account time tracking is on `timeclock.html`.
- `availability.html` lets Thomas submit unavailable dates or times linked to his Mukaka employee account; the manager view filters requests by company and shows clearly marked sample requests.
- `employees.html` shows Thomas Watson and 20 additional Mukaka demo profiles. Five profiles have demo role eligibility spanning all built-in roles. Managers can rename employees, assign multiple schedulable roles, and add company-wide custom roles; profile data is stored in this browser. Its demo test runner exercises the 20 extra profiles and restores saved data afterward.
- `scheduling.html` shows a weekly/monthly manager calendar, generates schedule drafts through the backend, checks role eligibility and unavailability, flags uncovered shifts, and shows every draft assignment by employee, date, time, and role before publishing. Managers can add recurring extra shifts by weekday and rank preferred coworker groups of two or more employees (1 is highest); group rankings affect assignments when members can work on the same day.
- `shift-changes.html` is the manager-only page for employee shift-change permissions, request review, and the decision log.
- Employees can request a shift exchange, and the selected coworker must accept it. Managers configure which employees can exchange without manager approval; automatic completion still requires both employees to be pre-authorized and the role check to pass. Other accepted requests wait for manager review, and a failed role check requires an explicit, logged manager override.
- `personality.html` provides a local, non-scored work-preferences reflection for applicants and employees.
- `cv-checker.html` reads PDF/DOCX text in the browser and automatically compares it with every job listing, sample jobs included; job requirements do not need to be pasted.
- `styles.css` and `audiences.css` provide shared and page-specific styling across the available viewport width with responsive gutters. Same-origin page links use a short gliding transition in supported browsers, with reduced-motion preferences respected.
- `team.css` styles employee scheduling pages; `tools.css` styles the new employee and candidate tools.
- `script.js` handles navigation and job listings. `team.js` loads schedules and submits generation/publish requests to the same-origin API, and handles browser-local availability requests. `employee-directory.js` handles employee names, role assignments, custom roles, and the in-page demo test runner. `scheduler.js` contains the server-side scheduling algorithm. `server.js` serves the website and API from one origin. `tools.js` handles the local work-preferences reflection, and `cv-checker.js` extracts CV text and compares listing keywords locally.
- `accounts.js` supports the legacy demo sign-ins. `workforce-auth.js` verifies time-clock/approval sessions; `workforce-service.js` connects to Supabase, while `workforce-local-service.js` provides file-backed MVP demo accounts and time entries.
- `supabase-schema.sql` creates the employee-directory, employee-account, and time-entry tables. Row-level security is enabled; only the server uses the Supabase secret key.

This is still a showcase demo, not a production payroll or workforce service. Employee account and time-clock endpoints currently run in local mode, storing demo accounts and time entries in a local JSON file; Supabase mode is kept in the code but switched off (`USE_SUPABASE` in `server.js`). The older scheduling, shift-change, browser-local profile, job, and availability demo features are not fully authenticated or tenant-isolated. Do not use the whole deployment for real employee or payroll data. Demo job-seeker sign-in and the existing demo employee timetable remain separate from the new employee accounts. In Supabase mode, managers add employee names and approved work emails to the Supabase directory; employees can register only with an approved email and must confirm it before signing in. Local demo mode has no email verification. The legacy scheduling demo still uses the sample roster in `employee-catalog.js`. Supabase secret credentials must stay server-side and must never be added to browser code or committed. CV comparisons use every job listing, sample jobs included, and compare selectable document text with words in each job title and description. PDF.js 6.5.438 and Mammoth 1.13.0 are loaded from pinned CDN versions to parse PDFs and DOCX files; CV documents themselves stay in the browser. Scanned PDFs without selectable text are not supported. The comparison is advisory, uses no suitability score, and does not infer that a missing keyword means a missing skill. The student page includes clearly marked sample listings, including zero-hours, fixed-hours, and min-max contract examples. Work-style answers are not scored, saved, or used to rank candidates.

## Run the standalone local MVP

The local mode runs without a Supabase connection. From the project folder, start it in PowerShell:

```powershell
$env:PORT = "8001"
npm start
```

Open `http://localhost:8001/signin.html`. The default demo logins are:

| Role | Username | Password |
| --- | --- | --- |
| Manager | `manager` | `123` |
| Employee | `employee` | `123` |

The usernames map to the demo accounts `manager@fieldwork.test` and `employee@fieldwork.test`, which also work as logins. These are deliberately simple demo passwords: don't use local mode with real data.

The manager can add employee names and emails to the local directory. Employees can register using a listed email and then sign in; local mode does not send or verify email. Employee accounts and timesheets persist in `.fieldwork-local-data.json` in the project folder. That file is ignored by Git and blocked from the website, but this mode is only for local demos: it has no email verification or production-grade account controls and must not be used for real employee or payroll records. Remove that file only if you intentionally want to reset the local demo data. You can override the default accounts with `LOCAL_DEMO_MANAGER_EMAIL`, `LOCAL_DEMO_MANAGER_PASSWORD`, `LOCAL_DEMO_EMPLOYEE_EMAIL`, and `LOCAL_DEMO_EMPLOYEE_PASSWORD`.

## Set up Supabase employee accounts and time approval

1. Create a Supabase project and enable email/password authentication **with email confirmation enabled**. Configure the Supabase Auth Site URL and redirect allowlist for the local/production ShiftMatch URLs so confirmation links return to the app. The app creates the initial manager account from private environment variables on first startup.
2. In the Supabase SQL Editor, run `supabase-schema.sql`. If you already ran an older version, run the updated file again to create the employee directory table.
3. Configure these environment variables for the Node server (for Render, add them as private environment variables):
   - `SUPABASE_URL`: project URL.
   - `SUPABASE_PUBLISHABLE_KEY`: project publishable key (`sb_publishable_...`). The legacy `SUPABASE_ANON_KEY` is also supported.
   - `SUPABASE_SECRET_KEY`: project secret key (`sb_secret_...`). Keep this server-side only. The legacy `SUPABASE_SERVICE_ROLE_KEY` is also supported.
   - `MANAGER_EMAILS`: comma-separated email addresses of authorized manager users, including the first manager.
   - `INITIAL_MANAGER_EMAIL` and `INITIAL_MANAGER_PASSWORD`: credentials used to create the first manager if that email does not exist yet. Set both only for bootstrap, then remove the password variable; startup will not reset an existing account's password.
4. Restart the server and open `signin.html`. Sign in as the configured manager, visit `timesheets.html`, and add each employee's name and company email to the directory. Only employees listed there can register.
5. Employees use `signin.html` (or `employee-signin.html`) to create an account with their listed work email and a password of at least 12 characters. They must confirm the email using the Supabase message, then sign in to clock in, start/end each break, and end their shift. The calculated hours exclude recorded break periods. Managers review submitted hours on `timesheets.html`; rejections require a note, and the employee can correct and resubmit.

For local development in PowerShell, set the variables in the server's environment before `npm start`; do not put real keys in source files or commit them. Add the local app URL to Supabase Auth's redirect allowlist (for example, `http://localhost:8000/**`, or `http://localhost:8001/**` if using port 8001). The Render service uses Supabase Postgres for these records, so time entries survive Node process restarts. Configure Supabase Auth's password policies and manager allowlist before use.

Example local environment setup. Replace every sample value with your own before running these commands; do not type angle brackets around keys or passwords.

```powershell
$env:SUPABASE_URL = "https://your-project-ref.supabase.co"
$env:SUPABASE_PUBLISHABLE_KEY = "your-sb-publishable-key"
$env:SUPABASE_SECRET_KEY = "your-new-sb-secret-key"
$env:MANAGER_EMAILS = "manager@example.com"
$env:INITIAL_MANAGER_EMAIL = "manager@example.com"
$env:INITIAL_MANAGER_PASSWORD = "your-strong-temporary-password"
$env:PORT = "8001"
npm start
```

After the first successful startup, remove `INITIAL_MANAGER_PASSWORD` from the process/deployment environment and restart the service. Keep the manager email in `MANAGER_EMAILS`.

## Home page A/B test

The home page randomly shows each visitor one of two versions of the job seeker card. Each visitor keeps the same version on later visits.

- Variant A: "Find work that fits real life." (original)
- Variant B: "Jobs that fit your studies." (experiment `job-seeker-card-v2`; v1 used a longer text that wrapped onto four lines and was replaced after one visit)
- Metric: the share of unique visitors who click the job seeker card.

Results, a chi-square test and a CSV download of every event are at `/ab-results.html`. Preview a version without it being counted with `index.html?variant=A` or `index.html?variant=B`.

Events are saved in Supabase when it is set up (see below). Without it, events go to `.shiftmatch-ab-events.json` on the server, which Render's free plan can wipe on a restart.

## Save data in Supabase

With `SUPABASE_URL` and `SUPABASE_SECRET_KEY` set, the server saves everything that must survive restarts in Supabase:

- the demo accounts, employee directory, clock-ins and timesheets (logins stay `manager`/`123` and `employee`/`123`);
- data the pages share between devices: posted jobs, employee availability, employee roles and team scheduling settings;
- the home page A/B test events.

To set it up, run `supabase-shiftmatch.sql` once in the Supabase SQL Editor, then add the two variables to the server's environment (on Render: your service → Environment). The startup log says where data is being saved. Without the variables, everything is saved in local files instead (`.fieldwork-local-data.json`, `.shiftmatch-app-state.json`, `.shiftmatch-ab-events.json`).

Shared page data works by putting the latest values into every page the server sends and saving each change back (`shared-state.js`). The last save wins, so two people editing the same list at the same moment can overwrite each other. Generated schedules and shift swaps are still kept in server memory and reset when the server restarts.

## Work-style fit and applications

Added after the interviews: an owner wanted to see applicants' personality and team fit ("you need to be a bit of an extrovert… via email you can't tell", as long as it isn't discriminatory), and two student workers said personality and the team matter most.

- When posting a job (`businesses.html`), the manager also describes the role with the four work-style questions: pace, type of work, structure and teamwork. The sample jobs have role styles too.
- Job seekers answer the same questions on `personality.html`. The answers are saved only on their device (`work-style.js`), and each job then shows a question-by-question comparison (match / partly / different) on `students.html`.
- "Apply with my profile" sends the name, email, optional message and, if the applicant ticks the box, their work-style answers (`POST /api/applications`, `applications-service.js`). Applications are stored in the app-state store (Supabase when configured).
- Only a signed-in manager can read applications (`GET /api/manager/applications`). They have their own manager page, `applicants.html` (in the manager menu as "Applicants"), grouped by job in the order people applied, with the comparison and an "Invite to a trial shift" email link. The jobs page (`businesses.html`) shows a one-line count ("3 pending · 1 approved · 1 declined") linking to it. `applicants.html?status=approved` (or `pending`, `denied`, `all`) opens a tab directly.
- Sample applicant: the first time the server starts after this feature was added, it adds one made-up applicant, Jamie de Vries, to the Waiter / Waitress sample job (`SAMPLE_APPLICATIONS` in `applications-service.js`). Their work style matches the role on 3 of 4 questions (structure differs), so managers can see what the fit comparison looks like before anyone has applied. The card is labelled "Sample applicant made up for the demo", it can be approved or declined like any other application, and a saved flag (`applications-sample-added`) makes sure it is only ever added once. It has no private code, so it never appears on anyone's My applications page.
- The manager marks each application pending (the default), approved or denied (`POST /api/manager/applications/<id>/status`) and filters the list with Pending / Approved / Denied / All tabs that show counts. Statuses are saved, so the list stays organised across devices and restarts.
- Declining requires a reason picked from a fixed list of job-related reasons (`application-reasons.js`: position filled, availability, hours, length of stay, experience, a required language, a closer match, no response, after the trial shift, or "other" with a required explanation), plus an optional comment of up to 300 characters. The list deliberately has no reasons about personality or work style, age or year of study, nationality, work permits or appearance.
- Applicants see the status of their applications on `my-applications.html` (pending, approved, or not selected with the reason and comment). There are no job seeker accounts: each application gets a private code that is saved on the applicant's device and can be opened elsewhere with a private status link (`POST /api/applications/lookup`). Only a hash of the code is stored, and the applicant's view never includes other applicants or the work-style comparison.

Interview evidence: two international students handed in CVs that were never answered (one "gave up"), and a student worker said her friends mostly get no reply or automatic rejections. Giving reasons on request is also what the voluntary Dutch recruitment code (NVP Sollicitatiecode) recommends; any note may be seen by the applicant (GDPR right of access), so comments should stay about the job.

The comparison is not a score, does not rank or filter applicants, and uses only job-related preferences the applicant chose to share, never protected characteristics. A person makes every decision. This keeps the feature on the safer side of the EU AI Act, where AI systems that screen or rank job candidates are high-risk.

## Test employee profiles

On the manager's [employee directory](./employees.html), select **Run test cases** to run reversible checks against all 20 Mukaka demo profiles. The runner verifies profile editing, unique employee assignments, company-wide custom roles, and browser persistence, then restores the data that was saved before the test.

For manual testing, open a demo employee's **Edit info** dialog, change the name, select one or more roles, and save. Add a role in the same dialog; it becomes available to the whole company when changes are saved. Reload the page to verify persistence, and edit another employee to confirm their name and role selections remain independent. The demo test runner reports each employee case and restores all temporary test changes when it finishes.

## Test teamwork scheduling

On the manager's [schedule planner](./scheduling.html), add a coworker group of two or more employees and set its priority (1 is highest). Add a recurring weekday staffing slot with roles the group can cover, then save the settings and generate a schedule for a period containing that weekday. The preview lists every assigned employee, date, time, and role; when members of a ranked group are eligible for same-day slots, the generator favors that group. Teamwork preferences and additional slots are saved in the current browser.

## Test shift exchanges

Run `npm test` to exercise automatic approval, manager-required approval, role-check overrides, overlap prevention, the same-day shift guard, and time-clock behavior. For a manual end-to-end test, add two employee emails to the manager's [time approval page](./timesheets.html), then register and verify each email through `signin.html`. Sign in as one employee, open the legacy [employee timetable](./employee.html), and request an exchange of same-role future shifts; use a separate browser session for the second employee to accept it. For the manager path, use shifts whose roles do not match both employees' eligible roles, accept the request as the coworker, and review it on the [shift changes page](./shift-changes.html). Approval must be blocked until the manager explicitly selects the role-check override, which is recorded in the request's decision log.

## Run locally

In PowerShell, switch to this project folder first, then start the Node.js web server:

```powershell
Set-Location "C:\Users\alexa\Desktop\Maastricht University\YEAR 3\ENTREPRENURSHIP\Technology\CODE_MVP"
npm start
```

Then open [http://localhost:8000](http://localhost:8000). The page files and `/api/*` scheduling endpoints share the same origin. Keep the PowerShell window open while using the site, and stop the server with `Ctrl+C`.

Run the scheduling, shift-change, and time-clock service tests with:

```powershell
npm test
```

If port `8000` is already in use, stop the old server in its terminal with `Ctrl+C`, or set another port before starting:

```powershell
$env:PORT = "8001"
npm start
```

In that case, open [http://localhost:8001](http://localhost:8001).

## Put the demo online

GitHub Pages only hosts static files; it cannot run this Node.js API. To keep the website and API on the same origin, push this project to a GitHub repository and deploy it as a Node web service.

From this project folder, create an empty GitHub repository, then connect and push it:

```powershell
git init
git add .
git commit -m "Prepare ShiftMatch demo"
git branch -M main
git remote add origin https://github.com/<your-user>/<your-repository>.git
git push -u origin main
```

The included `render.yaml` is a Render Blueprint. Create a Render account, connect the GitHub repository, and deploy the blueprint. Render builds and serves both the pages and `/api/*` from the same public URL. The free demo's in-memory schedule resets when its server restarts.

The pages use Google Fonts when a network connection is available and fall back to sans-serif fonts otherwise.
