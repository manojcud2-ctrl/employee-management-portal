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

