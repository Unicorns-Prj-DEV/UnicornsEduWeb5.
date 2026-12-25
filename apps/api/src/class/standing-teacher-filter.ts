import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '../../generated/client';
import { StaffStatus } from 'generated/enums';

/**
 * Phân công `class_teachers` còn hiệu lực: `status` null hoặc `'active'` (null
 * coi như active, cùng quy tắc `mapTeacherAssignment` của trang lớp admin/staff).
 * Nghỉ dạy theo lớp (`status = 'inactive'`, kết thúc lớp, nhân sự ngừng hoạt
 * động) không khớp. Lưu ý: Prisma `{ status: { not: 'inactive' } }` bỏ sót NULL
 * nên luôn dùng hằng này thay vì tự viết.
 */
export const ACTIVE_CLASS_TEACHER_ASSIGNMENT = {
  OR: [{ status: null }, { status: 'active' }],
} satisfies Prisma.ClassTeacherWhereInput;

/**
 * Gia sư đứng lớp đang hoạt động: phân công `class_teachers` active
 * ({@link ACTIVE_CLASS_TEACHER_ASSIGNMENT}) và nhân sự còn active. Gia sư đã
 * ngừng trên lớp hoặc đã nghỉ không vào danh sách.
 */
export const ACTIVE_STANDING_TEACHER = {
  ...ACTIVE_CLASS_TEACHER_ASSIGNMENT,
  teacher: { status: StaffStatus.active },
} satisfies Prisma.ClassTeacherWhereInput;

/** Cùng quy tắc {@link ACTIVE_CLASS_TEACHER_ASSIGNMENT} cho một dòng đã đọc. */
export function isActiveClassTeacherAssignmentStatus(
  status: string | null | undefined,
): boolean {
  return status == null || status === 'active';
}

/**
 * Vị thế của một gia sư trên một lớp (CONTEXT «Gia sư đứng lớp», «Nghỉ dạy
 * theo lớp»):
 * - `active`: còn phân công → đủ quyền gia sư trên lớp.
 * - `former`: còn dòng `class_teachers` nhưng không active (đã nghỉ dạy lớp) →
 *   chỉ xem thông tin lớp + các buổi do chính mình dạy.
 * - `none`: chưa từng được phân công (hoặc dòng đã bị xoá) → ngoài phạm vi xem.
 */
export type ClassTeacherStanding = 'active' | 'former' | 'none';

export function resolveClassTeacherStanding(
  assignment: { status?: string | null } | null | undefined,
): ClassTeacherStanding {
  if (!assignment) return 'none';
  return isActiveClassTeacherAssignmentStatus(assignment.status)
    ? 'active'
    : 'former';
}

/** Lý do 403 khi gia sư đã nghỉ dạy lớp gọi thao tác / dữ liệu ngoài phần chỉ xem. */
export const FORMER_CLASS_TEACHER_READONLY_MESSAGE =
  'Bạn đã nghỉ dạy lớp này nên chỉ xem được thông tin lớp và các buổi mình đã dạy.';

/**
 * 403 riêng cho gia sư đã nghỉ dạy lớp — giữ nguyên lý do khi các wrapper
 * (vd. `assertClassTeachingAccess`) thay message 403 chung.
 */
export class FormerClassTeacherForbiddenException extends ForbiddenException {
  constructor() {
    super(FORMER_CLASS_TEACHER_READONLY_MESSAGE);
  }
}
