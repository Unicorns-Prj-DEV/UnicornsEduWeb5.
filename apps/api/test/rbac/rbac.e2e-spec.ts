/**
 * E2E RBAC trên Postgres thật: «quyền của người kiêm nhiều role = hợp quyền từng role».
 *
 * Khác bài ma trận nhanh (`src/auth/rbac-role-union.spec.ts`, chỉ chạy RolesGuard),
 * bài này boot nguyên AppModule, seed dữ liệu, gọi HTTP thật qua cookie JWT, nên đo
 * được cả tầng service: phạm vi xem (404/403), chế độ xem lớp và che trường (redact).
 *
 * Mỗi actor có một «thế giới» giống hệt nhau, chỉ khác role:
 *   - lớp riêng: actor có trong `class_teachers` và là Quản lý lớp;
 *   - học sinh riêng trong lớp đó, actor là CSKH;
 *   - một buổi học actor dạy.
 * Role mới quyết định actor dùng được quan hệ nào → khác biệt response chỉ do quyền.
 * Thêm một «thế giới lạ» của người khác để đo nhánh ngoài phạm vi.
 *
 * Cờ đo cho mỗi route: `ok:` (2xx), `has:` (trường có mặt, khác null),
 * `is:` (trường boolean = true), `mentions:` (response nhắc tới lớp/học sinh của mình).
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  generateClassId,
  generateStaffId,
  generateStudentId,
} from '../../src/common/entity-id';
import { StaffRole, UserRole } from '../../generated/enums';
import {
  Flags,
  UnionLawViolation,
  findUnionLawViolationDetails,
  roleSetsToCheck,
} from './union-law';

// Chặn lớp hai: nếu file bị nhặt bởi config khác (vd `test/jest-e2e.json`), env không
// qua `e2e-env.setup.ts` và DATABASE_URL có thể là DB thật từ `.env` → dừng trước khi seed.
if (
  !process.env.RBAC_E2E_GUARDED_URL ||
  process.env.DATABASE_URL !== process.env.RBAC_E2E_GUARDED_URL
) {
  throw new Error(
    'rbac.e2e-spec.ts chỉ chạy qua `pnpm --filter api test:rbac:e2e` ' +
      '(test/jest-rbac-e2e.json + RBAC_E2E_DATABASE_URL). Xem docs/ops/CI.md.',
  );
}

const STAFF_ROLES = Object.values(StaffRole) as StaffRole[];
// `|| mặc định`: workflow truyền biến rỗng khi không có input → Number('') = 0.
const SEED = Number(process.env.RBAC_MATRIX_SEED || 20261225) || 20261225;
const SAMPLE_COUNT = Number(process.env.RBAC_E2E_SAMPLE_COUNT || 40) || 40;
const CONCURRENCY = 8;

interface World {
  userId: string;
  staffId: string;
  classId: string;
  studentId: string;
  /** Chuỗi duy nhất trong tên lớp / học sinh — dùng cho `?search=`. */
  tag: string;
}

interface RouteCtx {
  own: World;
  foreign: World;
  courseId: string;
}

interface RouteCase {
  key: string;
  path: (ctx: RouteCtx) => string;
}

