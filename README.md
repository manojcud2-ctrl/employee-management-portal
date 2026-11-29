# Employee Management Portal

A lightweight, responsive employee management application built with HTML, CSS, vanilla JavaScript, Node.js, Express, and CSV storage.

## Features

- Dashboard with employee and department summaries
- Responsive employee directory
- Add, view, edit, and delete employee records
- Search by employee ID, name, or email
- Department, designation, and status filters
- Local CSV persistence and optional GitHub CSV persistence
- Server-authoritative validation and centralized error responses

## Local setup

Requirements: Node.js 18 or newer.

```bash
npm install
npm start
```

Open `http://localhost:3000`.

For development with automatic Node restarts:

```bash
npm run dev
```

The default environment uses:

```text
STORAGE_TYPE=local
DATA_FILE=data/employees.csv
```

Copy `.env.example` to `.env` if you need to override environment values. Node.js does not load `.env` automatically; provide variables through your shell or process manager.

## GitHub CSV persistence

Set `STORAGE_TYPE=github` and configure these Render environment variables:

- `GITHUB_TOKEN`: fine-grained or classic GitHub token with contents write access
- `GITHUB_OWNER`: repository owner
- `GITHUB_REPO`: repository name
- `GITHUB_BRANCH`: branch containing the CSV, usually `main`
- `GITHUB_CSV_PATH`: CSV path, usually `data/employees.csv`

The GitHub implementation reads the latest file SHA before updating, so GitHub rejects stale/conflicting updates rather than silently overwriting a changed file. The user sees a service error and can retry.

## Render deployment

1. Push this repository to GitHub.
2. In Render, create a **Web Service** from the repository.
3. Select **Docker** as the runtime.
4. Render will use the repository's `Dockerfile`; leave the Docker build and start commands blank.
5. Set the port to `3000`, unless your Render service supplies `PORT` automatically.
6. Add the environment variables above to Render.
7. Set `STORAGE_TYPE=github` for persistent hosted storage.
8. In Render, copy the **Deploy Hook** URL.
9. In GitHub, open **Settings > Secrets and variables > Actions** and add `RENDER_DEPLOY_HOOK_URL`.
10. Push to `main` or run the **Build and deploy** workflow manually.
11. Verify `/api/health`, `/api/employees`, and the frontend URL.

`RENDER_DEPLOY_HOOK_URL` is the only GitHub Actions secret used by the workflow. Store the application runtime variables (`STORAGE_TYPE`, `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`, and `GITHUB_CSV_PATH`) in Render environment settings. GitHub Actions secrets are not available to the running Render application unless the deploy pipeline or Render API explicitly forwards them.

Render provides HTTPS automatically. Its free tier may spin down after inactivity, causing a startup delay on the next request and temporarily delaying the first load.

Do not commit `.env` or GitHub credentials.

## Documentation

- [Application overview](docs/application-overview.md)
- [Business rules](docs/business-rules.md)
- [API documentation](docs/api-documentation.md)

## GitHub Copilot tracing with Langfuse

GitHub Copilot agent activity can be exported directly to Langfuse using Copilot's native OpenTelemetry support. This does not instrument the Employee Portal HTTP APIs.

Workspace VS Code settings enable Copilot tracing and point it to:

```text
https://cloud.langfuse.com/api/public/otel
```

The OTLP Basic Auth header is configured in Windows user environment variables from `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` in the workspace `.env` file. The secret and public keys must never be committed.

After configuration:

1. Fully restart VS Code so it receives `OTEL_EXPORTER_OTLP_HEADERS`.
2. Start a new Copilot Chat or Agent session.
3. Open the Langfuse project and inspect Traces, Sessions, Generations, and Tool observations.

Prompt content is disabled by default. To capture prompts, responses, and tool arguments, explicitly set:

```text
github.copilot.chat.otel.captureContent=true
OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT=true
```

Only enable content capture when storing this data in Langfuse is acceptable.

For Copilot CLI, set:

```text
COPILOT_OTEL_ENABLED=true
OTEL_EXPORTER_OTLP_ENDPOINT=https://cloud.langfuse.com/api/public/otel
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic <PUBLIC_KEY:SECRET_KEY_BASE64>,x-langfuse-ingestion-version=4
OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT=false
COPILOT_OTEL_EXPORTER_TYPE=otlp-http
```
