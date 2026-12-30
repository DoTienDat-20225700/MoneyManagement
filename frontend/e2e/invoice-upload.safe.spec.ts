import path from 'path';
import { test, expect, navigateTo, waitForTransactionDelete } from './fixtures';

test.describe('Nạp hoá đơn tự động - Kịch bản An toàn (Invoice Upload Safe)', () => {
  test('Tải lên hoá đơn mẫu từ sample_invoices và trích xuất thông tin tự động', async ({
    safePage,
  }) => {
    // 1. Mở modal "Nhập hoá đơn" từ trang chủ Dashboard (safePage đã đăng nhập và ở '/')
    const openInvoiceBtn = safePage.getByRole('button', { name: /Nhập hoá đơn/i });
    await expect(openInvoiceBtn).toBeVisible();
    await openInvoiceBtn.click();

    // 2. Kiểm tra modal hiển thị
    const dialog = safePage.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/Nhập hoá đơn tự động/i)).toBeVisible();

    // 3. Tải lên tệp PDF hoá đơn mẫu thực tế
    const sampleInvoicePath = path.resolve(
      process.cwd(),
      '../sample_invoices/hoa_don_vietcombank.pdf'
    );
    const fileChooserInput = dialog.locator('input[type="file"]');
    const preview = safePage.waitForResponse((response) => response.url().includes('/api/import/preview/'));
    await fileChooserInput.setInputFiles(sampleInvoicePath);
    expect(new URL((await preview).url()).searchParams.get('allow_cloud')).toBe('0');

    // 4. Xác nhận kết quả phân tích / trích xuất thông tin tự động từ hoá đơn
    await expect(
      dialog.getByRole("heading", { name: "Kiểm tra thông tin đã đọc" })
    ).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: 'Tiêu đề' })).toHaveValue('Thanh toan tien dien thang 10');
    await expect(dialog.getByRole('textbox', { name: 'Số tiền' })).toHaveValue('500.000');
    await expect(dialog.getByPlaceholder('DD/MM/YYYY')).toHaveValue('11/10/2026');

    // 5. Đóng modal
    await dialog.getByLabel('Đóng').click();
    await expect(dialog).not.toBeVisible();
  });

  test('Chỉ gửi ảnh ra dịch vụ ngoài sau khi người dùng đồng ý', async ({
    safePage,
  }) => {
    // Mock endpoint phân tích hoá đơn preview
    const consents: (string | null)[] = [];
    await safePage.route('**/api/import/preview/**', async (route) => {
      consents.push(new URL(route.request().url()).searchParams.get('allow_cloud'));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'Đã phân tích thông tin hoá đơn thành công (Mocked)',
          results: [
            {
              file_name: 'bien-lai.jpeg',
              title: 'Cà phê Highland Coffee E2E',
              value: 75000,
              formatted_value: '75.000 đ',
              date: '2026-11-08',
              formatted_date: '08/11/2026',
              institution: 'Vietcombank',
              is_valid: true,
            },
          ],
        }),
      });
    });

    // Mở modal nhập hoá đơn
    await safePage.getByRole('button', { name: /Nhập hoá đơn/i }).click();
    const dialog = safePage.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const consent = dialog.getByRole('checkbox', { name: /Cho phép gửi ảnh tới Google Gemini/ });
    await expect(consent).not.toBeChecked();
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'bien-lai.jpeg', mimeType: 'image/jpeg', buffer: Buffer.from('mock receipt'),
    });

    // Kiểm tra dữ liệu mock hiển thị chính xác
    await expect(
      dialog.getByRole("heading", { name: "Kiểm tra thông tin đã đọc" })
    ).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: 'Tiêu đề' })).toHaveValue('Cà phê Highland Coffee E2E');
    await expect(dialog.getByRole('textbox', { name: 'Số tiền' })).toHaveValue('75.000');
    await expect(dialog.getByPlaceholder('DD/MM/YYYY')).toHaveValue('08/11/2026');
    expect(consents).toEqual(['0']);
    await consent.check();
    await dialog.getByRole('button', { name: 'Đọc lại hóa đơn' }).click();
    await expect.poll(() => consents).toEqual(['0', '1']);

    await dialog.getByLabel('Đóng').click();
  });

  test('Cho phép bỏ qua tệp trùng và lưu hóa đơn khác trong lô', async ({ safePage }) => {
    const title = 'Biên lai kiểm tra tệp trùng';
    await safePage.route('**/api/import/preview/**', route => route.fulfill({
      json: { results: [1, 2].map(index => ({ title: `${title} ${index}`, value: 12000, date: '2026-10-15', is_valid: true })) },
    }));
    await safePage.getByRole('button', { name: /Nhập hoá đơn/i }).click();
    const dialog = safePage.getByRole('dialog');
    await dialog.locator('input[type="file"]').setInputFiles(['a.pdf', 'b.pdf'].map(name => ({
      name, mimeType: 'application/pdf', buffer: Buffer.from('identical test receipt content'),
    })));
    const save = dialog.getByRole('button', { name: 'Nhập hoá đơn', exact: true });
    const conflict = safePage.waitForResponse(response => response.url().includes('/api/import/?') && response.status() === 409);
    await save.click();
    await conflict;
    await expect(dialog.getByRole('checkbox', { name: 'Vẫn nhập hóa đơn này' })).not.toBeChecked();
    const saved = safePage.waitForResponse(response => response.url().includes('/api/import/?') && response.status() === 200);
    await save.click();
    const payload = await (await saved).json();
    expect(payload.imported.map((invoice: { title: string }) => invoice.title)).toEqual([`${title} 1`]);
    await expect(dialog).toBeHidden();
  });

  test('Chỉ lưu sau khi bổ sung ngày OCR đọc thiếu', async ({ safePage }) => {
    await safePage.route('**/api/import/preview/**', route => route.fulfill({
      json: { results: [{ title: 'Biên lai chưa rõ ngày', value: 75000, date: '', is_valid: false }] },
    }));
    await safePage.getByRole('button', { name: /Nhập hoá đơn/i }).click();
    const dialog = safePage.getByRole('dialog');
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'bien-lai.jpeg', mimeType: 'image/jpeg', buffer: Buffer.from('partial OCR fixture'),
    });
    await expect(dialog.getByRole('alert')).toContainText('Một số thông tin chưa đọc được');
    await expect(dialog.getByRole('textbox', { name: 'Tiêu đề' })).toHaveValue('Biên lai chưa rõ ngày');
    await expect(dialog.getByPlaceholder('DD/MM/YYYY')).toHaveValue('');
    const save = dialog.getByRole('button', { name: 'Nhập hoá đơn', exact: true });
    await expect(save).toBeDisabled();
    await dialog.getByPlaceholder('DD/MM/YYYY').fill('15/10/2026');
    await expect(save).toBeEnabled();
  });

  test('Kiểm tra Form Validation khi chưa chọn tệp hoá đơn', async ({
    safePage,
  }) => {
    await safePage.getByRole('button', { name: /Nhập hoá đơn/i }).click();
    const dialog = safePage.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Nhấn nút nhập mà chưa chọn tệp
    await dialog.getByRole('button', { name: /Nhập hoá đơn/i }).click();

    // Kiểm tra thông báo lỗi validation hiển thị
    await expect(
      dialog.getByText(/Vui lòng chọn tệp PDF hoặc ảnh chụp biên lai/i)
    ).toBeVisible();

    await dialog.locator('input[type="file"]').setInputFiles(Array.from({ length: 6 }, (_, index) => ({
      name: `${index}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('receipt'),
    })));
    await expect(dialog.getByText('Mỗi lần chỉ được chọn tối đa 5 tệp.')).toBeVisible();

    await dialog.getByLabel('Đóng').click();
  });
  test('Lỗi đọc ảnh cho phép nhập tay rồi lưu đúng số tiền và ngày', async ({ safePage }) => {
    await safePage.route('**/api/import/preview/**', async (route) => {
      expect(new URL(route.request().url()).searchParams.get('allow_cloud')).toBe('0');
      await route.fulfill({ status: 502, json: { message: 'Preview failed' } });
    });
    await safePage.getByRole('button', { name: /Nhập hoá đơn/i }).click();
    const dialog = safePage.getByRole('dialog');
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'biên-lai.png', mimeType: 'image/png', buffer: Buffer.from('unreadable image'),
    });
    await expect(dialog.getByRole('alert')).toContainText('Không đọc được bản xem trước');
    const submit = dialog.getByRole('button', { name: 'Nhập hoá đơn', exact: true });
    await expect(submit).toBeDisabled();
    await dialog.getByRole('button', { name: 'Nhập tay' }).click();
    await dialog.getByRole('textbox', { name: 'Tiêu đề' }).fill('Biên lai đã kiểm tra E2E');
    await dialog.getByRole('textbox', { name: 'Số tiền' }).fill('23500');
    await dialog.getByPlaceholder('DD/MM/YYYY').fill('15/10/2026');
    let committedImportId: number | undefined;
    await safePage.route(/\/api\/import\/\?/, async (route) => {
      const response = await route.fetch();
      if (committedImportId === undefined) {
        expect(response.ok()).toBeTruthy();
        committedImportId = (await response.json()).imported[0].id;
        await route.abort();
      } else {
        await route.fulfill({ response });
      }
    });
    await submit.click();
    await expect(dialog.getByRole('alert')).toContainText(/lỗi/i);
    const saved = safePage.waitForResponse((response) =>
      new URL(response.url()).pathname === '/api/import/' && response.request().method() === 'POST'
    );
    await submit.click();
    expect((await (await saved).json()).imported[0]).toMatchObject({
      id: committedImportId, title: 'Biên lai đã kiểm tra E2E', value: 23500, date: '15/10/2026',
    });
    await expect(dialog).toBeHidden();
    await navigateTo(safePage, '/transactions', 'Lịch sử giao dịch');
    await safePage.getByRole('textbox', { name: 'Tìm kiếm giao dịch...' }).fill('Biên lai đã kiểm tra E2E');
    const deleted = waitForTransactionDelete(safePage);
    await safePage.getByRole('menuitem', { name: 'Xoá giao dịch: Biên lai đã kiểm tra E2E' }).click();
    await expect(safePage.getByText('Không tìm thấy giao dịch phù hợp.')).toBeVisible();
    expect((await deleted).ok()).toBeTruthy();
  });

});

