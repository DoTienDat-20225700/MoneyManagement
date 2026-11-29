import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const apiURL = 'http://127.0.0.1:8012/api';
const originalPassword = 'OriginalPass-372!';
const newPassword = 'FreshPrivatePass-683!';

function mailFiles() {
  const directory = join(process.env.PASSWORD_RESET_E2E_DIR!, 'mail');
  return existsSync(directory) ? readdirSync(directory).map(file => join(directory, file)) : [];
}

function resetURL(path: string) {
  return execFileSync('python3', ['-c',
    'import email, pathlib, re, sys; message=email.message_from_bytes(pathlib.Path(sys.argv[1]).read_bytes()); text=next(p.get_payload(decode=True).decode("utf-8") for p in message.walk() if p.get_content_type()=="text/plain"); print(re.search(r"http://127\\.0\\.0\\.1:5182/auth/reset-password#[^\\s]+", text).group(0))', path,
  ], { encoding: 'utf8' }).trim();
}

test('recovers an account through a real email link and revokes the old refresh session', async ({ page, request }) => {
  const email = `recovery-${Date.now()}@example.com`;
  const registered = await request.post(`${apiURL}/register/`, { data: { firstName: 'Recovery', lastName: 'E2E', email, password: originalPassword } });
  expect(registered.status()).toBe(201);
  const login = await request.post(`${apiURL}/token/`, { data: { email, password: originalPassword } });
  expect(login.status()).toBe(200);
  const cookieHeader = login.headers()['set-cookie'];
  const oldCookie = cookieHeader.split(';')[0];
  const before = new Set(mailFiles());

  await page.goto('/auth/sign-in');
  await page.getByRole('link', { name: 'Quên mật khẩu?' }).click();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Gửi liên kết khôi phục', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kiểm tra hộp thư' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Gửi lại sau/ })).toBeDisabled();
  await expect.poll(() => mailFiles().filter(file => !before.has(file)).length).toBe(1);
  const link = resetURL(mailFiles().find(file => !before.has(file))!);
  expect(new URL(link).search).toBe('');
  await page.goto(link);
  await expect(page.getByLabel('Mật khẩu mới', { exact: true })).toBeVisible();
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill(newPassword);
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('DifferentPass-683!');
  await page.getByRole('button', { name: 'Lưu mật khẩu mới' }).click();
  await expect(page.getByText('Mật khẩu xác nhận không khớp.', { exact: true })).toBeVisible();

  for (const password of ['1234567890', 'mavirova482', 'MAVIROVA482', 'MavirovaNight']) {
    await page.getByLabel('Mật khẩu mới', { exact: true }).fill(password);
    await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Lưu mật khẩu mới' }).click();
    await expect(page.getByText('Mật khẩu phải có ít nhất một chữ hoa, một chữ thường và một chữ số (0–9).', { exact: true })).toBeVisible();
  }
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill(newPassword);
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill(newPassword);
  await page.getByLabel('Hiện mật khẩu').check();
  await expect(page.getByLabel('Mật khẩu mới', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Lưu mật khẩu mới' }).click();
  await expect(page.getByRole('heading', { name: 'Đã đặt lại mật khẩu' })).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');

  const revoked = await request.post(`${apiURL}/token/refresh/`, { headers: { Cookie: oldCookie }, data: {} });
  expect([401, 403]).toContain(revoked.status());
  expect((await request.post(`${apiURL}/token/`, { data: { email, password: originalPassword } })).status()).toBe(401);
  expect((await request.post(`${apiURL}/token/`, { data: { email, password: newPassword } })).status()).toBe(200);

  await page.getByRole('link', { name: 'Quay lại đăng nhập' }).click();
  await expect(page).toHaveURL('/auth/sign-in');
  const inputs = page.locator('form input');
  await inputs.nth(0).fill(email);
  await inputs.nth(1).fill(newPassword);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL('/');

  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Liên kết không còn hiệu lực' })).toBeVisible();
  await page.getByRole('link', { name: 'Gửi lại liên kết' }).click();
  await expect(page).toHaveURL('/auth/forgot-password');
});

test('validates email, handles network failures, unknown emails and both languages on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/auth/forgot-password');
  await page.getByRole('button', { name: 'Gửi liên kết khôi phục' }).click();
  await expect(page.getByText('Vui lòng nhập địa chỉ email.', { exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('bad-email');
  await page.getByRole('button', { name: 'Gửi liên kết khôi phục' }).click();
  await expect(page.getByText('Địa chỉ email không hợp lệ.', { exact: true })).toBeVisible();
  const before = mailFiles().length;
  await page.getByLabel('Email', { exact: true }).fill('unknown@example.com');
  await page.route('**/api/password-reset/', route => route.abort());
  await page.getByRole('button', { name: 'Gửi liên kết khôi phục' }).click();
  await expect(page.getByRole('alert')).toContainText('Không thể kết nối');
  await page.unroute('**/api/password-reset/');
  await page.getByRole('button', { name: 'Gửi liên kết khôi phục' }).click();
  await expect(page.getByRole('heading', { name: 'Kiểm tra hộp thư' })).toBeVisible();
  expect(mailFiles().length).toBe(before);
  await page.getByRole('button', { name: '🇻🇳 VI' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Use another email' }).click();
  await expect(page.getByRole('heading', { name: 'Forgot password?' })).toBeVisible();
});

test('shows expired links, retryable validation failures and throttling distinctly', async ({ page }) => {
  await page.goto('/auth/reset-password');
  await expect(page.getByRole('heading', { name: 'Liên kết không còn hiệu lực' })).toBeVisible();
  await page.goto('/auth/reset-password#uid=bad&token=invalid');
  await expect(page.getByRole('heading', { name: 'Liên kết không còn hiệu lực' })).toBeVisible();

  await page.route('**/api/password-reset/validate/', route => route.fulfill({ status: 503, json: { detail: 'Unavailable' } }));
  await page.goto('/auth/reset-password#uid=demo&token=retry');
  await expect(page.getByRole('alert')).toContainText('Chưa thể xử lý');
  await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible();
  await page.unroute('**/api/password-reset/validate/');
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByRole('heading', { name: 'Liên kết không còn hiệu lực' })).toBeVisible();

  await page.goto('/auth/forgot-password');
  await page.route('**/api/password-reset/', route => route.fulfill({ status: 429, json: { detail: 'Throttled' } }));
  await page.getByLabel('Email', { exact: true }).fill('limited@example.com');
  await page.getByRole('button', { name: 'Gửi liên kết khôi phục' }).click();
  await expect(page.getByRole('alert')).toContainText('quá nhiều yêu cầu');
});

test('auth screens fit desktop and mobile without horizontal scrolling', async ({ page }, testInfo) => {
  await page.route('**/api/password-reset/validate/', route => route.fulfill({ json: { code: 'valid_reset_link' } }));
  for (const width of [1440, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [name, path] of [
      ['sign-in', '/auth/sign-in'],
      ['forgot-password', '/auth/forgot-password'],
      ['reset-password', '/auth/reset-password#uid=demo&token=preview'],
    ]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      if (name === 'reset-password') await expect(page.getByLabel('Mật khẩu mới', { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      if (name !== 'sign-in' && width !== 320) {
        await page.screenshot({ path: testInfo.outputPath(`${name}-${width}.png`), fullPage: true });
      }
    }
  }
});
