import { test as base, expect } from "@playwright/test";
import { DashboardPage } from "./pages/DashboardPage";
import { EmployeesPage } from "./pages/EmployeesPage";

/** Expected counts read from the employee store via GET /api/employees (read-only). */
export type EmployeeStore = {
  total: number;
  active: number;
  inactive: number;
};

type PortalFixtures = {
  dashboardPage: DashboardPage;
  employeesPage: EmployeesPage;
  unknownEmployeeQuery: string;
  employeeStore: EmployeeStore;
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
  employeeStore: async ({ request }, use) => {
    const response = await request.get("/api/employees");
    expect(response.ok(), `GET /api/employees returned HTTP ${response.status()}`).toBeTruthy();
    const body = (await response.json()) as { data: { status: string }[] };
    const employees = body.data;
    await use({
      total: employees.length,
      active: employees.filter((employee) => employee.status === "Active").length,
      inactive: employees.filter((employee) => employee.status === "Inactive").length,
    });
  },
});

export { expect };
