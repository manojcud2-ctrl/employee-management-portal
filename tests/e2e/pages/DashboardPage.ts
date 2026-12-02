import { type Locator, type Page } from "@playwright/test";
import { BasePage } from "./BasePage";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export class DashboardPage extends BasePage {
  readonly view: Locator;
  readonly loading: Locator;
  readonly statsGrid: Locator;
  readonly statCards: Locator;

  constructor(page: Page) {
    super(page);
    this.view = page.locator("#dashboardView");
    this.loading = page.locator("#dashboardLoading");
    this.statsGrid = page.locator("#statsGrid");
    this.statCards = this.statsGrid.locator(".stat-card");
  }

  /** Stat label whose full text equals `label` (anchored, so "Active Employees" never matches "Inactive Employees"). */
  statLabel(label: string): Locator {
    return this.statsGrid
      .locator(".stat-label")
      .filter({ hasText: new RegExp(`^${escapeRegExp(label)}$`) });
  }

  /** The .stat-value sitting beside the stat label with the given exact text. */
  statValue(label: string): Locator {
    return this.statLabel(label).locator("xpath=..").locator(".stat-value");
  }

  /** Reads a stat as an integer; returns NaN when the displayed text is not a whole number. */
  async readStatValue(label: string): Promise<number> {
    const value = this.statValue(label);
    await value.waitFor({ state: "visible" });
    const text = ((await value.textContent()) ?? "").trim();
    return /^\d+$/.test(text) ? Number(text) : NaN;
  }
}
