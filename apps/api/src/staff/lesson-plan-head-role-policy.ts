import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { StaffRole } from 'generated/enums';
import { PRIVILEGED_STAFF_ROLES } from 'src/common/staff-role-policy';
import { diffManagedRoles } from './managed-role-change';

/**
 * Trưởng ban Chuyên môn (`lesson_plan_head`) và cấp dưới (CONTEXT.md «Cấp dưới
 * của Trưởng ban Chuyên môn», 12/2026).
 *
 * Cấp dưới = nhân sự mang role `lesson_plan`, không phải chính mình, không phải
 * Admin (role `admin` hoặc `users.role_type = admin`), không giữ role trưởng
 * nào. Trưởng ban Chuyên môn xem danh sách cấp dưới và sản phẩm từng người
 * (thống kê, danh sách output kèm chi phí từng output, trạng thái thanh toán
 * chỉ đọc) — không xem tổng chưa thanh toán, % chia doanh thu hay thu nhập khác.
 * Từ 25/12/2026 bật/tắt role `lesson_plan` của nhân sự khác
 * (`planLessonPlanHeadRoleChange`, `PATCH /lesson-plan-team/members/:id/roles`).
 */
export const LESSON_PLAN_HEAD_MANAGEABLE_ROLES: readonly StaffRole[] = [
  StaffRole.lesson_plan,
];

export interface LessonPlanHeadTarget {
  /** `null` khi người xem không có hồ sơ nhân sự (Admin hệ thống). */
  actorStaffId: string | null;
  targetStaffId: string;
  targetRoles: readonly StaffRole[];
  /** `users.role_type = admin`. */
  targetIsAdminAccount: boolean;
}

export function isLessonPlanTeamMember(
  roles: readonly StaffRole[] | null | undefined,
): boolean {
  return (
    roles?.some((role) => LESSON_PLAN_HEAD_MANAGEABLE_ROLES.includes(role)) ??
    false
  );
}

/** Phần role Trưởng ban Chuyên môn được thấy: chỉ `lesson_plan`. */
export function pickLessonPlanTeamRoles(
  roles: readonly StaffRole[] | null | undefined,
): StaffRole[] {
  return (roles ?? []).filter((role) =>
    LESSON_PLAN_HEAD_MANAGEABLE_ROLES.includes(role),
  );
}

function isSelf(target: LessonPlanHeadTarget): boolean {
  return (
    Boolean(target.actorStaffId) && target.actorStaffId === target.targetStaffId
  );
}

/** Admin (role hoặc tài khoản) hay người giữ role trưởng: không với tới. */
function isProtectedTarget(target: LessonPlanHeadTarget): boolean {
  return (
    target.targetIsAdminAccount ||
    target.targetRoles.some((role) => PRIVILEGED_STAFF_ROLES.includes(role))
  );
}

export function isLessonPlanHeadSubordinate(
  target: LessonPlanHeadTarget,
): boolean {
  if (isSelf(target) || isProtectedTarget(target)) {
    return false;
  }
  return isLessonPlanTeamMember(target.targetRoles);
}

/**
 * Trưởng ban Chuyên môn bật/tắt role Ban Chuyên môn (`lesson_plan`) của nhân sự
 * khác (quyết định 25/12/2026, cùng khuôn `planTrainingHeadRoleChange`).
 * `requestedRoles` là trạng thái đích của `lesson_plan`; role khác giữ nguyên.
 * - Tự chỉnh, target Admin / mang role trưởng → 403.
 * - Body có role khác `lesson_plan` → 403.
 * - Người chưa có `lesson_plan` là ứng viên: chỉ được bật, gửi «không đổi» → 403.
 * - Bỏ role cuối cùng → 400.
 */
export function planLessonPlanHeadRoleChange(
  params: LessonPlanHeadTarget & { requestedRoles: readonly StaffRole[] },
): { nextRoles: StaffRole[]; added: StaffRole[]; removed: StaffRole[] } {
  if (isSelf(params)) {
    throw new ForbiddenException('Không thể tự chỉnh role của chính mình.');
  }
  if (isProtectedTarget(params)) {
    throw new ForbiddenException(
      'Không được chỉnh role của Admin hoặc nhân sự mang role trưởng.',
    );
  }
  if (
    params.requestedRoles.some(
      (role) => !LESSON_PLAN_HEAD_MANAGEABLE_ROLES.includes(role),
    )
  ) {
    throw new ForbiddenException(
      'Trưởng ban Chuyên môn chỉ được bật/tắt role Ban Chuyên môn.',
    );
  }

  const plan = diffManagedRoles({
    targetRoles: params.targetRoles,
    requestedRoles: params.requestedRoles,
    manageableRoles: LESSON_PLAN_HEAD_MANAGEABLE_ROLES,
  });
  if (!isLessonPlanTeamMember(params.targetRoles) && plan.added.length === 0) {
    throw new ForbiddenException(
      'Nhân sự chưa thuộc Ban Chuyên môn — chỉ được bật role cho họ.',
    );
  }
  if (plan.nextRoles.length === 0) {
    throw new BadRequestException('Nhân sự phải còn ít nhất một role.');
  }

  return plan;
}
