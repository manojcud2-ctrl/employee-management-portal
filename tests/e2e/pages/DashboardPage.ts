import { type Locator, type Page } from "@playwright/test";
import { BasePage } from "./BasePage";

export class DashboardPage extends BasePage {
  readonly view: Locator;
  readonly loading: Locator;
  readonly statsGrid: Locator;

  constructor(page: Page) {
    super(page);
    this.view = page.locator("#dashboardView");
    this.loading = page.locator("#dashboardLoading");
    this.statsGrid = page.locator("#statsGrid");
  }
}
