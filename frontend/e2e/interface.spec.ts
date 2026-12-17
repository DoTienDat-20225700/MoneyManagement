import { test, expect, navigateTo } from "./fixtures";

test("Trang không tồn tại có thông báo được dịch và tiêu đề nhận focus", async ({ page }) => {
  await page.goto("/khong-ton-tai");
  const heading = page.getByRole("heading", { name: "Không tìm thấy trang" });
  await expect(heading).toBeFocused();
  await expect(page.getByText("404", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Quay lại trang chủ" })).toHaveAttribute("href", "/");

  await page.evaluate(() => localStorage.setItem("app_language", "en"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeFocused();
});

test("Lọc lịch sử theo loại giao dịch và xử lý khoảng ngày chưa hợp lệ", async ({ safePage }) => {
  await navigateTo(safePage, "/transactions", "Lịch sử giao dịch");
  const applied = safePage.waitForResponse(response =>
    new URL(response.url()).searchParams.get("type") === "EARNING"
    && response.url().includes("/api/transactions/") && response.ok());
  await safePage.getByRole("combobox", { name: "Loại giao dịch" }).click();
  await safePage.getByRole("option", { name: "Khoản thu", exact: true }).click();
  const response = await applied;
  const rows = await response.json();
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every((row: { type: string }) => row.type === "EARNING")).toBe(true);

  await safePage.getByLabel("Từ ngày").fill("2026-12-10");
  await expect(safePage.getByRole("alert")).toContainText("Chọn đủ hai ngày");
  await safePage.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(safePage.getByLabel("Từ ngày")).toBeEmpty();
});

test("Tổng quan đọc ngày giao dịch từ API và hiển thị số thu chi lũy kế", async ({ safePage }) => {
  const totals = safePage.getByRole("status").filter({ hasText: "Chi tiêu trong kỳ" });
  await expect(totals).toBeVisible();
  const expense = await totals.innerText();
  expect(expense).toMatch(/Chi tiêu trong kỳ [1-9][\d.]*đ/);
  await safePage.getByRole("button", { name: "7 ngày", exact: true }).click();
  await expect(safePage.getByRole("button", { name: "7 ngày", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("Lịch sử giao dịch báo lỗi dịch vụ và tải lại được", async ({ safePage }) => {
  const pattern = "**/api/transactions/?*chart_type=0*";
  await safePage.route(pattern, route => route.fulfill({ status: 503, json: {} }));
  await navigateTo(safePage, "/transactions", "Lịch sử giao dịch");
  const retry = safePage.getByRole("alert").getByRole("button", { name: "Thử lại" });
  await expect(retry).toBeVisible({ timeout: 15000 });
  await safePage.unroute(pattern);
  await retry.click();
  await expect(retry).toBeHidden();
  await expect(safePage.getByRole("row").nth(1)).toBeVisible();
});
