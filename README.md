# ShiftMatch

ShiftMatch is a hiring and team app for hospitality businesses (restaurants, cafés, bars) that work with students. Managers post jobs, see who applied and how their work style fits the role, and decide on each application; employees clock in and see their timetable; students find jobs, check their CV and track their applications. The website and its API run together in one Node.js server.

It is a student prototype for the Technology Entrepreneurship course at Maastricht University. Use made-up names and details: it is not built for real employee, applicant or payroll data.

**Live demo:** https://fieldwork-demo-mgv6.onrender.com (hosted on Render's free plan, so the first visit after a quiet period can take up to a minute).

| Role | Username | Password | Lands on |
| --- | --- | --- | --- |
| Manager | `manager` | `123` | Time approvals (`timesheets.html`) |
| Employee | `employee` | `123` | Clock in / out (`timeclock.html`) |
| Job seeker | no login: click **Looking for work** on the home page | | Jobs (`students.html`) |

The usernames are short for the demo accounts `manager@fieldwork.test` and `employee@fieldwork.test`, which also work. These passwords are shown on the sign-in page on purpose, so anyone with the link can sign in as manager.

## Pages

| Who | Page | What it does |
| --- | --- | --- |
| Everyone | `index.html` | Home page with three cards: **For managers**, **Looking for work**, **For employees**. Runs the A/B test on the job seeker card. |
| Everyone | `signin.html` | Sign in for managers and employees. `employee-signin.html` redirects here. |
| Manager | `businesses.html` | **Jobs**: post a job (contract type, hours, pay, hiring manager, and what the role is like) and see a count of applicants. |
| Manager | `applicants.html` | **Applicants**: every application by job, with Pending / Approved / Denied / All tabs, the work-style fit, approve / decline with a reason, and "Invite to a trial shift". |
| Manager | `timesheets.html` | **Time approvals**: add employee logins and approve or reject submitted hours (rejections need a note). |
| Manager | `employees.html` | **Employees**: Thomas Watson and 20 demo profiles; edit names and roles, add company-wide roles, run the in-page test cases. |
| Manager | `scheduling.html` | **Scheduling** and **Availability**: weekly/monthly calendar, schedule drafts that respect roles and unavailability, recurring extra shifts, ranked coworker groups. |
| Manager | `shift-changes.html` | **Shift changes**: who may swap without approval, swap review and the decision log. |
| Employee | `timeclock.html` | Start and end a shift, time breaks, submit hours, correct rejected hours. |
| Employee | `employee.html`, `availability.html` | Timetable and shift-swap requests; mark when you can't work. |
| Job seeker | `students.html` | Job list with details, hiring manager, work-style fit and **Apply with my profile**. |
| Job seeker | `personality.html` | **Work style**: four questions about how you like to work, saved on your device. |
| Job seeker | `cv-checker.html` | **CV checker**: keyword comparison with every job, plus optional AI feedback. |
| Job seeker | `my-applications.html` | **My applications**: status of each application, with the reason when declined. |
| Group | `ab-results.html` | Live A/B test results, chi-square test and CSV download. |

Manager and employee pages share a ☰ menu with links to all of their pages.

## Features

### Work-style fit (from the interviews)

An owner we interviewed wanted to see applicants' personality and team fit ("you need to be a bit of an extrovert… via email you can't tell"), as long as it isn't discriminatory; two student workers said personality and the team matter most.

- When posting a job, the manager describes the role with four questions: pace, type of work, structure and teamwork. The three sample jobs have answers too.
- Job seekers answer the same questions on the Work style page. Their answers are saved only on their own device (`work-style.js`).
- Every job then shows a question-by-question comparison: Match, Partly (one side chose the middle option) or Different, with a summary such as "Matches 2 of 4, 1 partly".
- The comparison is not a score and never ranks, sorts or filters applicants. It uses only job-related preferences the applicant chose to share, and a person makes every decision. This keeps it on the safer side of the EU AI Act, where AI that screens or ranks job candidates is high-risk.

### Applications and decisions (from the interviews)

Two international students handed in CVs that were never answered, and a student worker said her friends mostly get no reply or automatic rejections.

- **Apply with my profile** sends a name, email, optional message and, if the applicant ticks the box, their work-style answers (`applications-service.js`).
- Only a signed-in manager can read applications. They appear on `applicants.html` grouped by job, in the order people applied. `applicants.html?status=approved` (or `pending`, `denied`, `all`) opens a tab directly, and the Jobs page shows a count ("3 pending · 1 approved · 1 declined") linking to each tab.
- The manager approves, declines or moves an application back to pending. Declining requires a reason from a fixed list of job-related reasons (`application-reasons.js`): position filled, hiring paused, availability, hours, length of stay, experience, a required language, a closer match, no response, after the trial shift, or "other" with a required explanation. An optional comment of up to 300 characters goes with it.
- The reason list deliberately has nothing about personality or work style, age or year of study, nationality, work permits or appearance. Giving reasons is what the voluntary Dutch recruitment code (NVP Sollicitatiecode) recommends, and applicants can ask to see notes about them under GDPR, so comments should stay about the job.
- Applicants see the status, reason and comment on **My applications**. There are no job seeker accounts: each application gets a private code, saved on the applicant's device and also given as a private status link for other devices. Only a hash of the code is stored.
- A made-up sample applicant, **Jamie de Vries**, is added once to the Waiter / Waitress sample job so managers can see a full application before anyone applies. Their fit matches 3 of 4 (the role has clear routines, Jamie likes variety). The card is labelled as a sample and can be approved or declined; a saved flag (`applications-sample-added`) stops it coming back.

