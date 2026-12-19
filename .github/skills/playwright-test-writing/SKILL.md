---
name: playwright-test-writing
description: >-
  Write and run Playwright end-to-end tests for the employee management portal using TypeScript. Use when asked to add, update, or refactor Playwright tests, page objects, or fixtures, or to trace a test to a Jira story or approved test case.
---

# Writing Playwright tests (employee-management-portal)

## Layout
- `playwright.config.ts`: Chromium only. Starts `node backend/server.js` on port 3100 (`E2E_PORT` overrides). Set `E2E_BASE_URL` to run against a hosted app instead; the local webServer is then skipped.
- `tests/e2e/fixtures.ts`: extends `test` with page-object fixtures (`dashboardPage`, `employeesPage`) and test data (`unknownEmployeeQuery`). Specs import `test` and `expect` from here, not from `@playwright/test`.
- `tests/e2e/pages/`: page objects. `BasePage` holds the shared title, `open()`, and `navigateTo(view)`. Feature pages (`DashboardPage`, `EmployeesPage`) extend it.
- `tests/e2e/*.spec.ts`: specs. Assertions live here, not in page objects.

## Conventions
- **Page objects** expose locators as readonly fields and actions as async methods (e.g. `search(text)`). Locators use stable element IDs or `data-*` attributes from `frontend/index.html`. Don't put `expect` calls in page objects.
- **Traceability**: `test.describe` is the Jira story (`"EMP-2 Implement employee dashboard"`). Each `test` title starts with its approved `testCaseId` (`"EMP-2-TS-001-TC-001 Verify employee dashboard page title"`). Also push these annotations inside each automated test, so reports can trace back to the workflow: `test.info().annotations.push({ type: 'workflowId', description: 'wf-12345' }, { type: 'storyId', description: 'EMP-3' }, { type: 'scenarioId', description: 'EMP-3-TS-001' }, { type: 'testCaseId', description: 'EMP-3-TS-001-TC-001' })`.
- **Reporting**: wrap logical phases in `await test.step("...", async () => { ... })` so the HTML report shows them. Put dynamic values in step names.
- **Assertions**: use web-first `expect(locator)` matchers (`toBeVisible`, `toHaveText`, `toHaveCount`), which auto-wait. Don't use `waitForTimeout` or manual sleeps. Never weaken an approved assertion to make a test pass.
- **Independence**: keep tests independent where practical.
- **Secrets**: don't hard-code credentials. Use the existing environment-variable conventions.
- **Navigation**: use relative URLs (`page.goto("/")`); `baseURL` comes from the config.
- Add a test only for new behavior; keep one test per test case ID.

## Workflow
1. Check `frontend/index.html` and `frontend/js/*.js` for the IDs and behavior you need.
2. Add or extend a page object, then the fixture if it's reused across specs.
3. Write the spec under the matching story `describe`.
4. Run `npm run test:e2e` (local) or prefix with `$env:E2E_BASE_URL='<url>'` to target a hosted app.
5. For a visible run, use `npx playwright test --headed --workers=1` or `--ui`.
6. Check the report with `npx playwright show-report` if a test fails.

Don't commit `test-results/`, `playwright-report/`, or `blob-report/` (already in `.gitignore`).
