# Collection-to-Cash Impact Navigator

A bank-neutral, synthetic treasury application. Replay ten expected collections, inspect invoice-level evidence, and explore whether a recovery arrives before Friday's obligations. A small local intent classifier answers questions from the current ledger. All cash arithmetic uses integer euro cents.

## Run the release

Use Node.js 24. The application has no npm runtime or build dependencies.

    npm run build
    npm test
    npm start

Open http://localhost:4173. For an offline presentation, open the generated dist/index.html directly. Offline review marks last for that page session. The HTTP application saves them in SQLite, scoped to an anonymous browser cookie and retained for up to one day. Reset restarts the replay; it preserves hosted review marks. A fresh browser session starts a separate review workspace.

## Exercise the integration

Three source contracts supply account balances and obligations, invoice records, and dated collection events. Start the included synthetic source in one terminal:

    npm run mock

In another terminal, run:

    npm run build
    SOURCE_MODE=mock-http npm start

Both Unix examples use loopback. On Windows, set the environment variables in PowerShell, e.g. `$env:SOURCE_MODE = "mock-http"`. To load a configuration file, copy .env.example to .env and use `node --env-file=.env server.mjs`.

The fixture and HTTP adapters expose the same versioned snapshot from fixtures/. The application reads a consistent synthetic snapshot at startup and serves it to all tabs. The HTTP adapter uses GET /v1/account, /v1/invoices and /v1/events. It enforces deadlines, response size limits, a loopback origin, no redirects, and equality to the approved fixture envelopes. Unexpected or unavailable source data fails startup. A running service continues using its loaded snapshot. Restart to reload it. No adapters contact a bank, send messages or initiate payments.

## Application API

| Method and route | Contract |
|---|---|
| GET /health/live and /health/ready | Process health and ability to serve the loaded snapshot and open state store. Ready response includes source mode. |
| GET /api/v1/batch | Version 1 synthetic snapshot, EUR account, invoice ledger and recorded outcomes. |
| GET /api/v1/projection | Full replay totals in cents, including baseline, final Friday position, floor and affected collections. |
| GET /api/v1/replay | A fresh SSE replay for each subscriber, ordered by fixture event time. A disconnected browser can restart the replay. |
| POST /api/v1/scenarios | JSON with integer amountCents and arrivalDay (3 Thursday, 4 Friday or 5 the following Monday). Returns hypothetical Friday cash in cents. Out-of-range assumptions return 400. |
| GET /api/v1/reviews | Invoice IDs reviewed in the current browser session. |
| PUT /api/v1/reviews/{invoiceId} | Idempotent acknowledgement of a synthetic exception. Requires the cookie issued on GET / and the X-Navigator-Action header set to review. |

The trace identifier in X-Request-ID also appears in structured request logs. The simulator recalculates cash locally during streaming. Hosted scenario results are checked against the server. The UI reports a service failure if the stream or scenario API fails. Offline HTML uses the same calculation functions and local fixtures.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| HOST / PORT | 127.0.0.1 / 4173 | HTTP listener. Containers bind 0.0.0.0. |
| SOURCE_MODE | fixture | fixture or mock-http. |
| MOCK_SOURCE_URL / MOCK_PORT | http://127.0.0.1:4180/ / 4180 | Loopback test provider origin and its listening port. |
| STATE_DIR | ./var | Writable SQLite directory. Use a persistent volume in containers. |
| COOKIE_SECURE | false | Enable for deployments accessed via HTTPS. |
| REPLAY_INTERVAL_MS | 320 | 5 to 5000 milliseconds per event. |
| MAX_STREAMS | 64 | Concurrent replay limit per process, from 1 to 500. |

## Deployment

For a local container deployment, run `docker compose up --build`. The image runs as a non-root user. The compose configuration binds to loopback, mounts persistent review state and makes the root filesystem read-only. Use `docker compose down` to stop it.

For Kubernetes, build and push the image to your chosen registry and set the image in deploy/kubernetes.yaml to its immutable digest. Apply the manifest in your target namespace. The manifest uses a single replica, a persistent volume claim, startup-time fixture loading, readiness/liveness probes, resource limits and a ClusterIP service. The storage class must support SQLite file locking. Terminate TLS at your approved ingress. Configure access controls at that boundary if access should be restricted. To exercise the HTTP source mode in Kubernetes, add the same image as a sidecar running node mock-source.mjs and select mock-http on the web container.

CI builds the HTML, runs the domain and HTTP integration tests, builds the container and smoke-tests readiness and projection. No automated deployment or registry credentials are configured. The local demo needs no secrets. The service has no organisational identity, payments connector, customer-data authorization model or multi-node database. Those require separate implementation and validation before using confidential or operational data.

## Present in two minutes

1. Start at €70,000 projected closing cash and a €60,000 operating floor.
2. Replay the batch. Four exceptions remove €16,000 from expected receipts. Friday falls to €54,000 after payroll and supplier payments.
3. Inspect INV-2409 to see a settlement followed by a return. Ask about missing evidence to inspect INV-2410.
4. Apply €8,000 on Thursday, then again on the following Monday. Friday changes from €62,000 to €54,000.
5. Replay the latest event to demonstrate deduplication.
