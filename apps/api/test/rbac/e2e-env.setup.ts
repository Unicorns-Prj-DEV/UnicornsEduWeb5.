/**
 * Env cho E2E RBAC (chạy trước khi import AppModule).
 *
 * Bài E2E GHI dữ liệu seed vào DB → chỉ chạy trên Postgres dùng-một-lần (service
 * container CI hoặc cụm `initdb` tạm ở máy). Không đọc `.env` của app: mọi biến
 * cần thiết đặt cố định ở đây để không bao giờ chạm DB / dịch vụ thật.
 */
const url = process.env.RBAC_E2E_DATABASE_URL?.trim();

if (!url) {
  throw new Error(
    'RBAC_E2E_DATABASE_URL chưa đặt. E2E RBAC ghi dữ liệu seed nên chỉ chạy trên ' +
      'Postgres dùng-một-lần (xem docs/ops/CI.md).',
  );
}

// Cổng 54322 là DB snapshot prod ở máy dev — tuyệt đối không ghi vào.
if (/:54322(\/|$)/.test(url) || /prod/i.test(url)) {
  throw new Error(
    `RBAC_E2E_DATABASE_URL trỏ tới DB có vẻ là dữ liệu thật (${url.replace(/:\/\/[^@]*@/, '://***@')}). Dừng.`,
  );
}

const fixed: Record<string, string> = {
  NODE_ENV: 'test',
  TZ: 'UTC',
  DATABASE_URL: url,
  DIRECT_URL: url,
  JWT_ACCESS_SECRET: 'rbac-e2e-access',
  JWT_REFRESH_SECRET: 'rbac-e2e-refresh',
  JWT_EMAIL_VERIFY_SECRET: 'rbac-e2e-verify',
  JWT_FORGOT_PASSWORD_SECRET: 'rbac-e2e-forgot',
  FRONTEND_URL: 'http://localhost:3000',
  BACKEND_URL: 'http://localhost:3001',
  GOOGLE_CLIENT_ID: 'rbac-e2e',
  GOOGLE_CLIENT_SECRET: 'rbac-e2e',
  GOOGLE_CALLBACK_URL: 'http://localhost:3001/auth/google/callback',
  // Vài nghìn request trong một phút — tắt giới hạn tốc độ.
  THROTTLE_DEFAULT_LIMIT: '100000000',
  THROTTLE_DEFAULT_TTL_MS: '60000',
  // Không gọi dịch vụ ngoài (Google Calendar, Moodle, UNIOJ, SePay, SMTP...).
  GOOGLE_SERVICE_ACCOUNT_KEY: '',
  GOOGLE_SERVICE_ACCOUNT_JSON_PATH: '',
  MOODLE_STUDENT_SYNC_ENABLED: 'false',
  UNIOJ_STUDENT_SYNC_ENABLED: 'false',
  SMTP_HOST: '',
};

for (const [key, value] of Object.entries(fixed)) process.env[key] = value;
process.env.LMS_PROFILE = process.env.RBAC_E2E_LMS_PROFILE || 'it';
// Dấu cho spec biết env đã qua kiểm tra ở trên (spec tự từ chối chạy nếu thiếu).
process.env.RBAC_E2E_GUARDED_URL = url;
