# PulseWatch frontend

The React client provides the monitor dashboard, incident history, and public status pages. The landing page includes a simulated outage. Authenticated views read monitor and incident data from the Express API.

## Run locally

Use Node.js 22.12+ and npm. Start the [backend](../backend/README.md) in a separate terminal. From the `frontend/` directory, run:

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. The API origin defaults to `http://localhost:5000`. To use another backend, copy [.env.example](.env.example) to `.env`, set `VITE_API_URL` to its origin without an `/api` suffix, and restart Vite. Vite embeds this value in the client bundle at build time.

## Routes

| Path | Access | Purpose |
| --- | --- | --- |
| `/` | Public | Landing page and incident demo. Signed-in users go to the dashboard. |
| `/register`, `/login` | Public | Create an account or start a session. |
| `/dashboard` | Owner | Add monitors, run checks, and inspect latency, check history, incidents, and settings. |
| `/status-page` | Owner | Select public monitors, preview the page, and save publishing settings. |
| `/status/:slug` | Public | Read service status, 90-day uptime history, and published incident commentary. |

## Where to make changes

- [App.jsx](src/App.jsx) defines the routes and coordinates authenticated monitor requests. The browser stores the login token in local storage and sends it as a bearer token on owner requests.
- [Monitor components](src/components/monitors/) contain the dashboard, monitor form, and detail views. Recharts renders latency charts and TanStack Table handles check history.
- [StatusSettings.jsx](src/StatusSettings.jsx) manages publishing. [PublicStatus.jsx](src/PublicStatus.jsx) renders the visitor view and refreshes every minute while the tab is visible. [statusApi.js](src/statusApi.js) provides the shared request helper for these views.
- [UI components](src/components/ui/) contain shared shadcn/ui and Radix primitives. [index.css](src/index.css) defines Tailwind v4 theme tokens, including light and dark colors.

## Quality checks and deployment

| Command | Purpose |
| --- | --- |
| `npm run lint` | Check the source with Oxlint. |
| `npm run build` | Generate a production bundle in `dist/`. |
| `npm run preview` | Serve the production bundle locally after building. |
| `npx playwright install` followed by `npx playwright test` | Run the bundled browser examples. They target playwright.dev. PulseWatch workflows currently have no coverage in this suite. |

Production builds use `https://pulsewatch-0uc9.onrender.com` from `.env.production`. A hosting environment variable named `VITE_API_URL` overrides this value. For static hosting, publish `dist/`, and configure a fallback to `index.html` so direct visits to dashboard and status-page URLs reach React Router.
