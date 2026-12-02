import { type Locator, type Page } from "@playwright/test";
import { BasePage } from "./BasePage";

export class EmployeesPage extends BasePage {
  readonly view: Locator;
  readonly searchInput: Locator;
  readonly rows: Locator;
  readonly emptyState: Locator;

  constructor(page: Page) {
    super(page);
    this.view = page.locator("#employeesView");
    this.searchInput = page.locator("#searchInput");
    this.rows = page.locator("#employeeTableBody tr");
    this.emptyState = page.locator("#emptyState");
  }

  async search(text: string): Promise<void> {
    await this.searchInput.fill(text);
  }
}