### CV checker and AI feedback

- The CV is read in the browser (PDF via PDF.js 6.5.438, DOCX via Mammoth 1.13.0, both from pinned CDN versions). Scanned PDFs without selectable text aren't supported.
- A keyword comparison runs locally against every job, sample jobs included. It is advisory: a missing word doesn't mean a missing skill.
- **Get AI feedback** is optional. It sends only the CV's text and the job listings to the server, which asks Claude (`claude-opus-5-5`, `cv-ai-service.js`) for an overall summary and, per job: a fit summary, what matches, what the CV doesn't show, suggested edits, and **Things to know before applying** (what the contract means, shift times to ask about, rules for international students). Nothing is saved.
- The AI gives no score, ranking or hiring advice and is told not to use protected characteristics. It needs `ANTHROPIC_API_KEY` on the server; without it the button explains that the checker isn't set up. Limit: 10 checks per device per 10 minutes.

### Home page A/B test

- Each visitor to the home page is randomly shown one version of the job seeker card and keeps it on later visits: **A** "Find work that fits real life." or **B** "Jobs that fit your studies." (experiment `job-seeker-card-v2`; v1 used a longer B text that wrapped badly and was replaced after one visit).
- Metric: the share of unique visitors who click the job seeker card. Results, a Pearson chi-square test and a CSV of every event are at `/ab-results.html`.
- Preview a version without it being counted with `index.html?variant=A` or `?variant=B`.
- What is recorded: for each view or click of the home page card, the version, a random visitor ID made by the browser, and the time. No names, emails, IP addresses or locations are saved. A new device, a private window or cleared browser data counts as a new visitor.
- On 8 December 2026 the sign-in links on all three home page cards became larger buttons, in both versions at once.

### Team: hours, scheduling and shift swaps

- Managers add an employee's name and email under Time approvals; the employee then creates a password of at least 12 characters and can clock in. Worked hours exclude recorded breaks.
- Schedule drafts are generated on the server (`scheduler.js`) from roles, unavailability, extra staffing slots and coworker groups (1 is the highest priority).
- Shift swaps need the coworker to accept. Managers choose who may swap without approval; automatic completion also needs both employees pre-authorised and the role check to pass. A failed role check needs an explicit, logged manager override.

## Where data is saved

With `SUPABASE_URL` and `SUPABASE_SECRET_KEY` set (as on the live demo), everything that must survive restarts is saved in Supabase:

| Data | Saved in | Code |
| --- | --- | --- |
| Demo accounts, employee directory, clock-ins and timesheets | `app_state` row `workforce` | `workforce-local-service.js` |
| Applications and their status | `app_state` row `applications` | `applications-service.js` |
| Posted jobs, availability, employee roles, team scheduling settings | `app_state` rows `browser:…` | `shared-state-service.js`, `shared-state.js` |
| A/B test events | `ab_events` table | `ab-test-service.js` |

Without those variables, the same data goes to local files (`.fieldwork-local-data.json`, `.shiftmatch-app-state.json`, `.shiftmatch-ab-events.json`), which Git ignores and the website never serves. If Supabase can't be reached at startup, the server logs why and keeps running: the demo logins and hours fall back to a local file that resets on restart, and shared page data starts empty.

Things that are not saved:

- Generated schedule drafts and shift swaps are kept in server memory and reset when the server restarts.
- A job seeker's work-style answers and application codes stay in their own browser.
- Shared page data (jobs, availability, roles, settings) is put into every page the server sends and each change is saved back; the last save wins, so two people editing the same list at the same moment can overwrite each other.

## Run it on your computer

You need Node.js 22 or newer. In PowerShell, from this folder:

```powershell
npm install
npm start
```

Open http://localhost:8000 and sign in with the logins above. Stop the server with `Ctrl+C`. If port 8000 is taken, run `$env:PORT = "8001"` before `npm start` and open http://localhost:8001.

Without any settings, data is saved in local files and the AI feedback button explains it isn't set up. To use Supabase or AI feedback locally, set the variables below in the same PowerShell window before `npm start`. Never put keys in the code or commit them.

Run the tests (59, covering scheduling, shift swaps, the time clock, A/B statistics, storage, applications and the AI service with a fake client):

```powershell
npm test
```

## Settings

