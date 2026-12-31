<div align="center">

# HookLens

**A sleek, open-source Webhook Debugger & Tester built for local development.**

Capture incoming webhooks in real time over WebSockets, inspect formatted JSON payloads and headers, copy requests as cURL, and replay them straight to your local services.

[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6.svg)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18.18-339933.svg)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB.svg)](https://react.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3-003B57.svg)](https://github.com/WiseLibs/better-sqlite3)

</div>

---

## Features

- **Instant Webhook Sessions** — Generate unique webhook URLs (`/hook/:sessionId`) with one click. Sessions persist across reloads.
- **Any-Method Capture** — Accepts `POST`, `GET`, `PUT`, `PATCH`, `DELETE`, `HEAD`, and `OPTIONS`, capturing the exact raw body, parsed JSON, headers, query params, IP, content type, size, and timestamp.
- **Live WebSocket Streaming** — Requests appear instantly in the feed with smooth entry animations powered by Socket.io.
- **Zero-Config Persistence** — Stored locally in SQLite (`./data/hooklens.db`) using `better-sqlite3` with WAL mode.
- **High-Craft Dark Inspector** — Collapsible, syntax-highlighted JSON tree viewer with Raw toggle, copyable Headers & Query Params tables, **Copy as cURL**, **Export JSON**, search & HTTP method filters, and `↑` / `↓` keyboard navigation.
- **Built-in Request Replay** — Edit method, headers, target URL, and JSON body, then forward requests via native `fetch` with latency (`ms`), status badge, response headers, and formatted response body.
- **Modular Test Templates** — Dynamically loads mock payloads from `/templates` (ships with **Razorpay**, **Stripe**, and **GitHub**).

## 2-Minute Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/ravigodhani/hooklens.git
cd hooklens

# 2. Install dependencies for root, server, and client
npm install

# 3. Start both backend (http://localhost:4000) and frontend (http://localhost:5173)
npm run dev
```

Open **http://localhost:5173**, click **Send Test Webhook**, or send a request directly:

```bash
curl -X POST "http://localhost:4000/hook/<your-session-id>" \
  -H "Content-Type: application/json" \
  -d '{"event": "order.created", "orderId": "ord_12345"}'
```

## Run with Docker Compose

With Docker and Docker Compose installed, use the repository's production build:

```bash
docker compose up --build -d --wait
```

Open **http://127.0.0.1:4000**. The frontend, API, and WebSocket server all use the same port. If port 4000 is already taken, run `HOOKLENS_PORT=8080 docker compose up --build -d --wait` instead and open port 8080.

The container runs as a non-root user and stores SQLite files in the named `hooklens-data` volume. `docker compose down` stops the app without deleting captured requests; use `docker compose down -v` only if you intend to erase the data.

HookLens is intended for local development, not public hosting. Compose publishes only to loopback. Do not expose the port publicly: captured requests can contain sensitive headers and payloads, and the app has no authentication.

To smoke-test the built UI, health endpoint, templates, and webhook capture, run the following on a development-only stack (it creates a synthetic test session). The second invocation verifies that the request survives a stop and recreate:

```bash
session=$(docker compose exec -T hooklens node --input-type=module - < scripts/smoke-production.mjs)
docker compose down
docker compose up -d --wait
docker compose exec -T hooklens node --input-type=module - http://127.0.0.1:4000 "$session" < scripts/smoke-production.mjs
```

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts backend (`:4000`) and frontend (`:5173`) concurrently |
| `npm run dev:server` | Starts only the Express + Socket.io backend |
| `npm run dev:client` | Starts only the Vite React frontend |
| `npm run build` | Type-checks and builds both `/server` and `/client` |
| `npm run typecheck` | Runs TypeScript checks across both workspaces |
| `npm start` | Starts the compiled backend server (`server/dist/index.js`) |

## Project Structure

```text
hooklens/
├── package.json              # npm workspaces + concurrently dev script
├── templates/                # Modular JSON mock webhook payloads
│   ├── github.json
│   ├── razorpay.json
│   └── stripe.json
├── server/                   # Node.js + Express + Socket.io + better-sqlite3
│   └── src/
│       ├── index.ts          # Server bootstrap & Socket.io rooms
│       ├── config.ts         # Env & path configuration
│       ├── db.ts             # SQLite schema & query helpers
│       ├── templates.ts      # Dynamic loader for /templates/*.json
│       ├── utils.ts          # Body parsing, IP, event detection, URL checks
│       └── routes/
│           ├── hook.ts       # ALL /hook/:sessionId
│           ├── sessions.ts   # Session & request CRUD endpoints
│           ├── replay.ts     # POST /api/requests/:id/replay
│           └── templates.ts  # GET /api/templates
└── client/                   # React + Vite + TypeScript + Tailwind CSS
    └── src/
        ├── App.tsx
        ├── api.ts
        ├── hooks/useSocket.ts
        ├── utils/            # Formatting & cURL generator
        └── components/       # Header, RequestList, Inspector, JsonViewer, ReplayPanel
```

## Adding a New Mock Webhook Template

Contributors can add new templates **without modifying any code**. Just drop a `.json` file inside `/templates`:

```json
{
  "name": "Shopify Order Created",
  "provider": "Shopify",
  "event": "orders/create",
  "description": "Simulates a new storefront order event from Shopify.",
  "method": "POST",
  "headers": {
    "Content-Type": "application/json",
    "X-Shopify-Topic": "orders/create"
  },
  "body": {
    "id": 820982911946154508,
    "email": "customer@example.com",
    "total_price": "129.00",
    "currency": "USD"
  }
}
```

Refresh the UI (or open the **Send Test Webhook** dropdown) and your new template appears automatically via `GET /api/templates`.

## API Reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/sessions` | Create a new session and get its `/hook/:sessionId` URL |
| `GET` | `/api/sessions/:sessionId/requests` | List captured requests (supports `?method=` and `?search=`) |
| `DELETE` | `/api/sessions/:sessionId/requests` | Clear all captured requests in a session |
| `DELETE` | `/api/requests/:id` | Delete a single captured request |
| `ALL` | `/hook/:sessionId` | Capture any incoming HTTP webhook and broadcast live |
| `POST` | `/api/requests/:id/replay` | Replay/forward a captured request to a `targetUrl` |
| `GET` | `/api/templates` | List all JSON webhook templates inside `/templates` |
| `GET` | `/api/health` | Service health check |

## License

MIT © [HookLens Contributors](./LICENSE)
