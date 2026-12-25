jest.mock('src/calendar/calendar.service', () => ({
  CalendarService: class CalendarServiceMock {},
}));

import 'reflect-metadata';
import { StaffRole, UserRole } from 'generated/enums';
import {
  findUnionLawViolations,
  roleSetsToCheck,
  setToFlags,
  type Flags,
} from '../../test/rbac/union-law';
import {
  allowedCreateClassFields,
  canAssignScheduleSlotTeachers,
  canSetScheduleEffectiveFrom,
  canWriteClassInfo,
  CLASS_WRITE_FIELD_LABELS,
  resolveClassWriteScope,
} from 'src/class/class-write-field-policy';
import { ClassController } from 'src/class/class.controller';
import {
  canSeeClassStudentContactsOnAdminRoutes,
  canSeeClassStudentWalletOnAdminRoutes,
  resolveAccountantFinanceView,
  resolveAdminClassFinanceView,
  seesAllTrainingManagerAllowance,
  type AccountantFinanceView,
} from 'src/common/accountant-finance-redaction.util';
import { hasSaleCsHeadAccess } from 'src/common/sale-cs-head-access';
import {
  assertSessionDeleteAllowed,
  assertStaffCreateAllowed,
  assertStaffRoleChangeAllowed,
  PRIVILEGED_STAFF_ROLES,
  resolveHeadCreatableStaffRoles,
  type StaffPolicyActor,
} from 'src/common/staff-role-policy';
import { hasTrainingAccess } from 'src/common/training-access';
import {
  canAssignClassManager,
  canEditClassManagerAllowanceRate,
} from 'src/training-manager/class-manager-allowance-policy';
import { ALLOW_STAFF_ROLES_ON_ADMIN_KEY } from './decorators/allow-staff-roles-on-admin.decorator';

/**
 * Luật hợp quyền ở tầng **policy** (CI `rbac`): mỗi hàm quyền thuần nhận bộ
 * role của nhân sự phải cho kết quả = hợp kết quả từng role đơn. Bổ sung cho
 * `rbac-role-union.spec.ts` (tầng route): vào được route rồi, cờ trong service
 * (được sửa trường nào, thấy phần tài chính nào…) cũng không được phụ thuộc
 * vào «role ưu tiên» — lỗi kiểu `tier === accountant` hay `if/else` theo một
 * role là thứ spec này bắt.
 *
 * Hàm assert (ném lỗi) được quy về cờ `allowed = không ném`.
 */

const STAFF_ROLES = Object.values(StaffRole);
const SEED = Number(process.env.RBAC_MATRIX_SEED ?? 20261225) || 20261225;
const SETS = roleSetsToCheck(STAFF_ROLES, {
  exhaustiveUpTo: 3,
  sampleCount: 200,
  sampleSize: [4, 9],
  seed: SEED,
});

const ACTOR_ID = 'staff-actor';
const OTHER_ID = 'staff-other';

function actorOf(roles: readonly StaffRole[]): StaffPolicyActor {
  return {
    isAdmin: roles.includes(StaffRole.admin),
    staffId: ACTOR_ID,
    roles: [...roles],
  };
}

function allows(run: () => void): boolean {
  try {
    run();
    return true;
  } catch {
    return false;
  }
}

/** Trường tạo lớp ứng viên: nhãn đã biết ∪ mọi trường role đơn nào đó được gửi. */
const CREATE_FIELD_CANDIDATES = (() => {
  const fields = new Set(Object.keys(CLASS_WRITE_FIELD_LABELS));
  for (const role of STAFF_ROLES) {
    const allowed = allowedCreateClassFields(
      resolveClassWriteScope(actorOf([role])),
    );
    if (allowed !== 'all') allowed.forEach((field) => fields.add(field));
  }
  return [...fields].sort();
})();

/** Role thường (không phải role trưởng / Admin) để thử đổi role người khác. */
const ORDINARY_ROLES = STAFF_ROLES.filter(
  (role) => !PRIVILEGED_STAFF_ROLES.includes(role),
);

function staffPolicyFlags(roles: readonly StaffRole[]): Flags {
  const actor = actorOf(roles);
  const scope = resolveClassWriteScope(actor);
  const flags: Flags = {
    canWriteClassInfo: canWriteClassInfo(scope),
    canSetScheduleEffectiveFrom: canSetScheduleEffectiveFrom(actor),
    canAssignScheduleSlotTeachers: canAssignScheduleSlotTeachers(actor, null),
    canAssignScheduleSlotTeachersAsManager: canAssignScheduleSlotTeachers(
      actor,
      ACTOR_ID,
    ),
    canAssignClassManager: canAssignClassManager(actor),
    canEditClassManagerAllowanceRate: canEditClassManagerAllowanceRate(actor),
    hasTrainingAccess: hasTrainingAccess(roles),
    hasSaleCsHeadAccess: hasSaleCsHeadAccess(roles),
    canSeeClassStudentContacts: canSeeClassStudentContactsOnAdminRoutes(
      UserRole.staff,
      roles,
    ),
    canSeeClassStudentWallet: canSeeClassStudentWalletOnAdminRoutes(
      UserRole.staff,
      roles,
    ),
    seesAllTrainingManagerAllowance: seesAllTrainingManagerAllowance(
      UserRole.staff,
      roles,
    ),
    canCreateStaffWithoutRoles: allows(() =>
      assertStaffCreateAllowed(actor, { roles: [] }),
    ),
    canCreateStaffWithRevenueShare: allows(() =>
      assertStaffCreateAllowed(actor, { roles: [], revenueSharePercent: 10 }),
    ),
    canDeleteUnlockedSession: allows(() =>
      assertSessionDeleteAllowed(actor, { isPaymentLocked: false }),
    ),
    canDeleteLockedSession: allows(() =>
      assertSessionDeleteAllowed(actor, { isPaymentLocked: true }),
    ),
  };

  const createFields = allowedCreateClassFields(scope);
  for (const field of CREATE_FIELD_CANDIDATES) {
    flags[`createClassField.${field}`] =
      createFields === 'all' || createFields.has(field);
  }
  setToFlags('headCreatableRole', resolveHeadCreatableStaffRoles(roles), flags);
  for (const role of STAFF_ROLES) {
    flags[`createStaffWithRole.${role}`] = allows(() =>
      assertStaffCreateAllowed(actor, { roles: [role] }),
    );
    flags[`grantRoleToOther.${role}`] = allows(() =>
      assertStaffRoleChangeAllowed(actor, {
        targetStaffId: OTHER_ID,
        previousRoles: [],
        nextRoles: [role],
      }),
    );
  }
  for (const role of ORDINARY_ROLES) {
    // Bớt role thường của chính mình luôn được (luật 2) — kiểm không role nào
    // làm mất quyền này.
    flags[`dropOwnRole.${role}`] = allows(() =>
      assertStaffRoleChangeAllowed(actor, {
        targetStaffId: ACTOR_ID,
        previousRoles: [role],
        nextRoles: [],
      }),
    );
  }
  return flags;
}

