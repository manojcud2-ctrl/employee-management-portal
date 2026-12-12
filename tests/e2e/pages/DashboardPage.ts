import { type Locator, type Page } from "@playwright/test";
import { BasePage } from "./BasePage";

export type StatLabel = "Total Employees" | "Active Employees" | "Inactive Employees";

export class DashboardPage extends BasePage {
  readonly view: Locator;
  readonly loading: Locator;
  readonly statsGrid: Locator;
  readonly statCards: Locator;
  readonly header: Locator;
  readonly addEmployeeButton: Locator;

  constructor(page: Page) {
    super(page);
    this.view = page.locator("#dashboardView");
    this.loading = page.locator("#dashboardLoading");
    this.statsGrid = page.locator("#statsGrid");
    this.statCards = page.locator("#statsGrid .stat-card");
    this.header = page.locator("header.topbar");
    this.addEmployeeButton = page.locator("#headerAddButton");
  }

  /** Returns the stat card whose '.stat-label' text exactly equals the given label. */
  statCard(label: StatLabel): Locator {
    return this.statCards.filter({
      has: this.page.locator(".stat-label", { hasText: new RegExp(`^${label}$`) }),
    });
  }

  /** Returns the '.stat-label' element within the card for the given label. */
  statLabel(label: StatLabel): Locator {
    return this.statCard(label).locator(".stat-label");
  }

  /** Returns the '.stat-value' element (the count) within the card for the given label. */
  statValue(label: StatLabel): Locator {
    return this.statCard(label).locator(".stat-value");
  }
}
