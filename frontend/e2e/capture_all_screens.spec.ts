import path from 'path';
import { fileURLToPath } from 'url';
import type { Page } from '@playwright/test';
import { test, expect, navigateTo } from './fixtures';
import { E2E_API_URL } from './constants';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCREENSHOTS_DIR = process.env.E2E_SCREENSHOTS_DIR ?? path.resolve(__dirname, '../../docs/graduation_defense/screenshots');

async function capture(page: Page, filename: string, pathname: string, fullPage = false) {
  // Fail before replacing an illustration if authentication or routing regresses.
  await expect(page).toHaveURL(url => url.pathname === pathname);
  await expect(page.locator('.MuiCircularProgress-root')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: path.join(SCREENSHOTS_DIR, filename),
    fullPage,
    animations: 'disabled',
    caret: 'hide',
  });
}

test.describe('Chụp bộ ảnh màn hình toàn bộ các luồng giao diện cho Báo cáo ĐATN', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });

  test('01 - Chụp màn hình Đăng nhập (Sign-in)', async ({ page }) => {
    await page.goto('/auth/sign-in');
    await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await capture(page, '01_login.png', '/auth/sign-in');
  });

  test('02 - Chụp Dashboard Tổng quan (Home)', async ({ safePage }) => {
    // The authenticated fixture already opens the dashboard. Keep its in-memory token.
    await expect(safePage.getByRole('heading', { level: 1, name: 'Tổng quan' })).toBeVisible();
    await expect(safePage.locator('.apexcharts-canvas').first()).toBeVisible();
    await capture(safePage, '02_dashboard.png', '/');
  });

  test('03 - Chụp Quản lý Giao dịch (Transactions DataGrid)', async ({ safePage }) => {
    await navigateTo(safePage, '/transactions', 'Lịch sử giao dịch');
    await expect(safePage.getByRole('heading', { level: 1, name: 'Lịch sử giao dịch' })).toBeVisible();
    await expect(safePage.getByRole('row').nth(1)).toBeVisible();
    await capture(safePage, '03_transactions.png', '/transactions');
  });

  test('04 - Chụp Quản lý Ngân sách & Tiến độ (Budgets)', async ({ safePage }) => {
    await navigateTo(safePage, '/budgets', 'Ngân sách');
    await expect(safePage.getByRole('heading', { level: 1, name: 'Quản lý ngân sách' })).toBeVisible();
    await expect(safePage.getByText('Ăn uống', { exact: true }).first()).toBeVisible();
    await capture(safePage, '04_budgets.png', '/budgets');
  });

  // The risk account shows what this feature is for: the balance falling below zero.
  test('05 - Chụp Báo cáo & Dự báo Dòng tiền 95% (Reports & Forecast)', async ({ riskPage }) => {
    await navigateTo(riskPage, '/reports', 'Báo cáo tài chính');
    await riskPage.getByRole('tab', { name: 'Dự báo dòng tiền', exact: true }).click();
    await expect(riskPage.getByText('Dự báo dòng tiền & Cảnh báo cạn quỹ')).toBeVisible();
    const forecastResponse = riskPage.waitForResponse(response =>
      response.url().includes('/api/forecast/cashflow/') && response.url().includes('days=60') && response.status() === 200
    );
    await riskPage.getByRole('button', { name: '60d', exact: true }).click();
    await forecastResponse;
    await expect(riskPage.getByText('Nguy cơ cạn quỹ (Âm tiền)')).toBeVisible();
    await expect(riskPage.locator('.apexcharts-canvas').first()).toBeVisible();
    await capture(riskPage, '05_reports_and_forecast.png', '/reports', true);
  });

  test('06 - Chụp Kế hoạch Tiết kiệm (Saving Plans)', async ({ safePage }) => {
    await navigateTo(safePage, '/saving-plans', 'Kế hoạch tiết kiệm');
    await expect(safePage.getByRole('heading', { level: 1, name: 'Kế hoạch tiết kiệm' })).toBeVisible();
    // The demo seed has no saving plans. Create one through the real UI for this illustration.
    const title = 'Quỹ du lịch Đà Lạt - Minh họa';
    await safePage.getByRole('button', { name: /Thêm kế hoạch tiết kiệm/i }).first().click();
    const dialog = safePage.getByRole('dialog');
    await dialog.getByLabel(/Tên/i).fill(title);
    await dialog.getByLabel(/Mục tiêu tiết kiệm/i).fill('10000000');
    await dialog.getByLabel(/Mô tả/i).fill('Dữ liệu minh họa báo cáo đồ án');
    await dialog.getByRole('button', { name: /Thêm/i }).click();
    await expect(dialog).toBeHidden();
    const card = safePage.locator('.MuiGrid-item', { hasText: title });
    try {
      await card.getByRole('button', { name: /Thêm khoản đóng góp/i }).click();
      await dialog.getByLabel(/Số tiền đóng góp/i).fill('2500000');
      await dialog.getByLabel(/Ghi chú đóng góp/i).fill('Khoản tích lũy minh họa');
      await dialog.getByRole('button', { name: /Thêm/i }).click();
      await expect(dialog).toBeHidden();
      await expect(card.getByText('25.0%')).toBeVisible();
      await expect(safePage.locator('.notistack-Snackbar')).toHaveCount(0, { timeout: 10000 });
      await capture(safePage, '06_saving_plans.png', '/saving-plans');
    } finally {
      await card.getByRole('button', { name: `Xoá: ${title}`, exact: true }).click();
      await dialog.getByRole('button', { name: /Xoá kế hoạch/i }).click();
      await expect(card).toHaveCount(0);
    }
  });

  test('07 - Chụp Quản lý Công nợ & Cho vay (Debts)', async ({ safePage }) => {
    await navigateTo(safePage, '/debts', 'Vay nợ & Trả góp');
    await expect(safePage.getByRole('heading', { level: 1, name: 'Quản lý Vay nợ, Cho vay & Trả góp' })).toBeVisible();
    await expect(safePage.getByText('Đức (Bạn thân)')).toBeVisible();
    await capture(safePage, '07_debts.png', '/debts');
  });

  test('08 - Chụp Bóc tách Biên lai Ngân hàng OCR (Invoice Modal)', async ({ safePage }) => {
    await safePage.getByRole('button', { name: /Nhập hoá đơn/i }).click();
    const dialog = safePage.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const previewResponse = safePage.waitForResponse(response =>
      response.url().includes('/api/import/preview/') && response.status() === 200
    );
    await dialog.locator('input[type="file"]').setInputFiles(
      path.resolve(__dirname, '../../sample_invoices/hoa_don_vietcombank.pdf')
    );
    await previewResponse;
    await expect(dialog.getByRole("heading", { name: "Kiểm tra thông tin đã đọc" })).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: 'Tiêu đề' })).toHaveValue('Thanh toan tien dien thang 10');
    await expect(dialog.getByRole('textbox', { name: 'Số tiền' })).toHaveValue('500.000');
    await expect(dialog.getByPlaceholder('DD/MM/YYYY')).toHaveValue('11/10/2026');
    await capture(safePage, '08_invoices_ocr.png', '/');
  });

  test('09 - Chụp Cài đặt & Quản lý Danh mục (Settings)', async ({ safePage }) => {
    await safePage.getByRole('button', { name: 'Cài đặt tài khoản' }).click();
    await safePage.getByRole('menuitem', { name: 'Cài đặt', exact: true }).click();
    await expect(safePage.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();
    await capture(safePage, '09_settings.png', '/settings');
  });

  test('10 - Chụp Swagger UI Tài liệu API (API Docs)', async ({ page }) => {
    await page.goto(`${E2E_API_URL}/docs/`);
    await expect(page.locator('.swagger-ui .info .title')).toContainText('MoneyManager API');
    await expect(page.locator('.swagger-ui .info')).toContainText('Hệ thống quản lý chi tiêu và tài chính cá nhân (MoneyManager)');
    await expect(page.locator('.swagger-ui .opblock').first()).toBeVisible();
    await capture(page, '10_swagger_api.png', '/api/docs/');
  });
});
