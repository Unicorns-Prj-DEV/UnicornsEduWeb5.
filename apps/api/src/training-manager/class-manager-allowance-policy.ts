import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { StaffRole } from 'generated/enums';
import { SALE_CS_HEAD_ROLE } from 'src/common/sale-cs-head-access';
import {
  assertNotEditingOwnCompensation,
  type StaffPolicyActor,
} from 'src/common/staff-role-policy';

/**
 * Quyền trên «Quản lý lớp» của lớp (biên bản 12/11/2026 mục 5.2, 6, 7).
 *
 * - **Giao / gỡ Quản lý lớp + % trợ cấp quản lý của lớp**
 *   (`classes.training_manager_rate_percent`, lúc tạo lớp và
 *   `PATCH /class/:id/training-manager`): Admin, **Trưởng ban Đào tạo** và
 *   **Trưởng phòng Sale & CSKH** trên mọi lớp (12/2026, nới từ #277). Hai role
 *   trưởng được gán **chính mình** làm Quản lý lớp và tự nhập % của mình —
 *   một trường hợp của «Role trưởng tự chỉnh mức của mình» (01/01/2027).
 * - **% trợ cấp quản lý trên từng buổi** (`sessions.training_manager_rate_percent`):
 *   chỉ Admin (CONTEXT «Quản lý lớp», 24/12/2026 — thu lại quyền đã mở cho
 *   Trưởng ban Đào tạo ngày 09/12: % từng buổi là thu nhập cá nhân của Quản lý
 *   lớp, Trưởng ban không xem được nên không sửa).
 * - **Gán Quản lý lớp bắt buộc kèm % > 0** (12/2026): trước đây gán được với %
 *   trống → snapshot buổi học rỗng, quản lý không nhận trợ cấp (VIP24 JP,
 *   BASIC 25 IT). Xem `assertTrainingManagerRateRequired`.
 */

/** % trợ cấp quản lý trên **từng buổi**: chỉ Admin (24/12/2026). */
export function canEditClassManagerAllowanceRate(
  actor: Pick<StaffPolicyActor, 'isAdmin'>,
): boolean {
  return actor.isAdmin;
}

/** Giao / gỡ Quản lý lớp và sửa % trợ cấp quản lý **mức lớp** (kể cả của mình). */
export function canAssignClassManager(
  actor: Pick<StaffPolicyActor, 'isAdmin' | 'roles'>,
): boolean {
  return (
    actor.isAdmin ||
    actor.roles.includes(StaffRole.training_head) ||
    actor.roles.includes(SALE_CS_HEAD_ROLE)
  );
}

export const CLASS_MANAGER_ASSIGN_FORBIDDEN_MESSAGE =
  'Chỉ Admin, Trưởng ban Đào tạo hoặc Trưởng phòng Sale & CSKH được giao / gỡ Quản lý lớp.';

export const CLASS_MANAGER_OPTIONS_FORBIDDEN_MESSAGE =
  'Chỉ Admin, Trưởng ban Đào tạo hoặc Trưởng phòng Sale & CSKH được xem danh sách chọn Quản lý lớp.';

export const CLASS_MANAGER_RATE_FORBIDDEN_MESSAGE =
  'Chỉ Admin được sửa % trợ cấp quản lý lớp trên từng buổi.';

export const CLASS_MANAGER_RATE_REQUIRED_MESSAGE =
  'Phải nhập % trợ cấp quản lý lớp (lớn hơn 0) khi giao Quản lý lớp.';

/**
 * @param managerStaffIds Quản lý lớp bị ảnh hưởng bởi lần sửa % (cũ và mới) —
 *   chặn non-Admin tự sửa % trợ cấp của chính mình.
 */
export function assertCanEditClassManagerAllowanceRate(
  actor: StaffPolicyActor,
  managerStaffIds: Iterable<string | null | undefined> = [],
): void {
  if (!canEditClassManagerAllowanceRate(actor)) {
    throw new ForbiddenException(CLASS_MANAGER_RATE_FORBIDDEN_MESSAGE);
  }
  assertNotEditingOwnCompensation(actor, managerStaffIds);
}

/**
 * Lớp có Quản lý lớp thì % phải > 0. Lớp không có quản lý thì % bỏ qua.
 * `rate` đã qua `normalizeTrainingManagerRatePercent` (null = trống/không hợp lệ).
 */
export function assertTrainingManagerRateRequired(
  staffId: string | null | undefined,
  rate: number | null | undefined,
): void {
  if (staffId && !(rate != null && rate > 0)) {
    throw new BadRequestException(CLASS_MANAGER_RATE_REQUIRED_MESSAGE);
  }
}

/**
 * `PATCH /class/:id/training-manager` nhận cả người quản lý lẫn % mức lớp.
 * Admin + hai role trưởng làm được cả hai, kể cả gán chính mình và tự nhập %
 * của mình (12/2026). Role khác → 403.
 */
export function assertClassTrainingManagerUpdateAllowed(
  actor: StaffPolicyActor,
): void {
  if (!canAssignClassManager(actor)) {
    throw new ForbiddenException(CLASS_MANAGER_ASSIGN_FORBIDDEN_MESSAGE);
  }
}
