jest.mock('src/calendar/calendar.service', () => ({
  CalendarService: class CalendarServiceMock {},
}));

import 'reflect-metadata';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  StaffRole,
  StaffStatus,
  StudentStatus,
  UserRole,
} from 'generated/enums';
import {
  listRoutes,
  loadAllControllers,
  type RouteRef,
} from '../../test/rbac/route-inventory';
import {
  findUnionLawViolations,
  roleSetsToCheck,
  type Flags,
} from '../../test/rbac/union-law';
import {
  AuthAccessService,
  type ResolvedAuthAccess,
} from './auth-access.service';
import type { CachedAuthIdentity } from './auth-request-context';
import { IS_PUBLIC_KEY } from './constants';
import { RolesGuard } from './guards/roles.guard';

/**
 * Ma trận RBAC tổ hợp role (CI `rbac`): RolesGuard thật × metadata thật của
 * **mọi** route × quyền do AuthAccessService thật tính từ role (chỉ giả
 * Prisma / cache). Kiểm:
 *
 * 1. Luật hợp quyền ở tầng route: nhân sự kiêm nhiều role vào được route ⇔ ít
 *    nhất một role đơn vào được (mọi tổ hợp ≤ 3 role + mẫu ngẫu nhiên 4–8 role
 *    có seed + đủ 13 role). Hồ sơ học sinh tính như một «role» thêm.
 * 2. Ngừng hoạt động: role không còn tác dụng — mọi bộ role cho cùng kết quả.
 * 3. Ma trận role đơn (snapshot): đổi quyền một route nào cũng hiện diff trong PR.
 *
 * Seed mẫu ngẫu nhiên: `RBAC_MATRIX_SEED` (nightly dùng run id); in ra khi đỏ.
 */

type Facet = StaffRole | 'student_profile';

const STAFF_ROLES = Object.values(StaffRole);
const FACETS: Facet[] = [...STAFF_ROLES, 'student_profile'];
const SEED = Number(process.env.RBAC_MATRIX_SEED ?? 20261225) || 20261225;

const reflector = new Reflector();
const guard = new RolesGuard(
  reflector,
  {
    getStaffRoles: () => {
      throw new Error('matrix luôn gắn resolvedAuthAccess vào request');
    },
  } as never,
  {
    resolveForUserId: () => {
      throw new Error('matrix luôn gắn resolvedAuthAccess vào request');
    },
  } as never,
);

type IdentityKind = 'staff' | 'admin_account' | 'student_account' | 'guest';

async function resolveAccess(
  facets: readonly Facet[],
  options: { kind?: IdentityKind; staffStatus?: StaffStatus } = {},
): Promise<ResolvedAuthAccess> {
  const kind = options.kind ?? 'staff';
  const staffRoles = facets.filter(
    (facet): facet is StaffRole => facet !== 'student_profile',
  );
  const hasStudentProfile =
    kind === 'student_account' || facets.includes('student_profile');
  const prisma = {
    user: {
      findUnique: () =>
        Promise.resolve({
          dataProcessingConsentAcceptedAt: null,
          dataProcessingConsentVersion: null,
          staffInfo:
            kind === 'staff'
              ? {
                  id: 'staff-1',
                  status: options.staffStatus ?? StaffStatus.active,
                  _count: { achievements: 0 },
                  achievements: [],
                }
              : null,
          studentInfo: hasStudentProfile
            ? { id: 'student-1', status: StudentStatus.active }
            : null,
        }),
    },
  };
  const identityCache = { getStaffRoles: () => Promise.resolve(staffRoles) };
  const service = new AuthAccessService(
    prisma as never,
    identityCache as never,
  );
  const roleType: Record<IdentityKind, UserRole> = {
    staff: UserRole.staff,
    admin_account: UserRole.admin,
    student_account: UserRole.student,
    guest: UserRole.guest,
  };
  const identity: CachedAuthIdentity = {
    id: 'user-1',
    email: 'user-1@example.com',
    accountHandle: 'user-1',
    roleType: roleType[kind],
    status: 'active',
    requiresPasswordSetup: false,
    avatarPath: null,
  };
  return service.resolveForIdentity(identity);
}

