import { test, expect } from '@playwright/test';
import { navigateTo } from './fixtures';
import { E2E_API_URL } from './constants';

test.use({ actionTimeout: 10000 });

test('Ví, số dư mặc định, chu kỳ tháng, sao lưu/khôi phục và xóa tài khoản hoạt động với API thật', async ({ page, request }, testInfo) => {
  test.setTimeout(90000);
  const email = `readiness-${Date.now()}@example.com`;
  const password = 'PrivateFlow-482!';
  const registered = await request.post(`${E2E_API_URL}/register/`, { data: { email, password, firstName: 'Flow', lastName: 'Test' } });
  expect(registered.status()).toBe(201);
  const login = await request.post(`${E2E_API_URL}/token/`, { data: { email, password } });
  const headers = { Authorization: `Bearer ${(await login.json()).access}` };
  try {
    await page.goto('/auth/sign-in');
    await page.locator('input[type="text"]').fill(email);
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Tổng quan', exact: true })).toBeVisible();

    await expect(page.getByRole('button', { name: 'Ghi giao dịch đầu tiên' })).toBeVisible();
    await page.getByRole('button', { name: 'Nhập số dư ban đầu' }).click();
    const opening = page.getByRole('dialog', { name: 'Chỉnh sửa số dư' });
    const amount = opening.getByRole('textbox', { name: 'Số dư mới' });
    const confirm = opening.getByRole('button', { name: 'Xác nhận số dư' });
    await expect(amount).toHaveValue('0');
    await amount.fill('');
    await expect(confirm).toBeDisabled();
    await amount.fill('invalid');
    await expect(confirm).toBeDisabled();
    await amount.fill('1000');
    await expect(opening.getByText('Số dư: 0đ → 1.000đ')).toBeVisible();
    await expect(confirm).toBeEnabled();
    await opening.getByRole('button', { name: 'Huỷ', exact: true }).click();

    await page.getByRole('button', { name: 'Nhập số dư ban đầu' }).click();
    await expect(amount).toHaveValue('0');
    await amount.fill('1234,50');
    const openingBalanceSaved = page.waitForResponse(response =>
      response.url().endsWith('/wallet/') && response.request().method() === 'PUT');
    await confirm.click();
    const balanceResponse = await openingBalanceSaved;
    expect(balanceResponse.status()).toBe(200);
    expect(balanceResponse.request().postDataJSON()).toEqual({ value: '1234.50', previous: 0 });
    await expect(opening).toBeHidden();
    const updatedWallet = await request.get(`${E2E_API_URL}/wallet/`, { headers });
    expect((await updatedWallet.json()).current_amount).toBe('1234.50');

    await expect(page.getByRole('link', { name: 'Quản lý ví', exact: true })).toHaveCount(0);
    await page.goto('/wallets');
    await expect(page).toHaveURL('/settings?tab=wallets');
    await expect(page.getByRole('heading', { name: 'Ví và thẻ' })).toBeVisible();
    await page.getByRole('button', { name: 'Thêm ví', exact: true }).click();
    let dialog = page.getByRole('dialog');
    await dialog.getByLabel('Tên ví').fill('Bank E2E');
    await dialog.getByLabel('Số dư ban đầu').fill('5000');
    const createdResponse = page.waitForResponse(response => response.url().endsWith('/wallets/') && response.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    const wallet = await (await createdResponse).json();
    await expect(dialog).toBeHidden();
    expect((await request.post(`${E2E_API_URL}/labels/`, { headers: { ...headers, 'X-Wallet-Id': String(wallet.id) }, data: { name: 'Food', color: '#112233' } })).ok()).toBeTruthy();
    await page.getByRole('button', { name: 'Thao tác với Bank E2E' }).click();
    await page.getByRole('menuitem', { name: 'Xem ví này', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Ví đang xem' })).toContainText('Bank E2E');

    await navigateTo(page, '/', 'Tổng quan');
    await page.getByRole('button', { name: 'Thêm giao dịch', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.locator('input').nth(0).fill('Lunch E2E');
    await dialog.locator('input').nth(1).click();
    await page.getByRole('option', { name: 'Food' }).click();
    await dialog.locator('input[placeholder="0"]').fill('100');
    await expect(dialog.locator('input[name="updateWallet"]')).toBeChecked();
    await dialog.getByRole('button', { name: 'Thêm giao dịch', exact: true }).click();
    await expect(dialog).toBeHidden();
    const scoped = await request.get(`${E2E_API_URL}/wallet/`, { headers: { ...headers, 'X-Wallet-Id': String(wallet.id) } });
    expect(Number((await scoped.json()).current_amount)).toBe(4900);
    expect((await (await request.get(`${E2E_API_URL}/transactions/`, { headers })).json()).length).toBe(0);

    await page.getByRole('button', { name: 'Chuyển tiền', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Đến ví' }).click();
    await page.getByRole('option', { name: 'Ví chính', exact: true }).click();
    await dialog.getByLabel('Số tiền', { exact: true }).fill('500');
    await dialog.getByLabel('Phí chuyển', { exact: true }).fill('10');
    await expect(dialog.getByText('Tổng tiền trừ', { exact: true })).toBeVisible();
    await expect(dialog.getByText('510 đ', { exact: true })).toBeVisible();
    await expect(dialog.getByText('500 đ', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Xác nhận chuyển tiền' }).click();
    await expect(dialog).toBeHidden();
    expect(Number((await (await request.get(`${E2E_API_URL}/wallet/`, { headers })).json()).current_amount)).toBe(1734.5);
    expect(Number((await (await request.get(`${E2E_API_URL}/wallet/`, { headers: { ...headers, 'X-Wallet-Id': String(wallet.id) } })).json()).current_amount)).toBe(4390);

    await page.getByRole('combobox', { name: 'Ví đang xem' }).click();
    await page.getByRole('option', { name: 'Quản lý ví và thẻ' }).click();
    await expect(page).toHaveURL('/settings?tab=wallets');
    await expect(page.getByRole('combobox', { name: 'Ví đang xem' })).toContainText('Bank E2E');
    await page.getByRole('button', { name: 'Thêm ví', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Tên ví').fill('Card E2E');
    await dialog.getByRole('combobox', { name: 'Loại ví' }).click();
    await page.getByRole('option', { name: 'Thẻ tín dụng', exact: true }).click();
    await dialog.getByLabel('Hạn mức tín dụng', { exact: true }).fill('1000');
    const newCard = page.waitForResponse(response => response.url().endsWith('/credit-cards/') && response.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    const cardId = (await (await newCard).json()).card.wallet_id;
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: 'Thao tác với Card E2E' }).click();
    await page.getByRole('menuitem', { name: 'Chọn ví thanh toán' }).click();
    await dialog.getByRole('combobox', { name: 'Ví thanh toán sao kê' }).click();
    await page.getByRole('option', { name: 'Bank E2E', exact: true }).click();
    const paymentWalletSaved = page.waitForResponse(response =>
      response.url().endsWith('/credit-cards/') && response.request().method() === 'PATCH');
    await dialog.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    expect((await (await paymentWalletSaved).json()).card.payment_wallet_id).toBe(wallet.id);
    await expect(dialog).toBeHidden();

    expect((await request.post(`${E2E_API_URL}/transaction/`, { headers: { ...headers, 'X-Wallet-Id': String(cardId) }, data: { title: 'Card purchase', type: 'EXPENSE', value: 100, date: '2026-11-23' } })).status()).toBe(200);
    await navigateTo(page, '/', 'Tổng quan');
    await page.getByRole('button', { name: 'Chuyển tiền', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Đến ví' }).click();
    await page.getByRole('option', { name: 'Card E2E', exact: true }).click();
    await dialog.getByLabel('Số tiền', { exact: true }).fill('100');
    const cardPayment = page.waitForResponse(response => response.url().endsWith('/credit-cards/pay/'));
    await dialog.getByRole('button', { name: 'Thanh toán thẻ', exact: true }).click();
    expect((await cardPayment).status()).toBe(200);
    await expect(dialog).toBeHidden();
    expect(Number((await (await request.get(`${E2E_API_URL}/wallet/`, { headers: { ...headers, 'X-Wallet-Id': String(cardId) } })).json()).current_amount)).toBe(1000);

    await navigateTo(page, '/transactions', 'Lịch sử giao dịch');
    await page.getByRole('tab', { name: 'Chuyển ví' }).click();
    await expect(page).toHaveURL('/transactions?tab=transfers');
    await expect(page.getByText('Bank E2E → Card E2E', { exact: true })).toBeVisible();
    await expect(page.getByText('Bank E2E → Ví chính', { exact: true })).toBeVisible();

    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Cài đặt', exact: true })).toBeVisible();
    await page.getByLabel('Ngày đầu tháng', { exact: true }).fill('25');
    await page.getByRole('button', { name: 'Lưu chu kỳ', exact: true }).click();
    await expect(page.getByText('Đã lưu cài đặt ngày bắt đầu chu kỳ tháng!', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Cài đặt', exact: true })).toBeVisible();
    await expect(page.getByLabel('Ngày đầu tháng', { exact: true })).toHaveValue('25');
    expect((await (await request.get(`${E2E_API_URL}/profile/`, { headers })).json()).monthly_cycle_start_day).toBe(25);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('main')).toHaveCSS('margin-left', '0px');
    expect(await page.locator('main').evaluate(element => element.getBoundingClientRect().right <= window.innerWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('settings-mobile.png'), fullPage: true });

    const downloaded = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Tải bản sao lưu JSON' }).click();
    const download = await downloaded;
    const file = testInfo.outputPath('account-backup.json');
    await download.saveAs(file);
    await page.getByRole('button', { name: 'Khôi phục bản sao lưu', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Tệp sao lưu JSON', { exact: true }).setInputFiles(file);
    await dialog.getByLabel('Mật khẩu hiện tại').fill(password);
    await dialog.getByRole('button', { name: 'Khôi phục bản sao lưu', exact: true }).click();
    await expect(dialog).toBeHidden();
    const wallets = await (await request.get(`${E2E_API_URL}/wallets/`, { headers })).json();
    expect(wallets.length).toBe(6);
    expect(wallets.filter((item: { current_amount: string }) => Number(item.current_amount) === 4290).length).toBe(2);

    await page.getByRole('button', { name: 'Xóa tài khoản và dữ liệu', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nhập email để xác nhận xóa').fill(email);
    await dialog.getByLabel('Mật khẩu hiện tại').fill(password);
    await dialog.getByRole('button', { name: 'Xóa tài khoản và dữ liệu', exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/sign-in$/);
    expect(await page.evaluate(key => localStorage.getItem(key), `mm_wallet:${email}`)).toBeNull();
    expect((await request.get(`${E2E_API_URL}/profile/`, { headers })).status()).toBe(401);
  } finally {
    await request.post(`${E2E_API_URL}/account/delete/`, { headers, data: { password, confirm_email: email } }).catch(() => undefined);
  }
});