const ROUTES: RouteCase[] = [
  // Lớp — staff-ops (mọi nhân sự, phạm vi theo quan hệ) và admin route.
  {
    key: 'staffOps.class.own',
    path: (c) => `/staff-ops/classes/${c.own.classId}`,
  },
  {
    key: 'staffOps.class.foreign',
    path: (c) => `/staff-ops/classes/${c.foreign.classId}`,
  },
  {
    key: 'staffOps.classes.search',
    path: (c) => `/staff-ops/classes?search=${c.own.tag}`,
  },
  {
    key: 'staffOps.sessions.own',
    path: (c) =>
      `/staff-ops/classes/${c.own.classId}/sessions?month=12&year=2026`,
  },
  { key: 'class.detail.own', path: (c) => `/class/${c.own.classId}` },
  {
    key: 'class.students.own',
    path: (c) => `/class/${c.own.classId}/students`,
  },
  { key: 'class.list.search', path: (c) => `/class?search=${c.own.tag}` },
  { key: 'class.content.own', path: (c) => `/class/${c.own.classId}/content` },
  {
    key: 'class.timeline.own',
    path: (c) => `/class/${c.own.classId}/timeline`,
  },
  {
    key: 'sessions.class.own',
    path: (c) => `/sessions/class/${c.own.classId}?month=12&year=2026`,
  },
  // Học sinh — CSKH chỉ học sinh mình chăm.
  { key: 'student.detail.own', path: (c) => `/student/${c.own.studentId}` },
  {
    key: 'student.detail.foreign',
    path: (c) => `/student/${c.foreign.studentId}`,
  },
  {
    key: 'student.wallet.own',
    path: (c) => `/student/${c.own.studentId}/wallet-history`,
  },
  { key: 'student.list.search', path: (c) => `/student?search=${c.own.tag}` },
  // Nhân sự — xem chính mình vs người khác.
  {
    key: 'customerCare.students.self',
    path: (c) => `/customer-care/staff/${c.own.staffId}/students`,
  },
  {
    key: 'customerCare.students.foreign',
    path: (c) => `/customer-care/staff/${c.foreign.staffId}/students`,
  },
  {
    key: 'trainingManager.classes.self',
    path: (c) =>
      `/training-manager/staff/${c.own.staffId}/managed-classes?month=2026-12`,
  },
  {
    key: 'training.tutor.foreign',
    path: (c) => `/training/tutors/${c.foreign.staffId}`,
  },
  { key: 'staff.detail.foreign', path: (c) => `/staff/${c.foreign.staffId}` },
  { key: 'saleCsTeam.members', path: () => '/sale-cs-team/members' },
  { key: 'lessonPlanTeam.members', path: () => '/lesson-plan-team/members' },
  // Giáo án / khoá học / thông báo / hồ sơ của mình.
  { key: 'course.detail', path: (c) => `/courses/${c.courseId}` },
  { key: 'lesson.work', path: () => '/lesson-work' },
  { key: 'notifications', path: () => '/notifications' },
  { key: 'me.staffDetail', path: () => '/users/me/staff-detail' },
];

type Violation = UnionLawViolation<StaffRole>;

interface ViolationRule {
  /** Mô tả ngắn, hiện trong tên bài test. */
  title: string;
  match: (v: Violation) => boolean;
}

const hasAll = (v: Violation, ...roles: StaffRole[]) =>
  roles.every((role) => v.roles.includes(role));
const hasAny = (v: Violation, ...roles: StaffRole[]) =>
  roles.some((role) => v.roles.includes(role));
/** Mất quyền / mất trường mà một role đơn trong bộ có. */
const lost = (v: Violation) => !v.got && v.expected;
/** Thừa quyền / thừa trường mà không role đơn nào có. */
const gained = (v: Violation) => v.got && !v.expected;

const STAFF_OPS_FINANCE_FIELD =
  /^has:staffOps\..*\.(?:allowancePerSessionPerStudent|trainingManagerRatePercent|operatingDeductionRatePercent|sessionTuitionTotal|tuitionPackageSource|teacherOperatingDeductionRatePercent|teacherPaymentStatus|teacherTaxDeductionRatePercent|trainingManagerTaxDeductionRatePercent)$/;

/**
 * Lỗi đã biết (chưa sửa). Bài chính bỏ qua vi phạm khớp luật ở đây; mỗi lỗi có bài
 * `it.failing` riêng — sửa xong → bài đó đỏ → xoá mục tương ứng.
 *
 * Khớp theo **cả key lẫn bộ role**, không chỉ key: cùng một trường có thể vỡ vì lỗi
 * khác ở bộ role khác, lỗi mới đó vẫn phải làm bài chính đỏ.
 */
