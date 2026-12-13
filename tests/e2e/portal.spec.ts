import { test, expect } from "./fixtures";

test.describe("EMP-2 Implement employee dashboard", () => {
  test("EMP-9 Verify employee dashboard page title", async ({ dashboardPage, page }) => {
    await test.step("Open the portal root", async () => {
      await dashboardPage.open();
    });

    await test.step("Verify page title and heading", async () => {
      await expect(page).toHaveTitle("PeopleOps | Employee Management");
      await expect(dashboardPage.pageTitle).toHaveText("Dashboard");
    });

    await test.step("Verify the dashboard has loaded its stats", async () => {
      await expect(dashboardPage.view).toBeVisible();
      await expect(dashboardPage.loading).toBeHidden();
      await expect(dashboardPage.statsGrid).not.toBeEmpty();
    });
  });
});

test.describe("EMP-3 Implement employee search", () => {
  test("EMP-10 Verify lists employees and shows empty state for an unknown search", async ({
    employeesPage,
    unknownEmployeeQuery,
  }) => {
    await test.step("Open the portal and navigate to Employees", async () => {
      await employeesPage.open();
      await employeesPage.navigateTo("employees");
      await expect(employeesPage.pageTitle).toHaveText("Employees");
      await expect(employeesPage.view).toBeVisible();
    });

    await test.step("Verify the employee table has rows", async () => {
      await expect(employeesPage.rows.first()).toBeVisible();
      expect(await employeesPage.rows.count()).toBeGreaterThan(0);
    });

    await test.step(`Search for "${unknownEmployeeQuery}" and verify no results`, async () => {
      await employeesPage.search(unknownEmployeeQuery);
      await expect(employeesPage.emptyState).toBeVisible();
      await expect(employeesPage.rows).toHaveCount(0);
    });
  });
});

test.describe("EMP-1 User should be able to employee summary in the dashboard", () => {
  test("EMP-12 Verify dashboard shows the three summary count labels", async ({ dashboardPage }) => {
    test.info().annotations.push(
      { type: "workflowId", description: "wf-20261202125447" },
      { type: "storyId", description: "EMP-1" },
      { type: "qaseCaseId", description: "12" }
    );

    await test.step("Open the dashboard", async () => {
      await dashboardPage.open();
      await expect(dashboardPage.loading).toBeHidden();
      await expect(dashboardPage.statsGrid).toBeVisible();
    });

    await test.step("Verify the summary count labels are displayed exactly and each has a numeric count", async () => {
      const labels = ["Total Employees", "Active Employees", "Inactive Employees"] as const;
      for (const label of labels) {
        await expect(dashboardPage.statLabel(label)).toBeVisible();
        await expect(dashboardPage.statValue(label)).toBeVisible();
        await expect(dashboardPage.statLabel(label)).toHaveText(label);
        await expect(dashboardPage.statValue(label)).toHaveText(/^\d+$/);
      }
    });
  });
});

test.describe("EMP-4 Introduce a Add Employee button in the dashboard", () => {
  test("EMP-2 Verify the Add Employee button is present on the dashboard", async ({ dashboardPage }) => {
    test.info().annotations.push(
      { type: "workflowId", description: "wf-20261213173600" },
      { type: "storyId", description: "EMP-4" },
      { type: "scenarioId", description: "EMP-4-TS-001" },
      { type: "qaseCaseId", description: "2" }
    );

    await test.step("Open the dashboard", async () => {
      await dashboardPage.open();
      await expect(dashboardPage.view).toBeVisible();
    });

    await test.step("Verify the Add Employee button is present", async () => {
      await expect(dashboardPage.addEmployeeButton).toBeVisible();
      await expect(dashboardPage.addEmployeeButton).toContainText("Add Employee");
    });
  });
});
