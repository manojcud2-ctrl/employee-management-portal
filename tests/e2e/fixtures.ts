import { test as base, expect } from "@playwright/test";
import { DashboardPage } from "./pages/DashboardPage";
import { EmployeesPage } from "./pages/EmployeesPage";

type PortalFixtures = {
  dashboardPage: DashboardPage;
  employeesPage: EmployeesPage;
  unknownEmployeeQuery: string;
  employeeCounts: EmployeeCounts;
};

export type EmployeeCounts = {
  total: number;
  active: number;
  inactive: number;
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
  // Read-only oracle: counts derived from GET /api/employees ({ success, data: [...] }).
  employeeCounts: async ({ request }, use) => {
    const response = await request.get("/api/employees");
    if (!response.ok()) throw new Error(`GET /api/employees failed with status ${response.status()}`);
    const body = (await response.json()) as { success?: boolean; data?: { status?: string }[] };
    if (body.success !== true || !Array.isArray(body.data)) {
      throw new Error("Unexpected response envelope from GET /api/employees");
    }
    const employees = body.data;
    await use({
      total: employees.length,
      active: employees.filter((employee) => employee.status === "Active").length,
      inactive: employees.filter((employee) => employee.status === "Inactive").length,
    });
  },
});

export { expect };
