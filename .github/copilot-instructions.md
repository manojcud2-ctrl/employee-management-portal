# Copilot instructions

## Repository overview

- This is an Employee Management Portal using Node.js, Express, vanilla HTML/CSS/JavaScript, Playwright, and CSV storage.
- Keep changes small and focused. Preserve existing behavior unless the request explicitly changes it.
- Read the relevant implementation and tests before editing. Follow existing naming, module boundaries, and response formats.

## Architecture and conventions

- Application entry point: `backend/server.js`
- Express routes: `backend/routes/`
- Business logic: `backend/services/`
- CSV and persistence access: `backend/repositories/`
- Request validation: `backend/validators/`
- Shared middleware: `backend/middleware/`
- Browser UI: `frontend/`
- End-to-end tests: `tests/e2e/`
- Workflow artifacts: `artifacts/{workflowId}/`
- QA agent definitions: `.github/agents/`
- QA contracts and workflow scripts: `.github/contracts/` and `scripts/`

Use CommonJS in `backend/` and TypeScript with Playwright conventions in `tests/e2e/`.

## Backend changes

- Keep HTTP concerns in routes, business rules in services, data access in repositories, and validation in validators.
- Preserve API response shapes and centralized error handling.
- Do not commit secrets or `.env` files.
- Treat CSV persistence and GitHub-backed CSV persistence as distinct implementations. Validate environment-variable behavior without logging credentials.
- Use Node.js 18 or newer syntax and APIs.

## Frontend changes

- Continue using vanilla JavaScript and existing DOM helpers in `frontend/`.
- Preserve responsive behavior and existing page structure.
- Make user-visible errors accessible and consistent with the existing UI.

## Testing and validation

- Install dependencies with `npm install` only when needed.
- Run Playwright tests with `npm run test:e2e`.
- The Playwright server uses port `3100` by default and is started automatically by `playwright.config.ts`.
- For a focused test, use `npx playwright test tests/e2e/portal.spec.ts --grep "<test name>"`.
- Run the smallest relevant test suite first, then expand if the change affects shared behavior.
- Do not weaken assertions or skip failing tests to make a suite pass.

## QA workflow requests

- When a request involves a QA workflow, EMP story, Jira story, test design, Playwright automation, test execution, code review, or QA sign-off, ask the QA Orchestrator to run it.
- At the start of a QA request, select or create workflow context; historical workflow context is not authorization.
- When an EMP story is supplied without a workflow ID, discover matching workflow folders and ask the user to choose among matches or start a new workflow. Never choose one automatically.
- Valid workflow IDs are `wf-` followed by `YYYYMMDDHHmmss` in UTC.
- Do not resume or continue a paused workflow unless the user explicitly directs it.
- Never overwrite a workflow whose story ID or artifacts conflict.
- Use `.github/agents/qa-orchestrator.agent.md`, `.github/hooks/qa-workflow.json`, `.github/contracts/`, and `scripts/workflow-state.js` as the authoritative workflow implementation.
- Use `ask_user` for workflow selection and every approval or clarification. Record exact answers and timestamps through the workflow scripts.
- Stage agents write their own artifacts; the orchestrator owns selection, dispatch, gates, state, and memory.
- Do not edit workflow state, stage artifacts, or memory files manually.

## Git and external actions

- Make surgical repository changes and do not modify unrelated files.
- Never commit credentials or sensitive information.
- Do not merge pull requests, close Jira issues, or perform Jira/GitHub writes unless the explicit task and repository workflow approve it.
- When automation changes require a branch or pull request, follow the workflow agent instructions rather than inferring an approval.
