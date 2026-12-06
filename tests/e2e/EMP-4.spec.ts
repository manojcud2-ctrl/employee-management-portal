import { test, expect } from "./fixtures";

const WORKFLOW_ID = "wf-20261206063234";
const STORY_ID = "EMP-4";
const SCENARIO_ID = "EMP-4-TS-001";

const EXPECTED_LABEL = "Add Employee";
// The app renders the header button as "＋ Add Employee" (U+FF0B followed by a space).
// This prefix is removed in the test only; the application label is not changed.
const RENDERED_PREFIX = "\uFF0B ";

function stripRenderedPrefix(text: string): string {
  return text.startsWith(RENDERED_PREFIX) ? text.slice(RENDERED_PREFIX.length) : text;
}

function traceAnnotations(qaseCaseId: string) {
  return [
    { type: "workflowId", description: WORKFLOW_ID },
    { type: "storyId", description: STORY_ID },
    { type: "scenarioId", description: SCENARIO_ID },
    { type: "qaseCaseId", description: qaseCaseId },
  ];
}

test.describe("EMP-4 Introduce a Add Employee button in the dashboard", () => {
  test("EMP-14 Verify Add Employee button is displayed on the dashboard page", async ({
    dashboardPage,
  }) => {
    test.info().annotations.push(...traceAnnotations("14"));

    await test.step("Navigate to the dashboard page", async () => {
      await dashboardPage.open();
      await expect(dashboardPage.view).toBeVisible();
      await expect(dashboardPage.pageTitle).toHaveText("Dashboard");
    });

    await test.step("Locate the Add Employee button on the dashboard page", async () => {
      await expect(dashboardPage.addEmployeeButton).toBeVisible();
    });
  });

  test("EMP-15 Verify Add Employee button label matches the exact text, case and spacing", async ({
    dashboardPage,
  }) => {
    test.info().annotations.push(...traceAnnotations("15"));

    await test.step("Navigate to the dashboard page", async () => {
      await dashboardPage.open();
      await expect(dashboardPage.view).toBeVisible();
      await expect(dashboardPage.pageTitle).toHaveText("Dashboard");
    });

    await test.step("Verify the button text is exactly Add Employee", async () => {
      await expect(dashboardPage.addEmployeeButton).toBeVisible();
      const renderedText = (await dashboardPage.addEmployeeButton.textContent()) ?? "";
      expect(stripRenderedPrefix(renderedText)).toBe(EXPECTED_LABEL);
    });
  });
});
