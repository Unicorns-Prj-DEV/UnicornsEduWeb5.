/**
 * Smoke test UNIOJ partner-mentors trên staging bằng chính `UniojStudentSyncClient` của LMS.
 * Không đụng DB. Chỉ gọi https://dev.uniedu.vn (cứng, không đọc UNIOJ_BASE_URL để tránh gọi nhầm production).
 *
 *   UNIOJ_STAGING_API_KEY=... npx tsx scripts/unioj-mentor-staging-smoke.ts [phase]
 *
 * phase:
 *   errors   (mặc định) GET mã lạ, link username không tồn tại, external_id sai dạng.
 *   request  MENTOR_USERNAME=<tên OJ> — gửi link, GET, thử activate khi còn pending.
 *   status   GET trạng thái hiện tại.
 *   roles    sau khi đã xác nhận trên OJ: deactivate → GET → activate → GET, kèm gửi lặp event cũ.
 *   cancel   deactivate khi còn pending (yêu cầu bị huỷ).
 * EXTERNAL_ID mặc định `LMS-SMOKE-MENTOR-1` (giữ cố định để chạy nhiều phase nối nhau).
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { HttpService } from '@nestjs/axios';
import axios from 'axios';
import {
  UniojStudentSyncClient,
  UniojStudentSyncError,
} from '../src/unioj-student-sync/unioj-student-sync.client';
import { generateUlid } from '../src/partner-sync/partner-sync.util';

const STAGING = 'https://dev.uniedu.vn';
function readKey(): string {
  if (process.env.UNIOJ_STAGING_API_KEY)
    return process.env.UNIOJ_STAGING_API_KEY;
  try {
    return readFileSync(`${homedir()}/.unioj-staging-key`, 'utf8').trim();
  } catch {
    return '';
  }
}
const key = readKey();
if (!key) {
  console.error(
    'Thiếu key: đặt UNIOJ_STAGING_API_KEY hoặc file ~/.unioj-staging-key',
  );
  process.exit(1);
}
const externalId = process.env.EXTERNAL_ID ?? 'LMS-SMOKE-MENTOR-1';
const username = process.env.MENTOR_USERNAME ?? '';
const phase = process.argv[2] ?? 'errors';

const env: Record<string, string> = {
  UNIOJ_API_KEY: key,
  UNIOJ_BASE_URL: STAGING,
};
const config = {
  get: <T>(name: string, fallback?: T) => (env[name] ?? fallback) as T,
};
const client = new UniojStudentSyncClient(
  config as never,
  new HttpService(axios.create()),
);

let failures = 0;
async function step<T>(
  label: string,
  run: () => Promise<T>,
  expect: { ok?: true; code?: string; status?: number },
) {
  try {
    const data = await run();
    const pass = expect.ok === true;
    if (!pass) failures += 1;
    console.log(
      `${pass ? 'PASS' : 'FAIL'} ${label} → 2xx`,
      JSON.stringify(data),
    );
    return data;
  } catch (error) {
    if (!(error instanceof UniojStudentSyncError)) throw error;
    const pass =
      !expect.ok &&
      (expect.code === undefined || expect.code === error.code) &&
      (expect.status === undefined || expect.status === error.httpStatus);
    if (!pass) failures += 1;
    console.log(
      `${pass ? 'PASS' : 'FAIL'} ${label} → ${error.httpStatus} ${error.code ?? ''} (${error.message})`,
    );
    return null;
  }
}

const roleEvent = (reason: string, occurredAt = new Date()) => ({
  reason,
  event_id: generateUlid(occurredAt.getTime()),
  occurred_at: occurredAt.toISOString(),
});

async function main() {
  console.log(`staging=${STAGING} external_id=${externalId} phase=${phase}`);
  if (phase === 'errors') {
    await step(
      'GET mã chưa từng link',
      () => client.getMentor(`LMS-SMOKE-NONE-${Date.now()}`),
      {
        status: 404,
      },
    );
    await step(
      'link username không tồn tại',
      () =>
        client.linkMentor(`LMS-SMOKE-NONE-${Date.now()}`, {
          username: `khong-ton-tai-${Date.now()}`,
          full_name: 'LMS Smoke',
          email: null,
        }),
      { status: 404, code: 'USER_NOT_FOUND' },
    );
    await step(
      'link external_id sai dạng (UNIOJ 400 hoặc route 404; LMS chặn trước)',
      () =>
        client.linkMentor('bad id', {
          username: 'x',
          full_name: 'LMS Smoke',
          email: null,
        }),
      {},
    );
    await step(
      'activate mã chưa link',
      () =>
        client.setMentorRole(
          `LMS-SMOKE-NONE-${Date.now()}`,
          'activate',
          roleEvent('mentor_reactivated'),
        ),
      {},
    );
  } else if (phase === 'request') {
    if (!username) throw new Error('Thiếu MENTOR_USERNAME');
    await step(
      'link',
      () =>
        client.linkMentor(externalId, {
          username,
          full_name: 'LMS Smoke Mentor',
          email: null,
        }),
      { ok: true },
    );
    await step('GET', () => client.getMentor(externalId), { ok: true });
    await step(
      'activate khi còn pending',
      () =>
        client.setMentorRole(
          externalId,
          'activate',
          roleEvent('mentor_reactivated'),
        ),
      { status: 409, code: 'MENTOR_NOT_LINKED' },
    );
  } else if (phase === 'edge') {
    // Ghi nhận hành vi UNIOJ (không chấm PASS/FAIL). Cần EXTERNAL_ID đang pending với MENTOR_USERNAME,
    // OTHER_USERNAME là một tài khoản OJ thường khác. Cuối phase huỷ mọi yêu cầu đã tạo.
    const other = process.env.OTHER_USERNAME ?? '';
    if (!username || !other)
      throw new Error('Thiếu MENTOR_USERNAME / OTHER_USERNAME');
    const otherId = `${externalId}-B`;
    const observe = async (label: string, run: () => Promise<unknown>) => {
      try {
        console.log(`OBS ${label} → 2xx`, JSON.stringify(await run()));
      } catch (error) {
        if (!(error instanceof UniojStudentSyncError)) throw error;
        console.log(`OBS ${label} → ${error.httpStatus} ${error.code ?? ''}`);
      }
    };
    const link = (id: string, u: string) => () =>
      client.linkMentor(id, {
        username: u,
        full_name: 'LMS Smoke Mentor',
        email: null,
      });
    const role =
      (id: string, action: 'activate' | 'deactivate', reason: string) => () =>
        client.setMentorRole(id, action, roleEvent(reason));
    await observe(
      `gửi lại ${externalId}→${username} (cùng username)`,
      link(externalId, username),
    );
    await observe(
      `đổi ${externalId}→${other} khi đang pending`,
      link(externalId, other),
    );
    await observe(`GET ${externalId}`, () => client.getMentor(externalId));
    await observe(`mã khác ${otherId}→${username}`, link(otherId, username));
    await observe(
      `deactivate ${externalId} (pending)`,
      role(externalId, 'deactivate', 'mentor_inactive'),
    );
    await observe(
      `deactivate lặp lại`,
      role(externalId, 'deactivate', 'mentor_inactive'),
    );
    await observe(`GET ${externalId} sau huỷ`, () =>
      client.getMentor(externalId),
    );
    await observe(
      `activate sau huỷ`,
      role(externalId, 'activate', 'mentor_reactivated'),
    );
    await observe(`link lại sau huỷ`, link(externalId, username));
    await observe(
      `dọn: deactivate ${externalId}`,
      role(externalId, 'deactivate', 'mentor_inactive'),
    );
    await observe(
      `dọn: deactivate ${otherId}`,
      role(otherId, 'deactivate', 'mentor_inactive'),
    );
    await observe(`GET ${externalId} cuối`, () => client.getMentor(externalId));
    await observe(`GET ${otherId} cuối`, () => client.getMentor(otherId));
  } else if (phase === 'status') {
    await step('GET', () => client.getMentor(externalId), { ok: true });
  } else if (phase === 'cancel') {
    await step(
      'deactivate khi pending',
      () =>
        client.setMentorRole(
          externalId,
          'deactivate',
          roleEvent('mentor_inactive'),
        ),
      { ok: true },
    );
    await step('GET (mong cancelled)', () => client.getMentor(externalId), {
      ok: true,
    });
  } else if (phase === 'roles') {
    const old = new Date(Date.now() - 60 * 60 * 1000);
    await step(
      'deactivate',
      () =>
        client.setMentorRole(
          externalId,
          'deactivate',
          roleEvent('mentor_inactive'),
        ),
      { ok: true },
    );
    await step(
      'GET (mong role_active=false)',
      () => client.getMentor(externalId),
      {
        ok: true,
      },
    );
    await step(
      'activate event cũ hơn (mong ignored)',
      () =>
        client.setMentorRole(
          externalId,
          'activate',
          roleEvent('mentor_reactivated', old),
        ),
      { ok: true },
    );
    await step(
      'activate',
      () =>
        client.setMentorRole(
          externalId,
          'activate',
          roleEvent('mentor_reactivated'),
        ),
      { ok: true },
    );
    await step(
      'GET (mong role_active=true)',
      () => client.getMentor(externalId),
      {
        ok: true,
      },
    );
  } else {
    throw new Error(`phase lạ: ${phase}`);
  }
  console.log(failures ? `${failures} bước FAIL` : 'Tất cả PASS');
  process.exit(failures ? 1 : 0);
}

void main();
