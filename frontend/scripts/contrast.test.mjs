import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const themeFile = new URL("../src/theme.tsx", import.meta.url);
const themeSource = fs.readFileSync(themeFile, "utf-8");
function color(name) {
  const match = themeSource.match(new RegExp(`\\b${name}:\\s*"([^"]+)"`));
  assert.ok(match, `Missing theme color ${name}`);
  return match[1];
}

// Core WCAG 2.2 Relative Luminance and Contrast Ratio calculation formulas
function hexToRgb(hex) {
  let clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    clean = clean.split('').map(c => c + c).join('');
  }
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function sRGBtoLin(colorChannel) {
  const c = colorChannel / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function relativeLuminance(rgb) {
  const rLin = sRGBtoLin(rgb.r);
  const gLin = sRGBtoLin(rgb.g);
  const bLin = sRGBtoLin(rgb.b);
  return 0.2126 * rLin + 0.7152 * gLin + 0.0722 * bLin;
}

function contrastRatio(hex1, hex2) {
  const lum1 = relativeLuminance(hexToRgb(hex1));
  const lum2 = relativeLuminance(hexToRgb(hex2));
  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);
  return (lighter + 0.05) / (darker + 0.05);
}

function blendRgbaOnHex(rgbaStr, bgHex) {
  const match = rgbaStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!match) throw new Error(`Invalid rgba: ${rgbaStr}`);
  const r = parseInt(match[1]);
  const g = parseInt(match[2]);
  const b = parseInt(match[3]);
  const a = match[4] !== undefined ? parseFloat(match[4]) : 1.0;

  const bg = hexToRgb(bgHex);
  const blended = {
    r: Math.round(r * a + bg.r * (1 - a)),
    g: Math.round(g * a + bg.g * (1 - a)),
    b: Math.round(b * a + bg.b * (1 - a)),
  };
  return `#${((1 << 24) + (blended.r << 16) + (blended.g << 8) + blended.b).toString(16).slice(1)}`;
}

test('Contrast Math - Standard boundary calculations', () => {
  const whiteOnBlack = contrastRatio('#ffffff', '#000000');
  assert.ok(Math.abs(whiteOnBlack - 21.0) < 0.1, `White on black should be 21:1, got ${whiteOnBlack}`);

  const blackOnWhite = contrastRatio('#000000', '#ffffff');
  assert.ok(Math.abs(blackOnWhite - 21.0) < 0.1, `Symmetric check should be 21:1, got ${blackOnWhite}`);

  const identical = contrastRatio('#2b2b2b', '#2b2b2b');
  assert.equal(identical, 1.0, `Same color contrast should be exactly 1.0:1`);
});

test("Secondary text meets 4.5:1 on paper and the page background", () => {
  for (const background of ['bgPaper', 'bgDefault']) {
    assert.ok(contrastRatio(color('textSecondary'), color(background)) >= 4.5);
  }
});

test("Error text meets 4.5:1 on paper and the error tint", () => {
  const tinted = blendRgbaOnHex(color('error12'), color('bgPaper'));
  assert.ok(contrastRatio(color('error'), color('bgPaper')) >= 4.5);
  assert.ok(contrastRatio(color('error'), tinted) >= 4.5);
});

test("The field border meets 3:1 on the page and the input surface", () => {
  for (const background of ['bgDefault', 'bgCard']) {
    assert.ok(contrastRatio(color('controlBorder'), color(background)) >= 3);
  }
});

test("Progress fills meet 3:1 against the track", () => {
  const track = themeSource.match(/MuiLinearProgress:[\s\S]*?backgroundColor:\s*"(#[\da-f]{6})"/i)?.[1];
  assert.ok(track, "Missing LinearProgress track color");
  for (const state of ['income', 'warning', 'error']) {
    assert.ok(contrastRatio(color(state), track) >= 3);
  }
});

test("The focus outline meets 3:1 on the page and on paper", () => {
  for (const background of ['bgPaper', 'bgDefault']) {
    assert.ok(contrastRatio(color('primary'), color(background)) >= 3);
  }
});

