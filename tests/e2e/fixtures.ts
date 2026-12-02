import { test as base, expect } from "@playwright/test";
import { DashboardPage } from "./pages/DashboardPage";
import { EmployeesPage } from "./pages/EmployeesPage";

type PortalFixtures = {
  dashboardPage: DashboardPage;
  employeesPage: EmployeesPage;
  unknownEmployeeQuery: string;
};

export const test = base.extend<PortalFixtures>({
  dashboardPage: async ({ page }, use) => {
    await use(new DashboardPage(page));
  },
  employeesPage: async ({ page }, use) => {
    await use(new EmployeesPage(page));
  },
  unknownEmployeeQuery: async ({}, use) => {
    await use("zzz-no-such-employee");
  },
});

export { expect };