/** Cờ «thấy phần học phí / phần lương» từ một góc nhìn tài chính. */
function financeFlags(view: AccountantFinanceView, prefix: string): Flags {
  return {
    [`${prefix}.seesTuition`]: view === 'full' || view === 'income',
    [`${prefix}.seesTeacherPay`]: view === 'full' || view === 'expense',
  };
}

/** Staff role vào được route admin `GET /class/:id` (đọc từ decorator thật). */
const CLASS_ADMIN_ROUTE_ROLES: readonly StaffRole[] = [
  StaffRole.admin,
  ...((Reflect.getMetadata(
    ALLOW_STAFF_ROLES_ON_ADMIN_KEY,
    // eslint-disable-next-line @typescript-eslint/unbound-method -- chỉ đọc metadata, không gọi.
    ClassController.prototype.getClassById,
  ) as StaffRole[] | undefined) ?? []),
];

function reportViolations(violations: string[], title: string) {
  if (violations.length > 0) {
    // In seed để tái lập mẫu ngẫu nhiên khi nightly đỏ.
    console.error(
      `${title} — seed ${SEED}, ${violations.length} vi phạm:\n` +
        violations.slice(0, 40).join('\n'),
    );
  }
  expect(violations).toEqual([]);
}

describe('RBAC tổ hợp role — policy thuần (hợp quyền)', () => {
  it(`cờ quyền nhân sự / lớp / tạo nhân sự: ${STAFF_ROLES.length} role, ${SETS.length} bộ (seed ${SEED})`, () => {
    const violations = findUnionLawViolations({
      universe: STAFF_ROLES,
      sets: SETS,
      evaluate: staffPolicyFlags,
    });
    reportViolations(violations, 'policy nhân sự / lớp');
  });

  it('kiểm kê cờ không rỗng (chặn hàm policy đổi tên mà spec vẫn xanh)', () => {
    const flags = staffPolicyFlags([StaffRole.training_head]);
    expect(flags.canWriteClassInfo).toBe(true);
    expect(flags['createClassField.teacher_ids']).toBe(true);
    expect(Object.keys(flags).length).toBeGreaterThan(40);
    expect(CLASS_ADMIN_ROUTE_ROLES).toEqual(
      expect.arrayContaining([
        StaffRole.admin,
        StaffRole.training_head,
        StaffRole.sale_customer_care_head,
      ]),
    );
  });

  it('góc nhìn tài chính ở route admin của lớp (chỉ role vào được route mới góp quyền)', () => {
    const violations = findUnionLawViolations({
      universe: STAFF_ROLES,
      sets: SETS,
      evaluate: (roles) =>
        roles.some((role) => CLASS_ADMIN_ROUTE_ROLES.includes(role))
          ? financeFlags(
              resolveAdminClassFinanceView(UserRole.staff, roles),
              'classAdmin',
            )
          : {},
    });
    reportViolations(violations, 'góc nhìn tài chính route admin lớp');
  });

  /**
   * LỖI ĐÃ BIẾT (25/12/2026, chưa sửa — chờ người dùng quyết): ở staff-ops
   * (`GET /staff-ops/classes/:id`, lịch sử buổi của gia sư…) góc nhìn tài chính
   * lấy từ `resolveAccountantFinanceView`, hàm này trả `full` cho mọi nhân sự
   * không mang role kế toán. Gia sư thuần → `full` (thấy lương của mình),
   * nhưng gia sư **kiêm Kế toán thu** → `income` → bị che trợ cấp / lương gia
   * sư của chính mình. Thêm role làm mất quyền = trái luật hợp quyền.
   *
   * `it.failing`: CI xanh khi lỗi còn; sửa xong spec này đỏ → bỏ `.failing`.
   */
  it.failing(
    'LỖI ĐÃ BIẾT: góc nhìn tài chính staff-ops — gia sư kiêm Kế toán thu bị che lương của mình',
    () => {
      const violations = findUnionLawViolations({
        universe: STAFF_ROLES,
        sets: SETS,
        evaluate: (roles) =>
          financeFlags(
            resolveAccountantFinanceView(UserRole.staff, roles),
            'staffOps',
          ),
      });
      expect(violations).toEqual([]);
    },
  );
});
