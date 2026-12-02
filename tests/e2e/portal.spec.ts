import { test, expect, type EmployeeStore } from "./fixtures";
import type { DashboardPage } from "./pages/DashboardPage";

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

const TOTAL_LABEL = "Total Employees";
const ACTIVE_LABEL = "Active Employees";
const INACTIVE_LABEL = "Inactive Employees";

function addTraceability(qaseCaseId: number): void {
  test.info().annotations.push(
    { type: "workflowId", description: "wf-12345" },
    { type: "storyId", description: "EMP-1" },
    { type: "scenarioId", description: "EMP-1-TS-001" },
    { type: "qaseCaseId", description: String(qaseCaseId) }
  );
}

async function openDashboard(dashboardPage: DashboardPage): Promise<void> {
  await dashboardPage.open();
  await expect(dashboardPage.view).toBeVisible();
  await expect(dashboardPage.loading).toBeHidden();
  await expect(dashboardPage.statsGrid).not.toBeEmpty();
}

function expectDataPrecondition(store: EmployeeStore): void {
  expect(
    store.active,
    "Precondition failed: the employee data store needs at least one Active employee. Seed data is not modified by these tests."
  ).toBeGreaterThan(0);
  expect(
    store.inactive,
    "Precondition failed: the employee data store needs at least one Inactive employee. Seed data is not modified by these tests."
  ).toBeGreaterThan(0);
}

test.describe("EMP-1 User should be able to employee summary in the dashboard", () => {
  test("EMP-5 Verify total employee count", async ({ dashboardPage, employeeStore }) => {
    addTraceability(5);

    await test.step("Verify the employee data store precondition", async () => {
      expectDataPrecondition(employeeStore);
    });

    await test.step("Open the dashboard", async () => {
      await openDashboard(dashboardPage);
    });

    await test.step(`Compare the displayed total with ${employeeStore.total} employee records in the data store`, async () => {
      expect(await dashboardPage.readStatValue(TOTAL_LABEL)).toBe(employeeStore.total);
    });
  });

  test("EMP-6 Verify active employee count", async ({ dashboardPage, employeeStore }) => {
    addTraceability(6);

    await test.step("Verify the employee data store precondition", async () => {
      expectDataPrecondition(employeeStore);
    });

    await test.step("Open the dashboard", async () => {
      await openDashboard(dashboardPage);
    });

    await test.step(`Compare the displayed active count with ${employeeStore.active} Active employee records`, async () => {
      expect(await dashboardPage.readStatValue(ACTIVE_LABEL)).toBe(employeeStore.active);
    });
  });

  test("EMP-7 Verify inactive employee count", async ({ dashboardPage, employeeStore }) => {
    addTraceability(7);

    await test.step("Verify the employee data store precondition", async () => {
      expectDataPrecondition(employeeStore);
    });

    await test.step("Open the dashboard", async () => {
      await openDashboard(dashboardPage);
    });

    await test.step(`Compare the displayed inactive count with ${employeeStore.inactive} Inactive employee records`, async () => {
      expect(await dashboardPage.readStatValue(INACTIVE_LABEL)).toBe(employeeStore.inactive);
    });
  });

  test("EMP-8 Verify active and inactive counts account for all employees", async ({ dashboardPage, employeeStore }) => {
    addTraceability(8);

    await test.step("Verify the employee data store precondition", async () => {
      expectDataPrecondition(employeeStore);
    });

    await test.step("Open the dashboard", async () => {
      await openDashboard(dashboardPage);
    });

    const displayed = await test.step("Verify the total, active, and inactive counts are displayed as whole numbers", async () => {
      const counts = {
        total: await dashboardPage.readStatValue(TOTAL_LABEL),
        active: await dashboardPage.readStatValue(ACTIVE_LABEL),
        inactive: await dashboardPage.readStatValue(INACTIVE_LABEL),
      };
      // readStatValue returns NaN for non-numeric text; NaN must not pass a sum check.
      expect(Number.isInteger(counts.total), "Displayed total is not a whole number").toBe(true);
      expect(Number.isInteger(counts.active), "Displayed active count is not a whole number").toBe(true);
      expect(Number.isInteger(counts.inactive), "Displayed inactive count is not a whole number").toBe(true);
      return counts;
    });

    await test.step("Verify the displayed active and inactive counts sum to the displayed total", async () => {
      expect(displayed.active + displayed.inactive).toBe(displayed.total);
    });
  });

  test("EMP-11 Verify employee summary is displayed on the dashboard", async ({ dashboardPage }) => {
    addTraceability(11);

    await test.step("Open the dashboard", async () => {
      await openDashboard(dashboardPage);
    });

    await test.step("Verify the total, active, and inactive summary cards are displayed", async () => {
      await expect(dashboardPage.statLabel(TOTAL_LABEL)).toBeVisible();
      await expect(dashboardPage.statLabel(ACTIVE_LABEL)).toBeVisible();
      await expect(dashboardPage.statLabel(INACTIVE_LABEL)).toBeVisible();
    });
  });
});