async function canEnter(
  route: RouteRef,
  access: ResolvedAuthAccess,
  roleType: UserRole,
): Promise<boolean> {
  const request = {
    method: route.httpMethod,
    user: {
      id: 'user-1',
      email: 'user-1@example.com',
      accountHandle: 'user-1',
      roleType,
    },
    resolvedAuthAccess: access,
  };
  const context = {
    getHandler: () => route.handler,
    getClass: () => route.controller,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  try {
    return await guard.canActivate(context);
  } catch (error) {
    if (error instanceof ForbiddenException) return false;
    throw error;
  }
}

async function decisionsFor(
  routes: readonly RouteRef[],
  access: ResolvedAuthAccess,
  roleType: UserRole = UserRole.staff,
): Promise<Flags> {
  const flags: Flags = {};
  for (const route of routes) {
    flags[route.key] = await canEnter(route, access, roleType);
  }
  return flags;
}

const setKey = (facets: readonly Facet[]) => [...facets].sort().join('+');

describe('RBAC tổ hợp role — mọi route (RolesGuard thật)', () => {
  const routes = listRoutes(loadAllControllers());
  const sets = roleSetsToCheck(FACETS, {
    exhaustiveUpTo: 3,
    sampleCount: 150,
    sampleSize: [4, 8],
    seed: SEED,
  });
  const decisions = new Map<string, Flags>();

  beforeAll(async () => {
    for (const facets of [[], ...FACETS.map((facet) => [facet]), ...sets]) {
      const key = setKey(facets);
      if (decisions.has(key)) continue;
      decisions.set(
        key,
        await decisionsFor(routes, await resolveAccess(facets)),
      );
    }
  });

  it('kiểm kê đủ route (chặn trường hợp scan controller hỏng mà vẫn xanh)', () => {
    expect(routes.length).toBeGreaterThan(500);
    expect(new Set(routes.map((route) => route.key)).size).toBe(routes.length);
  });

  it(`luật hợp quyền: ${FACETS.length} role, mọi tổ hợp ≤ 3 + 150 mẫu (seed ${SEED})`, () => {
    const violations = findUnionLawViolations<Facet>({
      universe: FACETS,
      sets,
      evaluate: (facets) => decisions.get(setKey(facets)) as Flags,
    });
    if (violations.length) {
      console.error(
        `RBAC_MATRIX_SEED=${SEED} — ${violations.length} vi phạm:\n` +
          violations.slice(0, 40).join('\n'),
      );
    }
    expect(violations.slice(0, 40)).toEqual([]);
  });

  it('nhân sự ngừng hoạt động: role không còn tác dụng ở mọi route', async () => {
    const baseline = await decisionsFor(
      routes,
      await resolveAccess([], { staffStatus: StaffStatus.inactive }),
    );
    const mismatches: string[] = [];
    for (const facets of [
      ...STAFF_ROLES.map((role) => [role]),
      [...STAFF_ROLES],
    ]) {
      const flags = await decisionsFor(
        routes,
        await resolveAccess(facets, { staffStatus: StaffStatus.inactive }),
      );
      for (const route of routes) {
        if (flags[route.key] !== baseline[route.key]) {
          mismatches.push(`${route.key} [${facets.join(', ')}]`);
        }
      }
    }
    expect(mismatches.slice(0, 40)).toEqual([]);
  });

  it('ma trận role đơn khớp snapshot (đổi quyền route phải hiện trong diff PR)', async () => {
    const accounts: Array<[label: string, flags: Flags]> = [];
    for (const [label, kind, roleType] of [
      ['@admin', 'admin_account', UserRole.admin],
      ['@student', 'student_account', UserRole.student],
      ['@guest', 'guest', UserRole.guest],
    ] as const) {
      accounts.push([
        label,
        await decisionsFor(routes, await resolveAccess([], { kind }), roleType),
      ]);
    }
    const staffBase = decisions.get(setKey([])) as Flags;
    const lines = routes
      .map((route) => {
        const isPublic = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
          route.handler as never,
          route.controller as never,
        ]);
        const grantees = staffBase[route.key]
          ? ['*nhân sự']
          : FACETS.filter(
              (facet) => (decisions.get(setKey([facet])) as Flags)[route.key],
            );
        for (const [label, flags] of accounts) {
          if (flags[route.key]) grantees.push(label);
        }
        const who = grantees.join(', ') || '— (không ai)';
        return `${route.httpMethod} ${route.path}  ${route.key}  → ${
          isPublic ? 'public' : who
        }`;
      })
      .sort();
    expect(lines.join('\n')).toMatchSnapshot();
  });
});

describe('harness luật hợp quyền — đối chứng (phải bắt được lỗi thật)', () => {
  it('bắt lỗi check `tier === accountant`: tier chỉ giữ một giá trị theo ưu tiên', async () => {
    const pair: Facet[] = [
      StaffRole.sale_customer_care_head,
      StaffRole.accountant_income,
    ];
    const byKey = new Map<string, Flags>();
    for (const facets of [[], ...pair.map((facet) => [facet]), pair]) {
      const access = await resolveAccess(facets);
      byKey.set(setKey(facets), {
        accountantArea: access.access.admin.tier === 'accountant',
      });
    }
    const violations = findUnionLawViolations<Facet>({
      universe: pair,
      sets: [pair],
      evaluate: (facets) => byKey.get(setKey(facets)) as Flags,
    });
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('accountantArea');
  });
});