const KNOWN_BUGS: readonly ViolationRule[] = [
  {
    title:
      'staff-ops: góc nhìn Kế toán thu/chi đè quyền role khác — gia sư/CSKH/Quản lý lớp/TB Đào tạo kiêm Kế toán bị che lương hoặc học phí mà role kia thấy',
    match: (v) =>
      lost(v) &&
      STAFF_OPS_FINANCE_FIELD.test(v.key) &&
      hasAny(v, StaffRole.accountant_income, StaffRole.accountant_expense),
  },
  {
    title:
      'staff-ops: chế độ gia sư thắng chế độ CSKH — CSKH kiêm gia sư mất dữ liệu học sinh mình chăm sóc ở lớp mình dạy',
    match: (v) =>
      lost(v) &&
      /^(?:has|is):staffOps\.class\.(?:own|foreign)\.students\[\]\./.test(
        v.key,
      ) &&
      hasAll(v, StaffRole.teacher, StaffRole.customer_care),
  },
  {
    title:
      'staff-ops: chế độ CSKH thắng chế độ Quản lý lớp / TB Đào tạo — người kiêm CSKH mất % trợ cấp quản lý lớp',
    match: (v) =>
      lost(v) &&
      v.key === 'has:staffOps.class.own.trainingManagerRatePercent' &&
      hasAll(v, StaffRole.customer_care) &&
      hasAny(v, StaffRole.training, StaffRole.training_head),
  },
  {
    title:
      'staff-ops: Kế toán thu kiêm TP Sale & CSKH thấy lương gia sư (không role đơn nào thấy) — góc nhìn tài chính coi TP Sale là `full`',
    match: (v) =>
      gained(v) &&
      v.key.startsWith('has:staffOps.') &&
      hasAll(v, StaffRole.accountant_income, StaffRole.sale_customer_care_head),
  },
];

/**
 * Vi phạm chấp nhận được — «thừa» theo từng route nhưng **không lộ thêm thông tin**:
 * một role mở cửa route, role kia mang góc nhìn dữ liệu mà chính nó đã thấy ở route
 * khác. Ghi rõ route nào chứng minh. Khớp hẹp (key + bộ role) như `KNOWN_BUGS`.
 */
const ACCEPTED: readonly ViolationRule[] = [
  {
    // TB Đào tạo bị 403 ở /sessions/class nhưng thấy đúng các trường lương này ở
    // /staff-ops/classes/:id/sessions. Kiêm role mở được route (Kế toán thu, TP Sale)
    // → góc nhìn lớp của TB Đào tạo (`expense`) áp vào → thấy lương.
    title: 'TB Đào tạo + role mở /sessions/class thấy lương buổi học',
    match: (v) =>
      gained(v) &&
      /^has:sessions\.class\.own\[\]\.(?:teacher|trainingManager)\w*$/.test(
        v.key,
      ) &&
      hasAll(v, StaffRole.training_head),
  },
  {
    // TP Sale & CSKH bị 403 ở staff-ops nhưng thấy học phí lớp ở /class/:id.
    // Kế toán chi mở cửa staff-ops → góc nhìn `full` của TP Sale áp vào → thấy học phí.
    title: 'Kế toán chi + TP Sale & CSKH thấy học phí ở staff-ops',
    match: (v) =>
      gained(v) &&
      /^has:staffOps\..*\.(?:sessionTuitionTotal|tuitionPackageSource)$/.test(
        v.key,
      ) &&
      hasAll(
        v,
        StaffRole.accountant_expense,
        StaffRole.sale_customer_care_head,
      ),
  },
];

const DENY_VALUE_PATTERN =
  /^is:(?:.*\.)?(?:is|can)?(?:lock|locked|readOnly|readonly|hidden|disabled|deny|denied|restricted|forbidden)\w*$|^is:.*(?:Locked|ReadOnly|Hidden|Disabled)$/i;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_KEY = /^\d{4}-\d{2}(-\d{2})?/;