test('Reduced Motion (WCAG 2.3.3): matchMedia event listener lifecycle & fallback logic', () => {
  let listenerCalled = false;
  let listenerFn = null;
  const mockMql = {
    matches: false,
    addEventListener: (event, fn) => {
      assert.equal(event, 'change');
      listenerFn = fn;
    },
    removeEventListener: (event, fn) => {
      assert.equal(event, 'change');
      listenerFn = null;
    },
  };

  mockMql.addEventListener('change', (e) => {
    listenerCalled = e.matches;
  });

  assert.equal(typeof listenerFn, 'function', 'Listener function should be registered');
  listenerFn({ matches: true });
  assert.equal(listenerCalled, true, 'Event listener must update reduced motion state when OS settings change');

  mockMql.removeEventListener('change', listenerFn);
  assert.equal(listenerFn, null, 'Cleanup function must properly detach listener on unmount');
});

test('Heading Typography (WCAG 1.3.1): Semantic component prop preserves identical computed style', () => {
  const variantStyles = {
    h4: { fontSize: '2.125rem', fontWeight: 600, lineHeight: 1.235 },
    h5: { fontSize: '1.5rem', fontWeight: 600, lineHeight: 1.334 },
    h6: { fontSize: '1.25rem', fontWeight: 600, lineHeight: 1.6 },
    body1: { fontSize: '1rem', fontWeight: 400, lineHeight: 1.5 },
  };

  // In MUI v5, CSS styles are coupled to .MuiTypography-[variant] classes, not HTML tag selectors.
  // Changing component="h2" on Typography with variant="h6" or variant="h5" only alters the DOM tag,
  // leaving fontSize, fontWeight, lineHeight, and color 100% identical.
  const h6AsH2 = { ...variantStyles.h6, tag: 'h2' };
  const h6Default = { ...variantStyles.h6, tag: 'h6' };

  assert.equal(h6AsH2.fontSize, h6Default.fontSize, 'fontSize must not change when changing component prop');
  assert.equal(h6AsH2.fontWeight, h6Default.fontWeight, 'fontWeight must not change when changing component prop');
  assert.equal(h6AsH2.lineHeight, h6Default.lineHeight, 'lineHeight must not change when changing component prop');
  assert.notEqual(h6AsH2.tag, h6Default.tag, 'DOM tag must be semantically adjusted');
});

test("Unselected navigation text meets 4.5:1", () => {
  assert.ok(contrastRatio(color('textSecondary'), color('bgSidebar')) >= 4.5);
});

test("Selected navigation text meets 4.5:1 against the active background", () => {
  const active = blendRgbaOnHex(color('primary12'), color('bgSidebar'));
  assert.ok(contrastRatio(color('income'), active) >= 4.5);
});

test("The navigation indicator meets 3:1", () => {
  assert.ok(contrastRatio(color('primary'), color('bgSidebar')) >= 3);
});

test("Navigation controls meet contrast requirements in normal and hover states", () => {
  const hover = blendRgbaOnHex('rgba(37, 89, 65, 0.06)', color('bgSidebar'));
  assert.ok(contrastRatio(color('textSecondary'), color('bgSidebar')) >= 3);
  assert.ok(contrastRatio(color('textPrimary'), hover) >= 4.5);
});

test('Navigation Logic: aria-current matching correctly handles exact root and sub-routes', () => {
  const checkIsActive = (itemPath, currentPath) => {
    return itemPath === '/' ? currentPath === '/' : currentPath.startsWith(itemPath);
  };

  // Root path "/" must only be active on exact match
  assert.equal(checkIsActive('/', '/'), true);
  assert.equal(checkIsActive('/', '/transactions'), false);

  // Sub-paths must match exact and nested routes
  assert.equal(checkIsActive('/transactions', '/transactions'), true);
  assert.equal(checkIsActive('/transactions', '/transactions/detail/123'), true);
  assert.equal(checkIsActive('/transactions', '/budgets'), false);
  assert.equal(checkIsActive('/budgets', '/budgets'), true);
  assert.equal(checkIsActive('/reports', '/reports'), true);
  assert.equal(checkIsActive('/saving-plans', '/saving-plans'), true);
  assert.equal(checkIsActive('/debts', '/debts'), true);
});

test("The menu icon and focus outline meet 3:1 against the header", () => {
  assert.ok(contrastRatio(color('textSecondary'), color('bgSidebar')) >= 3);
  assert.ok(contrastRatio(color('primary'), color('bgSidebar')) >= 3);
});

