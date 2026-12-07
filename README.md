# PulseWatch

[![CI](https://github.com/TODO_OWNER/TODO_REPO/actions/workflows/ci.yml/badge.svg)](https://github.com/TODO_OWNER/TODO_REPO/actions/workflows/ci.yml)

PulseWatch monitors HTTPS endpoints, tracks response times, and opens incidents after repeated failures. Owners can send outage and recovery alerts to Discord and publish selected monitors, incident updates, and post-mortems on a public status page.

React + Vite · Express · MongoDB · node-cron

**Live demo:** [App](TODO_APP_URL) · [Sample status page](TODO_STATUS_PAGE_URL)

![PulseWatch Dashboard](./docs/dashboard.png)

![Public status page](./docs/status-page.png)

## Features

- Schedule HTTPS uptime checks and pause or resume individual monitors.
- Open an incident after three consecutive failures and resolve it after two consecutive successes.
- Send outage and recovery alerts to a Discord channel.
- Publish selected services on a public status page with 90 daily UTC uptime bars.
- Post incident updates and publish a post-mortem after recovery.
- Customize request methods, headers, and bodies, and define response assertions.
- Guard against SSRF by validating destinations before connecting and on redirects.
- Track latency with dashboard sparklines and response-time charts in monitor details.

## Discord alerts

The landing page links directly to the Discord alerts card in **Monitoring essentials**. The login page also introduces the integration.

To enable alerts, paste your channel’s webhook into **Discord webhook (optional)** when creating a monitor, or choose **Edit alerts** on an existing monitor. After saving, look for **Alerts enabled** on the monitor card.

PulseWatch sends a down alert after three consecutive failed checks and a recovery alert after two consecutive successful checks resolve the incident. The recovery message includes downtime and response time.

## Public status pages

### Publish your first page

1. Choose a unique slug of 3–30 ASCII letters or digits with optional single hyphens between words. Slugs are lowercased. Reserved names such as `admin` and `status` are rejected.
2. Enable the page and select at least one monitor. Each service can have a public display name.
3. Save and share `/status/<slug>` on your deployed PulseWatch site. Visitors can open it without signing in.
4. Unknown slugs, disabled pages, and pages with zero public monitors return the same 404.

Visitors see service status, 90 daily uptime bars, open incidents, and the 20 most recent incidents resolved in the past 30 days. Each timeline shows up to 50 owner updates. Owners can add commentary from incident history and publish a post-mortem after recovery. Write public names, messages, and summaries with visitors in mind. The API omits stored endpoint URLs, credentials, document IDs, account details, pause state, and raw check results.

Uptime is the percentage of successful checks across the last 90 UTC calendar days, including today. Days without checks show **No data**. The page is operational when at least one service is up and none are down. All unknown services produce **No data**. A mix containing down services shows a partial outage, and all down shows a major outage.

Public responses are cached for 30 seconds. Settings, visibility, and commentary writes invalidate the server cache. Visible browser tabs poll every minute.

### Post incident updates

Open a monitor, choose the **Incidents** tab, expand an incident, and open **Updates and post-mortem**. While the incident is open, post a plain-text message of up to 1,000 characters with the status **Investigating**, **Identified**, or **Monitoring**. After the checker resolves the incident, you can post a **Resolved** message and save or clear a post-mortem of up to 2,000 characters. Owner commentary appears on the public timeline for published monitors. Only automatic incident transitions trigger Discord delivery.

## Core engineering highlights

- SSRF protections apply when monitors are created, when URLs change, and at connection time. The checker requires HTTPS, rejects embedded credentials and nondefault ports, checks every returned IPv4 address for blocked ranges (including private and loopback addresses), and connects to a validated address on each redirect.
- The checker owns incident transitions. Three consecutive failures open an incident and two consecutive successes resolve it. Owner commentary is stored separately in `IncidentUpdate`.
- Assertions cover HTTP status, headers, latency, text, regex, and JSON fields. Body reads stop at 1 MiB. Regex matching runs in a separate worker on the first 100 KiB of input, with a 200 ms timeout that terminates the worker.
- The public endpoint returns only allowlisted fields. One MongoDB aggregation groups checks by monitor and UTC day, and missing days are filled to produce 90 buckets per monitor. Responses are cached in memory for 30 seconds. The route allows 60 requests per IP per minute.
- Passwords are hashed with bcrypt. The API verifies seven-day bearer JWTs and checks ownership before returning monitor settings, history, or incidents. Saved request header values are write-only.
- Discord webhook validation accepts only four exact HTTPS hosts and fixed webhook paths, and delivery rejects redirects. After database writes, the checker attempts one alert when an incident opens and one when it resolves, with a five-second timeout and redacted failure logs.

## Architecture

```mermaid
flowchart LR
    client[React client] --> api[Express REST API]
    visitor[Public visitor] --> publicRoute[Public status route]
    publicRoute --> users & monitors & checks & incidents & updates
    api -->|manual check| checker[Monitor checker]
    cron[node-cron] -->|find due monitors| monitors
    cron -->|scheduled check| checker
    checker -->|GET, HEAD, or POST| target[External HTTPS endpoint]
    checker -->|incident opens or resolves| discord[Optional Discord webhook]
    subgraph MongoDB
        users[(User)]
        monitors[(Monitor)]
        checks[(Check)]
        incidents[(Incident)]
        updates[(IncidentUpdate)]
    end
    api --> users & monitors & checks & incidents & updates
    checker --> monitors & checks & incidents
```

Every minute, node-cron selects unpaused monitors whose `nextCheckAt` is due and checks them sequentially. Manual and scheduled checks use the same service. Each HTTPS check has a five-second request deadline and records elapsed time, HTTP status when available, and any error message.

Monitors start as `unknown`. Each result increments one streak and resets the other.  
The third failure sets the monitor to `down` and opens an incident. Further failures update its failure count.  
The first recovery leaves the incident open. The second sets the monitor to `up` and records `resolvedAt`.

## Tech stack

| Layer | Components |
|---|---|
| Frontend runtime & build | React, React DOM, React Router, Vite |
| UI & styling | Tailwind CSS v4, shadcn/ui with Radix UI, Lucide React, Framer Motion, Sonner |
| Tables, charts & dates | TanStack Table, Recharts, date-fns |
| Forms & validation | React Hook Form, Zod |
| Backend & storage | Node.js, Express, Mongoose (MongoDB), node-cron |
| Auth & middleware | bcryptjs, jsonwebtoken (JWT), express-rate-limit, cors, dotenv |
| Testing | Jest and Supertest (backend), Playwright Test (frontend) |

## Frontend

The dashboard calculates uptime and latency from authenticated check history and counts open incidents from incident records. Light and dark themes share CSS tokens in `frontend/src/index.css`. The appearance switch saves the selection in local storage. Public status pages default to dark when there is no saved preference. Plus Jakarta Sans and JetBrains Mono are bundled locally.

## Local setup

Requires Node.js 20.19.x or later in the 20.x series, or 22.12+, plus npm and a reachable MongoDB instance.

```sh
git clone <repo-url> pulsewatch
cd pulsewatch
npm ci --prefix backend
npm ci --prefix frontend
```

**`backend/.env`**

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/pulsewatch
JWT_SECRET=<random-signing-secret>
PORT=5000
```

**`frontend/.env`**

```dotenv
VITE_API_URL=http://localhost:5000
```

Run each service from the repository root.

```sh
npm --prefix backend start
npm --prefix frontend run dev
```

## API reference

### Auth

| Method | Endpoint | JSON body and result |
|---|---|---|
| POST | `/api/auth/register` | `name`, `email`, `password` (8+ characters). Returns the user. |
| POST | `/api/auth/login` | `email`, `password`. Returns the user and JWT. |

### Monitors

All routes require `Authorization: Bearer <token>`.

| Method | Endpoint | Operation |
|---|---|---|
| POST | `/api/monitors` | Create a monitor with optional `method`, `headers`, `body`, `contentType`, and `assertions`. Supports `webhookUrl`, `showOnStatusPage` (default false), and `publicName` (up to 60 characters). A null or empty webhook disables alerts. The interval defaults to 60 seconds. |
| GET | `/api/monitors` | List owned monitors, newest first. |
| GET | `/api/monitors/:id` | Read settings and latest status. |
| PATCH | `/api/monitors/:id` | Update `name`, `url`, `intervalSeconds`, `isPaused`, `webhookUrl`, `showOnStatusPage`, `publicName`, or any advanced request field. Omit `headers` to keep them, supply a replacement list, or send null or `[]` to clear them. Omit the webhook to keep it, or send null or `""` to clear it. |
| DELETE | `/api/monitors/:id` | Delete the monitor, checks, incidents, and incident updates. |
| POST | `/api/monitors/:id/check` | Run a check now. Returns `null` if paused. |
| GET | `/api/monitors/:id/checks` | Read check history, newest first. |
| GET | `/api/monitors/:id/incidents` | Read incidents, most recently opened first. |

**Create a monitor**

```json
{"name":"API health","url":"https://example.com/health","intervalSeconds":60}
```

### Advanced monitor options

Expand **Advanced** when creating a monitor or in an existing monitor’s **Settings** tab. Default GET monitors use the existing headers-only check and succeed on HTTP 2xx. With assertions configured, all must pass. An explicit `statusCode` rule replaces the default 2xx requirement.

- `method` accepts GET, HEAD, or POST. POST allows a UTF-8 `body` of up to 2 KiB and an optional `contentType`. Clear the body and content type when switching away from POST.
- `headers` accepts up to 10 unique, case-insensitive HTTP token names with values of up to 500 characters each. Host, Content-Length, Transfer-Encoding, Connection, Upgrade, Accept-Encoding, and Proxy-* are reserved. Advanced requests send `Accept-Encoding: identity`. Owner responses expose `headerNames`, `headersConfigured`, and `webhookConfigured`; the API omits saved header values and the webhook URL.
- Each redirect uses the same five-second deadline and validated connection rules. A 301, 302, or 303 changes POST to GET and drops the body. A same-origin 307 or 308 preserves the method and body. Crossing origins drops custom headers, and a redirect requiring cross-origin replay of a POST body fails.

An `assertions` list can contain up to five rules. Send `[]` to remove them. Each example below is one rule object.

| Type | Example |
|---|---|
| HTTP status | `{"type":"statusCode","codes":[200,204]}` or `{"type":"statusCode","min":200,"max":299}` |
| Text | `{"type":"bodyContains","value":"ready"}` or `{"type":"bodyNotContains","value":"maintenance"}` |
| Regular expression | `{"type":"bodyRegex","pattern":"ready\|healthy"}` |
| JSON field | `{"type":"jsonPath","path":"data.items[0].status","operator":"equals","value":"ok"}`. Operators are equals, notEquals, exists, gt, and lt. Numeric comparisons require a number. |
| Response header | `{"type":"header","name":"Content-Type","operator":"contains","value":"application/json"}`. Operators are equals, contains, and exists. |
| Elapsed time | `{"type":"maxLatencyMs","value":750}`. The inclusive range is 100–5000 ms. |

HEAD monitors support status, response header, and latency assertions. Body-based checks close the connection when they reach 1 MiB and mark the check with `bodyTruncated`. Text assertions use the retained prefix. JSON-path checks fail when the cap is reached. Regex patterns are validated on save, limited to 200 characters, and evaluated on the first 100 KiB by a worker that terminates on timeout. Check history shows a short failure reason. Assertion failures count toward the same incident streaks as HTTP failures.

### Status pages and incident commentary

| Method | Endpoint | Access and operation |
|---|---|---|
| GET | `/api/status-page` | JWT. Read owner settings. |
| PUT | `/api/status-page` | JWT. Save slug, title, description, and enabled state. A claimed slug returns 409. |
| GET | `/api/public/status/:slug` | No auth. Read public service status. Limited to 60 requests per IP per minute. |
| GET | `/api/monitors/:monitorId/incidents/:incidentId/updates` | Owner JWT. Read updates oldest first. |
| POST | `/api/monitors/:monitorId/incidents/:incidentId/updates` | Owner JWT. Post a status and plain-text message. The checker controls incident transitions. |
| PATCH | `/api/monitors/:monitorId/incidents/:incidentId/postmortem` | Owner JWT. Save a resolved incident’s summary. An empty string clears it. |

## Running tests

```sh
npm --prefix backend test -- --runInBand
```

The default suite runs all unit and Supertest tests, including URL validation, redirect handling, request deadlines, webhook delivery and redaction, monitor routes, ownership, public response privacy, cache invalidation, commentary rules, and per-IP rate limiting behind the proxy. Checker tests assert the third-failure transition to down, subsequent failure-count updates on the same incident, streak resets, and the second-success transition to up with a recorded resolution time. UTC bucket calculations also run with mocked aggregation results.

Only `aggregates real UTC checks and bounds each public incident timeline` in `backend/tests/statusPages.mongo.test.js` requires `PULSEWATCH_TEST_MONGOD`. Set it to the path of a local `mongod` executable and rerun the same command. This test executes the actual MongoDB aggregation on seeded checks and verifies the 50-update limit in a temporary localhost database. Jest skips this one test when the variable is unset.

### Frontend tests

The Playwright examples run against playwright.dev.

```sh
cd frontend
npx playwright install
npx playwright test
```

## Deployment

The deployed backend is [PulseWatch API](https://pulsewatch-0uc9.onrender.com). Its health endpoint is [GET /health](https://pulsewatch-0uc9.onrender.com/health).

On free hosting tiers, the backend may sleep when idle. Scheduled checks pause while it is asleep.

| Target | Root | Build and runtime |
|---|---|---|
| Render web service | `backend` | Build with `npm ci`, start with `npm start`. Set `MONGO_URI` and `JWT_SECRET`. The server reads `PORT`. |
| Vercel | `frontend` | Build with `npm run build`, publish `dist`, and set `VITE_API_URL=https://pulsewatch-0uc9.onrender.com` at build time. Route client-side paths to `index.html`. |

## Known limitations & next steps

- Request header values are stored unencrypted by PulseWatch. Use read-only, low-privilege tokens. Encrypting header values at rest is a next step.
- Move scheduling to a shared queue such as Redis/BullMQ so multiple API instances can claim work without duplicate checks.
- Send Slack webhook notifications when incidents open and resolve.
- Add a TTL index and cursor pagination to bound check retention and history reads.
- The status page cache is per-process. Uptime bars aggregate raw checks. Daily rollups are a future improvement for larger check volumes.
