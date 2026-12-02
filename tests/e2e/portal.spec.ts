import { test, expect } from "./fixtures";
import { SUMMARY_LABELS } from "./pages/DashboardPage";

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
  test("EMP-11 Verify employee summary is displayed on the dashboard", async ({ dashboardPage }) => {
    test.info().annotations.push(
      { type: "workflowId", description: "wf-20261202090506" },
      { type: "storyId", description: "EMP-1" },
      { type: "scenarioId", description: "EMP-1-TS-001" },
      { type: "qaseCaseId", description: "11" }
    );

    await test.step("Open the dashboard", async () => {
      await dashboardPage.open();
      await expect(dashboardPage.view).toBeVisible();
      await expect(dashboardPage.loading).toBeHidden();
    });

    await test.step("Verify the employee summary cards are displayed with their labels", async () => {
      for (const label of SUMMARY_LABELS) {
        await expect(dashboardPage.statCard(label)).toBeVisible();
        await expect(dashboardPage.statLabel(label)).toBeVisible();
      }
    });
  });

  test("EMP-5 Verify total employee count", async ({ dashboardPage, employeeCounts }) => {
    test.info().annotations.push(
      { type: "workflowId", description: "wf-20261202090506" },
      { type: "storyId", description: "EMP-1" },
      { type: "scenarioId", description: "EMP-1-TS-001" },
      { type: "qaseCaseId", description: "5" }
    );

    await test.step("Confirm the data store has Active and Inactive employees", async () => {
      expect(employeeCounts.active).toBeGreaterThan(0);
      expect(employeeCounts.inactive).toBeGreaterThan(0);
    });

    await test.step("Open the dashboard", async () => {
      await dashboardPage.open();
      await expect(dashboardPage.view).toBeVisible();
      await expect(dashboardPage.loading).toBeHidden();
    });

    await test.step(`Verify the displayed total equals ${employeeCounts.total} employee records`, async () => {
      await expect(dashboardPage.statValue("Total Employees")).toHaveText(String(employeeCounts.total));
    });
  });

  test("EMP-6 Verify active employee count", async ({ dashboardPage, employeeCounts }) => {
    test.info().annotations.push(
      { type: "workflowId", description: "wf-20261202090506" },
      { type: "storyId", description: "EMP-1" },
      { type: "scenarioId", description: "EMP-1-TS-001" },
      { type: "qaseCaseId", description: "6" }
    );

    await test.step("Confirm the data store has Active and Inactive employees", async () => {
      expect(employeeCounts.active).toBeGreaterThan(0);
      expect(employeeCounts.inactive).toBeGreaterThan(0);
    });

    await test.step("Open the dashboard", async () => {
      await dashboardPage.open();
      await expect(dashboardPage.view).toBeVisible();
      await expect(dashboardPage.loading).toBeHidden();
    });

    await test.step(`Verify the displayed active count equals ${employeeCounts.active} Active records`, async () => {
      await expect(dashboardPage.statValue("Active Employees")).toHaveText(String(employeeCounts.active));
    });
  });

  test("EMP-7 Verify inactive employee count", async ({ dashboardPage, employeeCounts }) => {
    test.info().annotations.push(
      { type: "workflowId", description: "wf-20261202090506" },
      { type: "storyId", description: "EMP-1" },
      { type: "scenarioId", description: "EMP-1-TS-001" },
      { type: "qaseCaseId", description: "7" }
    );

    await test.step("Confirm the data store has Active and Inactive employees", async () => {
      expect(employeeCounts.active).toBeGreaterThan(0);
      expect(employeeCounts.inactive).toBeGreaterThan(0);
    });

    await test.step("Open the dashboard", async () => {
      await dashboardPage.open();
      await expect(dashboardPage.view).toBeVisible();
      await expect(dashboardPage.loading).toBeHidden();
    });

    await test.step(`Verify the displayed inactive count equals ${employeeCounts.inactive} Inactive records`, async () => {
      await expect(dashboardPage.statValue("Inactive Employees")).toHaveText(String(employeeCounts.inactive));
    });
  });

  test("EMP-8 Verify active and inactive counts account for all employees", async ({ dashboardPage, employeeCounts }) => {
    test.info().annotations.push(
      { type: "workflowId", description: "wf-20261202090506" },
      { type: "storyId", description: "EMP-1" },
      { type: "scenarioId", description: "EMP-1-TS-001" },
      { type: "qaseCaseId", description: "8" }
    );

    await test.step("Confirm the data store has Active and Inactive employees", async () => {
      expect(employeeCounts.active).toBeGreaterThan(0);
      expect(employeeCounts.inactive).toBeGreaterThan(0);
    });

    await test.step("Open the dashboard and verify total, active, and inactive counts are displayed", async () => {
      await dashboardPage.open();
      await expect(dashboardPage.view).toBeVisible();
      await expect(dashboardPage.loading).toBeHidden();
      await expect(dashboardPage.statValue("Total Employees")).toHaveText(/^\d+$/);
      await expect(dashboardPage.statValue("Active Employees")).toHaveText(/^\d+$/);
      await expect(dashboardPage.statValue("Inactive Employees")).toHaveText(/^\d+$/);
    });

    await test.step("Verify the displayed active and inactive counts sum to the displayed total", async () => {
      const total = await dashboardPage.readStatValue("Total Employees");
      const active = await dashboardPage.readStatValue("Active Employees");
      const inactive = await dashboardPage.readStatValue("Inactive Employees");
      expect(active + inactive).toBe(total);
    });
  });
});


