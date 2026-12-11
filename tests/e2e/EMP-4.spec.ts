import { test, expect } from "./fixtures";

test.describe("EMP-4 Introduce a Add Employee button in the dashboard", () => {
  test("EMP-19 Verify Add Employee button is displayed on the dashboard page", async ({ dashboardPage }) => {
    test.info().annotations.push(
      { type: "workflowId", description: "wf-20261211132332" },
      { type: "storyId", description: "EMP-4" },
      { type: "scenarioId", description: "EMP-4-TS-001" },
      { type: "qaseCaseId", description: "19" }
    );

    await test.step("Open the dashboard", async () => {
      await dashboardPage.open();
      await expect(dashboardPage.pageTitle).toHaveText("Dashboard");
      await expect(dashboardPage.view).toBeVisible();
    });

    await test.step("Verify the Add Employee button is visible with the expected label", async () => {
      await expect(dashboardPage.headerAddButton).toBeVisible();
      await expect(dashboardPage.headerAddButton).toContainText("Add Employee");
    });

    await test.step("Verify the Add Employee button sits at the top right of the dashboard header", async () => {
      await expect(dashboardPage.header).toBeVisible();
      const header = await dashboardPage.header.boundingBox();
      const button = await dashboardPage.headerAddButton.boundingBox();
      if (!header || !button) {
        throw new Error("Header or Add Employee button has no bounding box");
      }

      const headerRight = header.x + header.width;
      const headerMidX = header.x + header.width / 2;
      const buttonRight = button.x + button.width;

      expect(button.x, "button starts in the right half of the header").toBeGreaterThanOrEqual(headerMidX);
      expect(buttonRight, "button does not extend past the header's right edge").toBeLessThanOrEqual(headerRight);
      expect(button.y, "button top is within the header").toBeGreaterThanOrEqual(header.y);
      expect(button.y + button.height, "button bottom is within the header").toBeLessThanOrEqual(
        header.y + header.height
      );
    });
  });
});