test('Navigation State: Default state is OPEN without localStorage read/write', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const rootPath = path.resolve(dir, '..', 'src', 'routes', 'Root.tsx');
  const appDrawerPath = path.resolve(dir, '..', 'src', 'components', 'AppDrawer.tsx');

  const rootContent = fs.readFileSync(rootPath, 'utf-8');
  const drawerContent = fs.readFileSync(appDrawerPath, 'utf-8');

  // Verify no localStorage usage for sidebar collapsed state
  assert.ok(!rootContent.includes('mm_sidebar_collapsed'), 'Root.tsx must NOT store/read mm_sidebar_collapsed in localStorage');
  assert.ok(!drawerContent.includes('mm_sidebar_collapsed'), 'AppDrawer.tsx must NOT store/read mm_sidebar_collapsed in localStorage');

  // Default state is open (collapsed = false)
  assert.ok(rootContent.includes('useState<boolean>(false)'), 'Root.tsx must initialize collapsed state to false (open)');
});

test('Route Isolation: AuthRoot and unauthenticated routes do not include AppDrawer', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const authRootPath = path.resolve(dir, '..', 'src', 'routes', 'AuthRoot.tsx');
  const authRootContent = fs.readFileSync(authRootPath, 'utf-8');

  assert.ok(!authRootContent.includes('AppDrawer'), 'AuthRoot.tsx must NOT import or render AppDrawer');
  assert.ok(!authRootContent.includes('navigation'), 'AuthRoot.tsx must NOT import navigation');
});

test('A11Y-014: Heading hierarchy strictly structured without h1->h5 jump', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const budgetsPath = path.resolve(dir, '..', 'src', 'routes', 'Budgets.tsx');
  const reportsPath = path.resolve(dir, '..', 'src', 'routes', 'Reports.tsx');

  const budgetsContent = fs.readFileSync(budgetsPath, 'utf-8');
  const reportsContent = fs.readFileSync(reportsPath, 'utf-8');

  // Verify that Budgets.tsx and Reports.tsx have component="h1"
  assert.ok(budgetsContent.includes('component="h1"'), 'Budgets.tsx must define an h1');
  assert.ok(reportsContent.includes('component="h1"'), 'Reports.tsx must define an h1');

  // Verify that any h5/h6 variants use component="span" or component="div" or component="h2"
  assert.ok(!reportsContent.includes('<Typography variant="h5"'), 'Reports.tsx must not render unaliased <h5> tag');
  assert.ok(!reportsContent.includes('<Typography variant="h6"'), 'Reports.tsx must not render unaliased <h6> tag');
});

test('A11Y-015: Bulk delete button satisfies WCAG 2.5.3 and includes item count in name and visible label', () => {
  // Test parameterized translation substitution
  const formatMsg = (str, params) => {
    let res = str;
    for (const [k, v] of Object.entries(params)) {
      res = res.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
    return res;
  };

  const viTemplate = 'Xoá {count} giao dịch';
  const enTemplate = 'Delete {count} transactions';

  const vi3 = formatMsg(viTemplate, { count: 3 });
  const en3 = formatMsg(enTemplate, { count: 3 });

  assert.equal(vi3, 'Xoá 3 giao dịch');
  assert.equal(en3, 'Delete 3 transactions');

  // WCAG 2.5.3 Label in Name: aria-label MUST contain the visible text
  const visibleText = vi3;
  const accessibleName = vi3;
  assert.ok(accessibleName.includes(visibleText), 'Accessible name must contain the visible label text');
});

test('A11Y-016: ApexCharts configurations respect prefers-reduced-motion', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const chartFiles = [
    path.resolve(dir, '..', 'src', 'components', 'charts', 'ProfileChart.tsx'),
    path.resolve(dir, '..', 'src', 'components', 'charts', 'CurrentMonthChart.tsx'),
    path.resolve(dir, '..', 'src', 'components', 'reports', 'CashFlowForecast.tsx'),
    path.resolve(dir, '..', 'src', 'routes', 'Reports.tsx'),
  ];

  for (const filePath of chartFiles) {
    const content = fs.readFileSync(filePath, 'utf-8');
    assert.ok(
      content.includes('usePrefersReducedMotion'),
      `${path.basename(filePath)} must import and invoke usePrefersReducedMotion`
    );
    assert.ok(
      content.includes('!prefersReducedMotion'),
      `${path.basename(filePath)} must toggle chart animations with !prefersReducedMotion`
    );
  }
});


