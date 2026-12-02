import { type Locator, type Page } from "@playwright/test";
import { BasePage } from "./BasePage";

export const SUMMARY_LABELS = ["Total Employees", "Active Employees", "Inactive Employees"] as const;
export type SummaryLabel = (typeof SUMMARY_LABELS)[number];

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

  /** Summary label text as rendered inside a stat card (exact, case-sensitive match). */
  statLabel(label: SummaryLabel): Locator {
    return this.statsGrid.getByText(label, { exact: true });
  }

  /** The stat card whose label matches exactly. "Active Employees" does not match "Inactive Employees". */
  statCard(label: SummaryLabel): Locator {
    return this.statsGrid
      .locator(".stat-card")
      .filter({ has: this.page.getByText(label, { exact: true }) });
  }

  /** The numeric value shown in the stat card with the given label. */
  statValue(label: SummaryLabel): Locator {
    return this.statCard(label).locator(".stat-value");
  }

  /** Waits for the stat value to be visible and returns it as a number. */
  async readStatValue(label: SummaryLabel): Promise<number> {
    const value = this.statValue(label);
    await value.waitFor({ state: "visible" });
    return Number((await value.textContent())?.trim());
  }
}
