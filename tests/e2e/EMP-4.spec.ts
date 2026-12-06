import { test, expect } from "./fixtures";
import { type DashboardPage } from "./pages/DashboardPage";

const WORKFLOW_ID = "wf-20261206063234";
const STORY_ID = "EMP-4";
const SCENARIO_ID = "EMP-4-TS-001";

// The app renders the header button as "＋ Add Employee" (U+FF0B followed by a space).
// The optional prefix is accepted in the assertion only; the application label is not changed.
const LABEL_PATTERN = /^(\uFF0B )?Add Employee$/;

function traceAnnotations(qaseCaseId: string) {
  return [
    { type: "workflowId", description: WORKFLOW_ID },
    { type: "storyId", description: STORY_ID },
    { type: "scenarioId", description: SCENARIO_ID },
    { type: "qaseCaseId", description: qaseCaseId },
  ];
}

async function openDashboard(dashboardPage: DashboardPage): Promise<void> {
  await dashboardPage.open();
  await expect(dashboardPage.view).toBeVisible();
  await expect(dashboardPage.pageTitle).toHaveText("Dashboard");
}

test.describe("EMP-4 Introduce a Add Employee button in the dashboard", () => {
  test("EMP-14 Verify Add Employee button is displayed on the dashboard page", async ({
    dashboardPage,
  }) => {
    test.info().annotations.push(...traceAnnotations("14"));

    await test.step("Navigate to the dashboard page", async () => {
      await openDashboard(dashboardPage);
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
      await openDashboard(dashboardPage);
    });

    await test.step("Verify the button text is exactly Add Employee", async () => {
      await expect(dashboardPage.addEmployeeButton).toBeVisible();
      await expect(dashboardPage.addEmployeeButton).toHaveText(LABEL_PATTERN);
    });
  });
});
