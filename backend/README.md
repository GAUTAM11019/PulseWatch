# PulseWatch backend

The Express service stores monitors, check results, and incidents in MongoDB. It serves the dashboard API, runs scheduled HTTPS checks, and exposes a separate public response for published status pages.

## Run locally

Use Node.js 22.12+, npm, and a reachable MongoDB instance. From the `backend/` directory:

1. Run `npm ci`.
2. Copy [.env.example](.env.example) to `.env` and configure the variables below.
3. Run `npm start`. The service connects to MongoDB before starting the scheduler and HTTP listener.

| Variable | Local configuration |
| --- | --- |
| `MONGO_URI` | Use `mongodb://127.0.0.1:27017/pulsewatch` for a local database or supply your deployment’s connection URI. |
| `JWT_SECRET` | Replace the example placeholder with a random signing secret. Keep the same value across restarts to preserve existing sessions. |
| `PORT` | Defaults to `5000`. |

Check the listener and database state with `GET /health`. A connected local instance at `http://localhost:5000/health` returns:

```json
{"status":"ok","database":"connected"}
```

## How a check becomes an incident

1. Every minute, the scheduler selects unpaused monitors whose `nextCheckAt` is due and checks them sequentially. Manual checks use the same [monitor checker](services/monitorChecker.js).
2. The [HTTPS client](services/checkEndpoint.js) checks the destination and redirects, pins the connection to a validated IPv4 address, and enforces a five-second deadline. Configured [response assertions](services/responseAssertions.js) contribute to the check result.
3. The checker records the result and updates the success or failure streak. Three consecutive failures open an incident. Two consecutive successes resolve it. If the monitor has a Discord webhook, the transition triggers an alert after the database writes.
4. Owners can add updates and a post-mortem to a resolved incident. Updates during an open incident provide public commentary while the checker continues to control its state.

## API and data boundaries

[server.js](server.js) defines authentication, monitor CRUD, manual checks, history, and scheduler startup. Owner endpoints verify a bearer JWT and scope monitor access to its owner. Passwords use bcrypt hashes. Saved request-header values and Discord webhook URLs are omitted from owner responses.

[routes/statusPages.js](routes/statusPages.js) handles publishing settings, incident commentary, and the unauthenticated `GET /api/public/status/:slug` route. The [public status service](services/publicStatus.js) selects visitor-visible fields, aggregates checks into 90 UTC day buckets, and caches responses in memory for 30 seconds. Disabled pages, unknown slugs, and pages without public monitors return the same 404.

See the [API reference](../README.md#api-reference) for endpoint paths, payloads, and assertion examples, and the [frontend README](../frontend/README.md) for client setup.

## Tests

```sh
npm test -- --runInBand
```

The Jest and Supertest suites cover URL validation, request options, incident transitions, Discord delivery, ownership, and public status responses. Importing the Express app into tests leaves the listener and cron scheduler stopped.

To include the [MongoDB aggregation integration test](tests/statusPages.mongo.test.js), set `PULSEWATCH_TEST_MONGOD` to the path of a local `mongod` executable and run the same command. The test starts a temporary local database. Jest skips it when the variable is unset.

## Deployment

The deployed API is [PulseWatch on Render](https://pulsewatch-0uc9.onrender.com). Check its connection state at [GET /health](https://pulsewatch-0uc9.onrender.com/health).

Install dependencies with `npm ci` and start the service with `npm start`. Configure the environment variables on the host. Scheduling runs inside the API process, so checks pause while the host sleeps. Multiple API instances can pick up the same due monitor because the scheduler has no shared job queue.
