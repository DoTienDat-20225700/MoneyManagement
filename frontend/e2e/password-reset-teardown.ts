import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, resolve, sep } from 'node:path';

export default function teardown() {
  const directory = process.env.PASSWORD_RESET_E2E_DIR;
  if (directory && resolve(directory).startsWith(resolve(tmpdir()) + sep) && basename(directory).startsWith('mm-password-reset-e2e-')) {
    rmSync(directory, { recursive: true, force: true });
  }
}
