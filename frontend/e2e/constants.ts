/**
 * Thông tin tài khoản demo dùng cho kiểm thử E2E.
 * Mật khẩu và email có thể ghi đè thông qua biến môi trường.
 */
export const DEMO_PASSWORD = process.env.E2E_PASSWORD || 'Demo@12345';

export const RISK_USER = {
  email: process.env.E2E_RISK_EMAIL || 'demo@moneymanagement.local',
  password: DEMO_PASSWORD,
  name: 'Minh Anh Nguyễn',
  role: 'stressed',
};

export const SAFE_USER = {
  email: process.env.E2E_SAFE_EMAIL || 'demo.safe@moneymanagement.local',
  password: DEMO_PASSWORD,
  name: 'Quốc Bảo Trần',
  role: 'safe',
};

// Cấu hình cổng cho môi trường E2E
function testPort(name: string, defaultPort: number) {
  const port = process.env[name] === undefined ? defaultPort : Number(process.env[name]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Invalid ${name}`);
  return port;
}

export const E2E_FRONTEND_PORT = testPort('E2E_FRONTEND_PORT', 5174);
export const E2E_BACKEND_PORT = testPort('E2E_BACKEND_PORT', 8001);
export const E2E_BASE_URL = `http://localhost:${E2E_FRONTEND_PORT}`;
export const E2E_API_URL = `http://localhost:${E2E_BACKEND_PORT}/api`;

