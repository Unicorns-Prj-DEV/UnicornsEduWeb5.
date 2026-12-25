import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { StaffRole, UserRole } from 'generated/enums';
import type { PrismaService } from 'src/prisma/prisma.service';
import { hasSaleCsHeadAccess } from './sale-cs-head-access';
import { hasTrainingAccess } from './training-access';
import {
  FormerClassTeacherForbiddenException,
  resolveClassTeacherStanding,
} from '../class/standing-teacher-filter';

/**
 * Phạm vi của một người trên **Nội dung lớp** (chuyên đề, tiết, lần giao, Kết
 * quả, Bài làm, Đề in) — CONTEXT «Trưởng ban Đào tạo trên lớp», «Trưởng phòng
 * Sale & CSKH trên lớp», «Xem bài làm của học sinh», «Đề in» (24/12/2026).
 *
 * - `manage`: Admin (user admin hoặc staff role `admin`), gia sư active của lớp
 *   (role `teacher` + phân công active — `status` null hoặc `'active'`),
 *   Quản lý lớp, Trưởng ban Đào tạo (mọi lớp). Thêm / gỡ tiết và chuyên đề, ẩn /
 *   khôi phục, sửa lần giao, in Đề in, xem Kết quả, chấm Bài làm.
 * - `view`: Trưởng phòng Sale & CSKH (mọi lớp) — chỉ xem chuyên đề / tiết / lần
 *   giao, Kết quả, Bài làm ở chế độ Xem, in Đề in (cả bản có đáp án).
 * - `none`: ngoài phạm vi xem (Kế toán, CSKH, gia sư lớp khác, lớp không tồn
 *   tại…) → «không tìm thấy» (404), không lộ lớp có tồn tại hay không. Riêng
 *   gia sư đã nghỉ dạy lớp (phân công không active, không role nào khác) →
 *   403 `FORMER_CLASS_TEACHER_READONLY_MESSAGE` ở `assertClassContentView`.
 *
 * Hợp quyền (Kiêm nhiệm role): cấp cao nhất trong các role người đó mang.
 */
export type ClassContentAccessLevel = 'manage' | 'view' | 'none';

export interface ClassContentAccessActor {
  userId: string;
  roleType: UserRole;
}

export const CLASS_CONTENT_NOT_FOUND_MESSAGE = 'Class not found';

/** 403 cho người xem được nội dung lớp (Trưởng phòng) nhưng bấm thao tác sửa. */
export const CLASS_CONTENT_MANAGE_FORBIDDEN_MESSAGE =
  'Bạn chỉ xem được nội dung lớp này. Thêm, gỡ, ẩn tiết hay đổi lịch lần giao cần Admin, gia sư của lớp, Quản lý lớp hoặc Trưởng ban Đào tạo.';

/** 403 khi người chỉ xem (Trưởng phòng) gọi chấm tự luận. */
export const CLASS_CONTENT_GRADE_FORBIDDEN_MESSAGE =
  'Bạn chỉ xem được bài làm của lớp này. Chấm tự luận cần Admin, gia sư của lớp, Quản lý lớp hoặc Trưởng ban Đào tạo.';

type ClassContentAccessPrisma = {
  staffInfo: Pick<PrismaService['staffInfo'], 'findFirst'>;
  classTeacher: Pick<PrismaService['classTeacher'], 'findFirst'>;
  class: Pick<PrismaService['class'], 'findUnique'>;
};

/**
 * Xác định cấp quyền nội dung lớp. Dừng ở nhánh đầu tiên cho `manage` để đỡ
 * truy vấn; lớp không tồn tại → `none` (trừ Admin — Admin không có «ngoài phạm
 * vi», route phía sau tự 404 khi không có bản ghi).
 */
export async function resolveClassContentAccessLevel(
  prisma: ClassContentAccessPrisma,
  classId: string,
  actor: ClassContentAccessActor,
): Promise<ClassContentAccessLevel> {
  return (await resolveClassContentAccess(prisma, classId, actor)).level;
}

