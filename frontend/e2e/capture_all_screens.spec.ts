import path from 'path';
import { fileURLToPath } from 'url';
import { test, expect } from './fixtures';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCREENSHOTS_DIR = path.resolve(__dirname, '../../docs/graduation_defense/screenshots');

test.describe('Chụp bộ ảnh màn hình toàn bộ các luồng giao diện cho Báo cáo ĐATN', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('01 - Chụp màn hình Đăng nhập (Sign-in)', async ({ page }) => {
    await page.goto('/auth/sign-in');
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, '01_login.png'),
      fullPage: false,
    });
  });

  test('02 - Chụp Dashboard Tổng quan (Home)', async ({ safePage }) => {
    await safePage.goto('/');
    await safePage.waitForLoadState('networkidle');
    await safePage.waitForTimeout(1000);
    await safePage.screenshot({
      path: path.join(SCREENSHOTS_DIR, '02_dashboard.png'),
      fullPage: false,
    });
  });

  test('03 - Chụp Quản lý Giao dịch (Transactions DataGrid)', async ({ safePage }) => {
    await safePage.goto('/transactions');
    await safePage.waitForLoadState('networkidle');
    await safePage.waitForTimeout(1000);
    await safePage.screenshot({
      path: path.join(SCREENSHOTS_DIR, '03_transactions.png'),
      fullPage: false,
    });
  });

  test('04 - Chụp Quản lý Ngân sách & Tiến độ (Budgets)', async ({ safePage }) => {
    await safePage.goto('/budgets');
    await safePage.waitForLoadState('networkidle');
    await safePage.waitForTimeout(1000);
    await safePage.screenshot({
      path: path.join(SCREENSHOTS_DIR, '04_budgets.png'),
      fullPage: false,
    });
  });

  test('05 - Chụp Báo cáo & Dự báo Dòng tiền 95% CI (Reports & Forecast)', async ({ safePage }) => {
    await safePage.goto('/reports');
    await safePage.waitForLoadState('networkidle');
    await safePage.waitForTimeout(1500);
    await safePage.screenshot({
      path: path.join(SCREENSHOTS_DIR, '05_reports_and_forecast.png'),
      fullPage: false,
    });
  });

  test('06 - Chụp Kế hoạch Tiết kiệm (Saving Plans)', async ({ safePage }) => {
    await safePage.goto('/saving-plans');
    await safePage.waitForLoadState('networkidle');
    await safePage.waitForTimeout(1000);
    await safePage.screenshot({
      path: path.join(SCREENSHOTS_DIR, '06_saving_plans.png'),
      fullPage: false,
    });
  });

  test('07 - Chụp Quản lý Công nợ & Cho vay (Debts)', async ({ safePage }) => {
    await safePage.goto('/debts');
    await safePage.waitForLoadState('networkidle');
    await safePage.waitForTimeout(1000);
    await safePage.screenshot({
      path: path.join(SCREENSHOTS_DIR, '07_debts.png'),
      fullPage: false,
    });
  });

  test('08 - Chụp Bóc tách Biên lai Ngân hàng OCR (Invoice Modal)', async ({ safePage }) => {
    // safePage đã ở trang '/' sau khi đăng nhập thành công
    const openInvoiceBtn = safePage.getByRole('button', { name: /Nhập hoá đơn/i });
    await expect(openInvoiceBtn).toBeVisible({ timeout: 10000 });
    await openInvoiceBtn.click();

    const dialog = safePage.getByRole('dialog');
    await expect(dialog).toBeVisible({ timeout: 5000 });

    const sampleInvoicePath = path.resolve(
      process.cwd(),
      '../sample_invoices/hoa_don_vietcombank.pdf'
    );
    const fileChooserInput = dialog.locator('input[type="file"]');
    await fileChooserInput.setInputFiles(sampleInvoicePath);

    // Chờ hệ thống trích xuất OCR và render kết quả
    await safePage.waitForTimeout(3000);
    await safePage.screenshot({
      path: path.join(SCREENSHOTS_DIR, '08_invoices_ocr.png'),
      fullPage: false,
    });
  });

  test('09 - Chụp Cài đặt & Quản lý Danh mục (Settings)', async ({ safePage }) => {
    await safePage.goto('/settings');
    await safePage.waitForLoadState('networkidle');
    await safePage.waitForTimeout(1000);
    await safePage.screenshot({
      path: path.join(SCREENSHOTS_DIR, '09_settings.png'),
      fullPage: false,
    });
  });

  test('10 - Chụp Swagger UI Tài liệu API (API Docs)', async ({ page }) => {
    await page.goto('http://127.0.0.1:8001/api/docs/');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1500);
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, '10_swagger_api.png'),
      fullPage: false,
    });
  });
});
