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

GitHub Copilot agent activity, including the custom QA agents in `.github/agents`, is exported to Langfuse through Copilot's native OpenTelemetry support. The Employee Portal application itself (`backend/`) has no Langfuse instrumentation; spans such as `dashboard-get-stats` in Langfuse (environment `development`, last seen 2026-11-29) came from an earlier version of the app and are not produced by this code.

Langfuse maps the Copilot spans like this:

| Copilot span | Langfuse observation |
| --- | --- |
| `invoke_agent <agent name>` (top-level session and every subagent) | `AGENT` |
| `chat <model>` (one per LLM request) | `GENERATION` |
| `execute_tool <tool name>` | `TOOL` |

Subagent `invoke_agent` spans are parented to the calling agent's `execute_tool` span, so each custom agent run appears as an `AGENT` with its generations and tools nested under it.

### Two runtimes, two sets of settings

VS Code has two Copilot runtimes, and they are configured separately:

| Runtime | Configuration |
| --- | --- |
| Local harness / Copilot Chat extension | `github.copilot.chat.otel.*` settings (set in [.vscode/settings.json](.vscode/settings.json)) |
| Agent Host sessions and Copilot CLI (where custom agents run) | `COPILOT_OTEL_*` / `OTEL_*` environment variables, or the user-only `chat.agentHost.otel.*` settings |

The workspace settings only cover the extension, which exports flat `chat` spans (title summaries, inline completions, embeddings) without an `invoke_agent` parent. Agent runs only show up in Langfuse when the Agent Host or CLI process has the environment variables below. The Agent Host reads its environment at startup, so environment changes need a full VS Code restart (close every window) before the Agent Host is relaunched.

Set these Windows user environment variables. Take the keys from `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` in the workspace `.env` file, and never commit them:

```text
COPILOT_OTEL_ENABLED=true
COPILOT_OTEL_EXPORTER_TYPE=otlp-http
OTEL_EXPORTER_OTLP_ENDPOINT=https://cloud.langfuse.com/api/public/otel
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Bearer <LANGFUSE_SECRET_KEY>,langfuse-project-id=<PROJECT_ID>,x-langfuse-ingestion-version=4
OTEL_SERVICE_NAME=employee-portal-qa-agents
OTEL_RESOURCE_ATTRIBUTES=deployment.environment.name=development
```

`x-langfuse-ingestion-version=4` makes the data appear in real time. A Basic header (`Authorization=Basic <base64 of PUBLIC_KEY:SECRET_KEY>`) also works.

### Verify

1. Fully restart VS Code, then start a new Copilot Agent session or `copilot` CLI session.
2. In that session, check that the process inherited the configuration: `Get-ChildItem env: | Where-Object Name -like 'OTEL_*'`.
3. Run a QA workflow stage, then list agent and tool observations (the Langfuse variables come from `.env`):

```powershell
npx @langfuse/cli api observations list --type AGENT --from-start-time <ISO timestamp> --fields core,basic --json
npx @langfuse/cli api observations list --type TOOL --from-start-time <ISO timestamp> --fields core,basic --json
```

   You should see `invoke_agent <agent>` observations, each with `chat <model>` generations and `execute_tool` children sharing its trace ID. Without the restart, only root `chat` generations from `copilot-chat` appear.

### Flushing

The Copilot runtime owns the OpenTelemetry exporter, so there is no application code to flush. Spans are exported in batches; end CLI sessions normally (`/exit`) and let VS Code shut down cleanly instead of killing the process, otherwise the last batch can be lost.

### Content capture

Prompt content is disabled by default. This workspace enables it with `github.copilot.chat.otel.captureContent=true` (extension) and `OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT=true` (Agent Host and CLI), so prompts, responses, tool arguments, and tool results are stored in Langfuse. Set both to `false` if storing this data is not acceptable. Do not set `OTEL_INSTRUMENTATION_GENAI_CAPTURE_CONTENT=true`; that variable only accepts `NO_CONTENT`, `SPAN_ONLY`, `EVENT_ONLY`, or `SPAN_AND_EVENT`, and an invalid value disables capture.
