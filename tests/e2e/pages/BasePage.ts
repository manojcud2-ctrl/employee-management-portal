import { type Locator, type Page } from "@playwright/test";

export type ViewName = "dashboard" | "employees";

export class BasePage {
  readonly page: Page;
  readonly pageTitle: Locator;

  constructor(page: Page) {
    this.page = page;
    this.pageTitle = page.locator("#pageTitle");
  }

  async open(): Promise<void> {
    await this.page.goto("/");
  }

  navItem(view: ViewName): Locator {
    return this.page.locator(`.nav-item[data-view="${view}"]`);
  }

  async navigateTo(view: ViewName): Promise<void> {
    await this.navItem(view).click();
  }
}
