import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const directory = process.env.PASSWORD_RESET_E2E_DIR || mkdtempSync(join(tmpdir(), 'mm-password-reset-e2e-'));
process.env.PASSWORD_RESET_E2E_DIR = directory;

export default defineConfig({
  testDir: './e2e',
  testMatch: 'password-reset.spec.ts',
  globalTeardown: './e2e/password-reset-teardown.ts',
  workers: 1,
  timeout: 20000,
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:5182', trace: 'off', screenshot: 'only-on-failure' },
  webServer: [
    {
      command: 'python3 ../backend/manage.py migrate --noinput --settings=hubSettings.settings_e2e && python3 ../backend/manage.py runserver 8012 --noreload --settings=hubSettings.settings_e2e',
      url: 'http://127.0.0.1:8012/api/', reuseExistingServer: false,
      env: {
        SECRET_KEY: 'isolated-password-reset-e2e-key', DEBUG: 'true', DB_ENGINE: 'sqlite', TEST_DB: 'sqlite',
        E2E_DB_PATH: join(directory, 'db.sqlite3'), FRONTEND_URL: 'http://127.0.0.1:5182',
        EMAIL_BACKEND: 'django.core.mail.backends.filebased.EmailBackend', EMAIL_FILE_PATH: join(directory, 'mail'),
      },
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5182 --strictPort',
      url: 'http://127.0.0.1:5182', reuseExistingServer: false,
      env: { VITE_API_URL: 'http://127.0.0.1:8012/api', VITE_NO_OPEN: '1' },
    },
  ],
});