| Variable | Needed for | Notes |
| --- | --- | --- |
| `SUPABASE_URL` | Saving data in Supabase | e.g. `https://<project-id>.supabase.co` |
| `SUPABASE_SECRET_KEY` | Saving data in Supabase | The `sb_secret_…` key; server only. `SUPABASE_SERVICE_ROLE_KEY` also works. |
| `ANTHROPIC_API_KEY` | AI CV feedback | Read by the Anthropic SDK. Each check costs a few cents. |
| `PORT` | Local runs | Default 8000; Render sets it. |
| `LOCAL_DEMO_MANAGER_EMAIL`, `LOCAL_DEMO_MANAGER_PASSWORD`, `LOCAL_DEMO_EMPLOYEE_EMAIL`, `LOCAL_DEMO_EMPLOYEE_PASSWORD` | Changing the demo logins | Defaults: the `@fieldwork.test` accounts with password `123`. The usernames `manager` and `employee` keep working. |
| `LOCAL_WORKFORCE_DATA_PATH`, `APP_STATE_PATH`, `AB_TEST_DATA_PATH` | Moving the local data files | Used by the tests and screenshot scripts. |

### Supabase setup

1. Create a Supabase project.
2. In the SQL Editor, run `supabase-shiftmatch.sql` once. It creates `ab_events` and `app_state`, turns on row-level security with no policies, and grants access only to the server's role (`service_role`). It is safe to run again.
3. Add `SUPABASE_URL` and `SUPABASE_SECRET_KEY` to the server's environment and restart. The startup log should say "Demo accounts, timesheets and shared page data are saved in Supabase."

"Permission denied for table" in the log means step 2's grants didn't run; "Could not find the table" means the SQL wasn't run in that project.

## Deploying

The live demo runs on Render from the `main` branch of https://github.com/AlexandrosNtoouz03/Tech-Entr. `render.yaml` is a Render Blueprint (Node 22, `npm install`, `npm start`, health check `/api/health`). Every push to `main` redeploys automatically, usually within a minute. Add the variables above under the service's **Environment** page in Render.

GitHub Pages can't host this project, because it needs the Node.js server for the API.

## Security and limits

- This is a demo. The manager login is public, so anyone with the link can see applicants' names and emails and approve or decline them. Change the manager password with the `LOCAL_DEMO_MANAGER_PASSWORD` variable before sharing the link widely.
- Shared page data (jobs, availability, roles, settings) can be changed by any visitor without signing in.
- Requests that change data must come from the site itself (same-origin check). Rate limits per device: 10 AI checks and 10 applications per 10 minutes, 120 status checks and 60 A/B events per 10 minutes.
- Passwords are stored as scrypt hashes, application codes as SHA-256 hashes, and Supabase and Anthropic keys stay on the server.
- Private files are blocked from the website: server code, tests, SQL, `package.json`, `node_modules` and the local data files.

## Full Supabase accounts (switched off)

The code also has a full Supabase Auth mode (`workforce-service.js`, `supabase-schema.sql`): real manager and employee accounts with email confirmation, a manager allowlist and a Postgres time-entry table. It is off because the demo uses the simple logins. To use it, set `USE_SUPABASE_AUTH = true` in `server.js`, run `supabase-schema.sql`, enable email/password sign-in with email confirmation in Supabase, and set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `MANAGER_EMAILS`, and once only `INITIAL_MANAGER_EMAIL` and `INITIAL_MANAGER_PASSWORD` (remove the password after the first start).

## Code map

| File | Role |
| --- | --- |
| `server.js` | Serves the pages and every `/api/*` route; startup, rate limits, static file blocking |
| `workforce-local-service.js`, `workforce-auth.js` | Demo accounts, sessions, time clock and approvals |
| `applications-service.js`, `application-reasons.js` | Applications, statuses, decline reasons, private codes, sample applicant |
| `app-state-store.js` | Key-value storage in Supabase `app_state` or a local file |
| `shared-state-service.js`, `shared-state.js` | Shares jobs, availability, roles and settings between devices |
| `ab-test-service.js`, `ab-variant.js`, `ab-results.js` | A/B test: storing events, assigning versions, results page |
| `cv-ai-service.js`, `cv-checker.js` | AI CV feedback on the server; CV reading and keyword comparison in the browser |
| `work-style.js`, `work-style.css`, `tools.js` | Work-style questions, saving answers, the fit comparison |
| `script.js` | Menu button, job list, job details, apply form, post-a-job form |
| `applicants.js`, `my-applications.js` | Manager Applicants page; applicant status page |
| `scheduler.js`, `team.js`, `employee-directory.js`, `shift-swap*.js` | Scheduling, availability, employee profiles, shift swaps |
| `accounts.js`, `signin.js` | Demo job seeker sign-in and the sign-in page |
| `styles.css`, `audiences.css`, `team.css`, `tools.css`, `workforce.css` | Styling |
| `*.test.js` | Tests run by `npm test` |

The pages load Google Fonts when online and fall back to sans-serif fonts otherwise.
