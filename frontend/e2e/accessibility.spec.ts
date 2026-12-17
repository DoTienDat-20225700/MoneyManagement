import type { Locator, Page } from "@playwright/test";
import { createRequire } from "node:module";
import type { AxeResults } from "axe-core";
import { test, expect } from "./fixtures";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

async function checkAccessibility(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
  await page.addScriptTag({ path: axePath });
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (options: unknown) => Promise<AxeResults> } }).axe;
    const results = await axe.run({
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    });
    return results.violations.map(rule => ({ id: rule.id, nodes: rule.nodes.map(node => ({ target: node.target, summary: node.failureSummary })) }));
  });
  expect(violations, page.url()).toEqual([]);
}

async function checkDialog(page: Page, opener: Locator, checkContent?: (dialog: Locator) => Promise<void>) {
  await opener.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // Paint the final colors before axe measures them through the MUI transition.
  await expect(dialog.locator("..")).toHaveCSS("opacity", "1");
  await expect.poll(() => dialog.evaluate(element => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return left >= -1 && top >= -1 && right <= window.innerWidth + 1 && bottom <= window.innerHeight + 1;
  })).toBe(true);
  await checkAccessibility(page);
  await checkContent?.(dialog);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
}

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

test("Kiểm tra accessibility cho các trang chính trên desktop", async ({ safePage }) => {
  test.setTimeout(90000);
  for (const route of ["/", "/transactions", "/transactions?tab=transfers", "/budgets", "/reports", "/saving-plans", "/debts", "/settings", "/settings?tab=wallets"]) {
    await test.step(route, async () => {
      await safePage.goto(route);
      await expect(safePage.getByRole("heading", { level: 1 })).toBeVisible();
      await checkAccessibility(safePage);
      if (route === "/") {
        await checkDialog(safePage, safePage.getByRole("button", { name: /^Nhập ho[áó] đơn$/i }));
        await checkDialog(safePage, button(safePage, "Thêm giao dịch"));
      }
      if (route === "/settings") {
        await checkDialog(safePage, button(safePage, "Khôi phục bản sao lưu"), async dialog => {
          const chooser = safePage.waitForEvent("filechooser");
          await dialog.getByRole("button", { name: "Tệp sao lưu JSON", exact: true }).press("Enter");
          await chooser;
        });
        await checkDialog(safePage, button(safePage, "Xóa tài khoản và dữ liệu"));
      }
      if (route === "/settings?tab=wallets") await checkDialog(safePage, button(safePage, "Thêm ví"));
      if (route === "/reports") {
        await safePage.getByRole("tab", { name: "Dự báo dòng tiền", exact: true }).click();
        const confidenceBands = button(safePage, "Dải tin cậy 95% (Fan Chart)");
        await expect(confidenceBands).toHaveAttribute("aria-pressed", "true");
        await confidenceBands.press("Space");
        await expect(confidenceBands).toHaveAttribute("aria-pressed", "false");
        await confidenceBands.press("Enter");
        await expect(confidenceBands).toHaveAttribute("aria-pressed", "true");
        await checkAccessibility(safePage);
      }
    });
  }
});

for (const width of [320, 390]) {
  test.describe(`Khả năng tiếp cận ở ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true, reducedMotion: "reduce" });

    test("Đăng nhập, khôi phục và trang lỗi", async ({ page }) => {
      for (const route of ["/auth/sign-in", "/auth/sign-up", "/auth/forgot-password", "/auth/reset-password", "/khong-ton-tai"]) {
        await page.goto(route);
        await checkAccessibility(page);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
    });

    test("Tổng quan, giao dịch, báo cáo và cài đặt", async ({ safePage }) => {
      test.setTimeout(60000);
      const navigation = safePage.getByRole("navigation", { name: "Điều hướng chính" });
      await expect(navigation.getByRole("link", { name: "Tổng quan" })).toHaveAttribute("aria-current", "page");
      const account = button(safePage, "Cài đặt tài khoản");
      await expect.poll(() => account.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(width);
      await account.press("Enter");
      const settings = safePage.getByRole("menuitem", { name: "Cài đặt", exact: true });
      await expect(settings).toBeFocused();
      await safePage.keyboard.press("Enter");
      await expect(safePage).toHaveURL("/settings");
      await navigation.getByRole("link", { name: "Giao dịch", exact: true }).click();
      await expect(safePage).toHaveURL(/\/transactions$/);
      await expect(navigation.getByRole("link", { name: "Giao dịch", exact: true })).toHaveAttribute("aria-current", "page");
      for (const route of ["/", "/transactions", "/reports", "/settings"]) {
        await safePage.goto(route);
        await expect(safePage.getByRole("heading", { level: 1 })).toBeVisible();
        await checkAccessibility(safePage);
        expect(await safePage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        if (route === "/transactions") {
          await checkDialog(safePage, button(safePage, "Thêm giao dịch"), async dialog => {
            await dialog.getByRole("checkbox", { name: "Giao dịch định kỳ" }).check();
            await expect(dialog.getByRole("spinbutton", { name: "Chu kỳ lặp lại" })).toHaveValue("1");
            const unit = dialog.getByRole("combobox", { name: /Đơn vị thời gian/ });
            await unit.click();
            await safePage.getByRole("option", { name: "Tuần", exact: true }).click();
            await expect(unit).toHaveText("Tuần");
            await expect(button(safePage, "Thêm giao dịch")).toBeInViewport();
            await checkAccessibility(safePage);
          });
        }
        if (route === "/settings") {
          await checkDialog(safePage, button(safePage, "Xóa tài khoản và dữ liệu"), async dialog => {
            const label = dialog.locator("label").filter({ hasText: "Nhập email để xác nhận xóa" });
            await expect(label).toBeVisible();
            expect(await label.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
          });
        }
      }
    });
  });
}
