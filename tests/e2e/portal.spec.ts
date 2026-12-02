import { test, expect } from "@playwright/test";

test("dashboard loads with summary stats", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("PeopleOps | Employee Management");
  await expect(page.locator("#pageTitle")).toHaveText("Dashboard");
  await expect(page.locator("#dashboardView")).toBeVisible();
  await expect(page.locator("#dashboardLoading")).toBeHidden();
  await expect(page.locator("#statsGrid")).not.toBeEmpty();
});

test("employees view lists employees and filters by search", async ({ page }) => {
  await page.goto("/");
  await page.locator('.nav-item[data-view="employees"]').click();

  await expect(page.locator("#pageTitle")).toHaveText("Employees");
  await expect(page.locator("#employeesView")).toBeVisible();

  const rows = page.locator("#employeeTableBody tr");
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(0);

  await page.locator("#searchInput").fill("zzz-no-such-employee");
  await expect(page.locator("#emptyState")).toBeVisible();
  await expect(rows).toHaveCount(0);
});
