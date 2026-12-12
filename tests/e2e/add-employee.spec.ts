import { test, expect } from "./fixtures";

const workflowId = "wf-20261212105030";
const storyId = "EMP-4";
const scenarioId = "EMP-4-TS-001";

test.describe("EMP-4 Add Employee button on the dashboard", () => {
  test("EMP-20 Verify Add Employee button is displayed with the correct label", async ({
    dashboardPage,
  }) => {
    test.info().annotations.push(
      { type: "workflowId", description: workflowId },
      { type: "storyId", description: storyId },
      { type: "scenarioId", description: scenarioId },
      { type: "qaseCaseId", description: "20" },
    );

    await test.step("Open the dashboard", async () => {
      await dashboardPage.open();
      await expect(dashboardPage.view).toBeVisible();
    });

    await test.step("Verify the Add Employee button is displayed with the label", async () => {
      await expect(dashboardPage.addEmployeeButton).toBeVisible();
      await expect(dashboardPage.addEmployeeButton).toContainText("Add Employee");
    });
  });

  test("EMP-21 Verify Add Employee button is placed at the top right of the dashboard header", async ({
    dashboardPage,
  }) => {
    test.info().annotations.push(
      { type: "workflowId", description: workflowId },
      { type: "storyId", description: storyId },
      { type: "scenarioId", description: scenarioId },
      { type: "qaseCaseId", description: "21" },
    );

    await test.step("Open the dashboard with the header visible", async () => {
      await dashboardPage.open();
      await expect(dashboardPage.header).toBeVisible();
      await expect(dashboardPage.addEmployeeButton).toBeVisible();
    });

    await test.step("Verify the button is in the top right area of the header", async () => {
      const header = await dashboardPage.header.boundingBox();
      const button = await dashboardPage.addEmployeeButton.boundingBox();
      expect(header, "header has a bounding box").not.toBeNull();
      expect(button, "button has a bounding box").not.toBeNull();
      if (!header || !button) return;

      const buttonCenterX = button.x + button.width / 2;
      const headerCenterX = header.x + header.width / 2;

      expect(buttonCenterX, "button is in the right half of the header").toBeGreaterThan(headerCenterX);
      expect(button.y, "button starts within the header").toBeGreaterThanOrEqual(header.y);
      expect(button.y + button.height, "button ends within the header").toBeLessThanOrEqual(
        header.y + header.height,
      );
    });
  });
});