function normalizeKey(key: string): string {
  if (UUID.test(key)) return '<uuid>';
  if (DATE_KEY.test(key)) return '<date>';
  return key;
}

/** Trường có mặt (khác null) + boolean = true, tới độ sâu 4; mảng gộp khoá mọi phần tử. */
function shapeFlags(value: unknown, path: string, flags: Flags, depth = 0) {
  if (depth > 4 || value === null || value === undefined) return;
  if (Array.isArray(value)) {
    for (const item of value) shapeFlags(item, `${path}[]`, flags, depth + 1);
    return;
  }
  if (typeof value !== 'object') return;
  for (const [rawKey, child] of Object.entries(value)) {
    if (child === null || child === undefined) continue;
    const childPath = `${path}.${normalizeKey(rawKey)}`;
    flags[`has:${childPath}`] = true;
    if (child === true) flags[`is:${childPath}`] = true;
    shapeFlags(child, childPath, flags, depth + 1);
  }
}

const roleKey = (roles: readonly string[]) =>
  [...roles].sort().join('+') || '∅';

async function mapPool<T, R>(
  items: readonly T[],
  limit: number,
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await run(items[index]);
      }
    }),
  );
  return results;
}

describe('E2E RBAC — người kiêm nhiều role qua HTTP thật', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  const jwt = new JwtService();
  const runId = Date.now().toString(36);

  /** roleKey → (route → cờ). */
  const flagsByActor = new Map<string, Flags>();
  /** roleKey → (route → HTTP status). */
  const statusByActor = new Map<string, Record<string, number>>();
  const serverErrors: string[] = [];
  /** 400 = seed hoặc tham số route sai, không phải quyết định quyền. */
  const badRequests: string[] = [];

  const sets = roleSetsToCheck(STAFF_ROLES, {
    exhaustiveUpTo: 2,
    sampleCount: SAMPLE_COUNT,
    sampleSize: [3, 9],
    seed: SEED,
  });
  const actorRoleSets: StaffRole[][] = [
    [],
    ...STAFF_ROLES.map((role) => [role]),
    ...sets,
  ].filter(
    (roles, index, all) =>
      all.findIndex((other) => roleKey(other) === roleKey(roles)) === index,
  );

  async function assertThrowawayDatabase() {
    const foreignUsers = await prisma.user.count({
      where: { NOT: { email: { endsWith: '@rbac-e2e.test' } } },
    });
    if (foreignUsers > 0) {
      throw new Error(
        `DB có ${foreignUsers} user không phải dữ liệu E2E — từ chối seed. ` +
          'Dùng Postgres trắng (xem docs/ops/CI.md).',
      );
    }
  }

  async function seedWorld(
    index: number,
    roles: StaffRole[],
    courseId: string,
    roleType: UserRole = UserRole.staff,
  ): Promise<World> {
    const tag = `r${runId}n${String(index).padStart(3, '0')}z`;
    const world: World = {
      userId: randomUUID(),
      staffId: generateStaffId(),
      classId: generateClassId(),
      studentId: generateStudentId(),
      tag,
    };
    await prisma.user.create({
      data: {
        id: world.userId,
        email: `${tag}@rbac-e2e.test`,
        accountHandle: tag,
        roleType,
        status: 'active',
        first_name: 'RBAC',
        last_name: tag,
      },
    });
    await prisma.staffInfo.create({
      data: {
        id: world.staffId,
        userId: world.userId,
        roles,
        status: 'active',
      },
    });
    await prisma.class.create({
      data: {
        id: world.classId,
        name: `Lớp RBAC ${tag}`,
        courseId,
        allowancePerSessionPerStudent: 50000,
        trainingManagerStaffId: world.staffId,
        trainingManagerRatePercent: 10,
      },
    });
    await prisma.classTeacher.create({
      data: {
        classId: world.classId,
        teacherId: world.staffId,
        status: 'active',
      },
    });
    await prisma.studentInfo.create({
      data: { id: world.studentId, fullName: `Học sinh RBAC ${tag}` },
    });
    await prisma.studentClass.create({
      data: {
        studentId: world.studentId,
        classId: world.classId,
        status: 'active',
      },
    });
    await prisma.customerCareService.create({
      data: {
        studentId: world.studentId,
        staffId: world.staffId,
        profitPercent: 0.1,
      },
    });
    await prisma.session.create({
      data: {
        classId: world.classId,
        teacherId: world.staffId,
        date: new Date('2026-12-01T00:00:00.000Z'),
      },
    });
    return world;
  }

  function cookieFor(world: World, roleType: UserRole) {
    const token = jwt.sign(
      { id: world.userId, accountHandle: world.tag, roleType },
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: '1h' },
    );
    return `access_token=${token}`;
  }

  async function probe(world: World, ctx: RouteCtx, roleType: UserRole) {
    const cookie = cookieFor(world, roleType);
    const flags: Flags = {};
    const statuses: Record<string, number> = {};
    for (const route of ROUTES) {
      const res = await request(baseUrl)
        .get(route.path(ctx))
        .set('Cookie', cookie);
      statuses[route.key] = res.status;
      if (res.status === 400) {
        badRequests.push(`${route.key} 400: ${JSON.stringify(res.body)}`);
      }
      if (res.status >= 500) {
        serverErrors.push(
          `${route.key} ${res.status}: ${JSON.stringify(res.body)}`,
        );
      }
      if (res.status < 200 || res.status >= 300) continue;
      flags[`ok:${route.key}`] = true;
      shapeFlags(res.body, route.key, flags);
      const text = JSON.stringify(res.body ?? '');
      if (text.includes(ctx.own.classId))
        flags[`mentions:${route.key}.ownClass`] = true;
      if (text.includes(ctx.own.studentId))
        flags[`mentions:${route.key}.ownStudent`] = true;
    }
    return { flags, statuses };
  }

  beforeAll(async () => {
    // PrismaService bật log mọi query — vài chục nghìn dòng, chỉ giữ lỗi.
    const log = console.log.bind(console) as (...args: unknown[]) => void;
    jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      if (typeof args[0] === 'string' && /^prisma:(query|info)/.test(args[0])) {
        return;
      }
      log(...args);
    });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication({ logger: ['error'] });
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    prisma = app.get(PrismaService);
    await assertThrowawayDatabase();
    await app.listen(0, '127.0.0.1');
    baseUrl = (await app.getUrl()).replace('[::1]', '127.0.0.1');

    const course = await prisma.course.create({
      data: { name: `Khoá RBAC ${runId}` },
    });
    const foreign = await seedWorld(
      999,
      [StaffRole.teacher, StaffRole.customer_care, StaffRole.training],
      course.id,
    );

    const worlds = new Map<string, World>();
    for (const [index, roles] of actorRoleSets.entries()) {
      worlds.set(roleKey(roles), await seedWorld(index, roles, course.id));
    }
    const adminWorld = await seedWorld(998, [], course.id, UserRole.admin);

    const actors = [
      ...actorRoleSets.map((roles) => ({
        key: roleKey(roles),
        world: worlds.get(roleKey(roles)) as World,
        roleType: UserRole.staff,
      })),
      { key: '@admin', world: adminWorld, roleType: UserRole.admin },
    ];
    await mapPool(actors, CONCURRENCY, async (actor) => {
      const result = await probe(
        actor.world,
        { own: actor.world, foreign, courseId: course.id },
        actor.roleType,
      );
      flagsByActor.set(actor.key, result.flags);
      statusByActor.set(actor.key, result.statuses);
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  let cachedViolations: Violation[] | undefined;
  function allViolations(): Violation[] {
    if (cachedViolations) return cachedViolations;
    const evaluate = (roles: readonly StaffRole[]) => {
      const flags = flagsByActor.get(roleKey(roles));
      if (!flags) throw new Error(`Thiếu actor ${roleKey(roles)}`);
      return flags;
    };
    // Cờ `has:`/`is:`/`mentions:` chỉ có nghĩa khi route vào được (2xx).
    const denyScope: Record<string, string> = {};
    for (const flags of flagsByActor.values()) {
      for (const key of Object.keys(flags)) {
        if (!DENY_VALUE_PATTERN.test(key)) continue;
        const route = ROUTES.find((r) => key.startsWith(`is:${r.key}.`));
        if (route) denyScope[key] = `ok:${route.key}`;
      }
    }
    cachedViolations = findUnionLawViolationDetails({
      universe: STAFF_ROLES,
      sets,
      evaluate,
      denyKeyPattern: DENY_VALUE_PATTERN,
      denyScope,
    });
    return cachedViolations;
  }
  const matchesAny = (rules: readonly ViolationRule[]) => (v: Violation) =>
    rules.some((rule) => rule.match(v));

  it('đã probe đủ actor và route', () => {
    expect(flagsByActor.size).toBe(actorRoleSets.length + 1);
    // Ít nhất Admin phải vào được mọi route — nếu không, seed hoặc route hỏng.
    expect([...new Set(badRequests)]).toEqual([]);
  });

  it('không có lỗi 5xx', () => {
    expect([...new Set(serverErrors)]).toEqual([]);
  });

  it('quyền hợp = hợp quyền từng role (status + trường + phạm vi)', () => {
    const found = allViolations()
      .filter((v) => !matchesAny(KNOWN_BUGS)(v) && !matchesAny(ACCEPTED)(v))
      .map((v) => v.message);
    // Báo cáo đầy đủ cho CI (artifact) / phân tích ở máy.
    if (process.env.RBAC_E2E_REPORT) {
      writeFileSync(
        process.env.RBAC_E2E_REPORT,
        JSON.stringify(
          {
            seed: SEED,
            sampleCount: SAMPLE_COUNT,
            violations: found,
            knownBugs: KNOWN_BUGS.map((rule) => ({
              title: rule.title,
              violations: allViolations()
                .filter(rule.match)
                .map((v) => v.message),
            })),
            accepted: allViolations()
              .filter(matchesAny(ACCEPTED))
              .map((v) => v.message),
            statuses: Object.fromEntries(statusByActor),
            flags: Object.fromEntries(flagsByActor),
          },
          null,
          2,
        ),
      );
    }
    // Seed nằm trong diff khi đỏ → chạy lại đúng bộ mẫu bằng RBAC_MATRIX_SEED.
    expect({ seed: SEED, violations: found }).toEqual({
      seed: SEED,
      violations: [],
    });
  });

  // Bộ 2 role luôn được xét đủ (exhaustiveUpTo: 2) nên mỗi lỗi dưới đây tái hiện ở
  // mọi seed — `it.failing` không chập chờn theo mẫu ngẫu nhiên.
  for (const rule of KNOWN_BUGS) {
    it.failing(`LỖI ĐÃ BIẾT: ${rule.title}`, () => {
      expect(
        allViolations()
          .filter(rule.match)
          .map((v) => v.message),
      ).toEqual([]);
    });
  }

  it('bảng vàng: status theo từng role đơn', () => {
    const actors = ['@admin', '∅', ...STAFF_ROLES];
    const table = ROUTES.map((route) => {
      const cells = actors.map(
        (actor) => `${actor}=${statusByActor.get(actor)?.[route.key]}`,
      );
      return `${route.key}: ${cells.join(' ')}`;
    });
    expect(table.join('\n')).toMatchSnapshot();
  });
});