/**
 * Như `resolveClassContentAccessLevel` nhưng kèm `isFormerTeacher` — caller
 * cần phân biệt «ngoài phạm vi» (404) với «đã nghỉ dạy lớp» (403, 25/12/2026),
 * ví dụ video bảo vệ của tiết khoá thấy qua nhiều lớp.
 */
export async function resolveClassContentAccess(
  prisma: ClassContentAccessPrisma,
  classId: string,
  actor: ClassContentAccessActor,
): Promise<{ level: ClassContentAccessLevel; isFormerTeacher: boolean }> {
  if (actor.roleType === UserRole.admin) {
    return { level: 'manage', isFormerTeacher: false };
  }

  const staff = await prisma.staffInfo.findFirst({
    where: { userId: actor.userId },
    select: { id: true, roles: true },
  });
  if (!staff) return { level: 'none', isFormerTeacher: false };

  const roles = staff.roles ?? [];
  if (roles.includes(StaffRole.admin)) {
    return { level: 'manage', isFormerTeacher: false };
  }

  // Gia sư của lớp = role `teacher` + phân công active (null hoặc `'active'`,
  // khớp `resolveClassWorkAccess` bên staff-ops; phân công còn sót sau khi bỏ
  // role gia sư không còn quyền). Phân công không active = đã nghỉ dạy lớp:
  // không quản lý nội dung, chỉ đổi 404 → 403 có lý do khi không role nào khác.
  let isFormerTeacher = false;
  if (roles.includes(StaffRole.teacher)) {
    const assignment = await prisma.classTeacher.findFirst({
      where: { classId, teacherId: staff.id },
      select: { teacherId: true, status: true },
    });
    const standing = resolveClassTeacherStanding(assignment);
    if (standing === 'active') {
      return { level: 'manage', isFormerTeacher: false };
    }
    isFormerTeacher = standing === 'former';
  }

  const cls = await prisma.class.findUnique({
    where: { id: classId },
    select: { id: true, trainingManagerStaffId: true },
  });
  if (!cls) return { level: 'none', isFormerTeacher: false };

  const isClassManager =
    hasTrainingAccess(roles) && cls.trainingManagerStaffId === staff.id;
  if (isClassManager || roles.includes(StaffRole.training_head)) {
    return { level: 'manage', isFormerTeacher };
  }

  if (hasSaleCsHeadAccess(roles)) return { level: 'view', isFormerTeacher };

  return { level: 'none', isFormerTeacher };
}

/**
 * Ngoài phạm vi xem → 404; gia sư đã nghỉ dạy lớp (không role nào khác cho
 * xem) → 403 lý do nghỉ dạy. Trả về cấp quyền để caller khỏi truy vấn lại.
 */
export async function assertClassContentView(
  prisma: ClassContentAccessPrisma,
  classId: string,
  actor: ClassContentAccessActor,
): Promise<ClassContentAccessLevel> {
  const { level, isFormerTeacher } = await resolveClassContentAccess(
    prisma,
    classId,
    actor,
  );
  if (level === 'none') {
    if (isFormerTeacher) {
      throw new FormerClassTeacherForbiddenException();
    }
    throw new NotFoundException(CLASS_CONTENT_NOT_FOUND_MESSAGE);
  }
  return level;
}

/** Ngoài phạm vi xem → 404; xem được nhưng không quản lý → 403 kèm lý do. */
export async function assertClassContentManage(
  prisma: ClassContentAccessPrisma,
  classId: string,
  actor: ClassContentAccessActor,
  forbiddenMessage: string = CLASS_CONTENT_MANAGE_FORBIDDEN_MESSAGE,
): Promise<void> {
  const level = await assertClassContentView(prisma, classId, actor);
  if (level !== 'manage') {
    throw new ForbiddenException(forbiddenMessage);
  }
}
