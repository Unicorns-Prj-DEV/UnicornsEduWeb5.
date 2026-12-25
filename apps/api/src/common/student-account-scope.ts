import { SALE_CS_HEAD_ROLE } from 'src/common/sale-cs-head-access';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { StaffRole, StaffStatus, UserRole } from 'generated/enums';
import { INACTIVE_STAFF_PROFILE_MESSAGE } from 'src/common/profile-status.policy';
import type { PrismaService } from 'src/prisma/prisma.service';

/** Prisma client tối thiểu cần để kiểm tra phạm vi. */
type StudentAccountScopeDb = Pick<
  PrismaService,
  'staffInfo' | 'customerCareService' | 'studentInfo'
>;

export interface StudentAccountScopeActor {
  /** `users.id` của người thao tác. */
  userId: string;
  /**
   * `users.role_type` — giá trị `UserRole`; JWT có thể mang chuỗi lạ → coi như
   * không đủ quyền, nên nhận `string`.
   */
  roleType: string;
}

/**
 * Staff role được SỬA mọi học sinh (hồ sơ, tài khoản/thiết bị, thành tích,
 * gallery, avatar, liên kết đối tác). Staff mang role `admin` là Admin đầy đủ
 * (ADR staff-role-union) dù `role_type = staff`.
 */
const STUDENT_MANAGER_STAFF_ROLES: readonly StaffRole[] = [
  StaffRole.admin,
  SALE_CS_HEAD_ROLE,
];

/**
 * Staff role được XEM mọi học sinh: thêm Kế toán thu (chỉ xem — đối soát nạp ví
 * với học phí, quyết định 13/11). Quyền xem không bao giờ kéo theo quyền sửa.
 */
const STUDENT_VIEWER_STAFF_ROLES: readonly StaffRole[] = [
  ...STUDENT_MANAGER_STAFF_ROLES,
  StaffRole.accountant_income,
];

/**
 * Role chỉ mở phạm vi XEM mọi học sinh (không kéo theo thao tác nào khác) — dùng
 * để phân biệt «trong phạm vi xem nhưng thiếu quyền» (403 có lý do) với «ngoài
 * phạm vi xem» (404).
 */
const STUDENT_VIEW_ONLY_STAFF_ROLES: readonly StaffRole[] =
  STUDENT_VIEWER_STAFF_ROLES.filter(
    (role) => !STUDENT_MANAGER_STAFF_ROLES.includes(role),
  );

const GENERIC_DENIED_MESSAGE = 'Only authorized roles can access this resource';

export const STUDENT_EDIT_VIEW_ONLY_MESSAGE =
  'Kế toán thu chỉ được xem hồ sơ học sinh, không được sửa.';
export const STUDENT_EDIT_NOT_CARED_MESSAGE =
  'Bạn chỉ xem được học sinh này; chỉ sửa được học sinh bạn đang chăm sóc.';
export const STUDENT_GRADEBOOK_VIEW_ONLY_MESSAGE =
  'Bảng điểm học sinh chỉ mở cho Admin, Trưởng phòng Sale & CSKH và CSKH đang chăm sóc học sinh này.';

interface StudentScopeOptions {
  /** Staff role được thao tác trên mọi học sinh. */
  allStudentRoles: readonly StaffRole[];
  /** Thông báo 403 khi role không có quyền thao tác này (không tiết lộ học sinh). */
  deniedMessage: string;
  /**
   * Thao tác này hẹp hơn quyền xem hồ sơ: người gọi XEM được học sinh (vd. qua
   * Kế toán thu) nhưng không có quyền thao tác → 403 kèm lý do thay vì 404.
   * `pureViewOnly` dùng khi người gọi không có role CSKH, `customerCare` khi kiêm
   * CSKH nhưng không chăm sóc học sinh này.
   */
  viewOnlyDeniedMessages?: { pureViewOnly: string; customerCare: string };
}

/**
 * Lõi chung: Admin (`role_type`) qua thẳng; staff có một role trong
 * `allStudentRoles` → mọi học sinh; CSKH → học sinh mình đang chăm sóc.
 * Hợp quyền xem ≠ hợp quyền sửa (CONTEXT.md): người kiêm CSKH + Kế toán thu xem
 * mọi học sinh nhưng chỉ sửa học sinh mình chăm sóc.
 *
 * Mã lỗi theo «Ngoài phạm vi xem»: học sinh nằm ngoài mọi phạm vi xem của người
 * gọi (hoặc không tồn tại) → 404; trong phạm vi xem nhưng thiếu quyền thao tác →
 * 403 kèm lý do. Nhân sự ngừng hoạt động không còn quyền theo role → 403.
 */
async function assertStudentInStaffScope(
  db: StudentAccountScopeDb,
  actor: StudentAccountScopeActor,
  studentInfoId: string,
  options: StudentScopeOptions,
): Promise<void> {
  if (actor.roleType === UserRole.admin) {
    return;
  }

  if (actor.roleType !== UserRole.staff) {
    throw new ForbiddenException(options.deniedMessage);
  }

  const staff = await db.staffInfo.findUnique({
    where: { userId: actor.userId },
    select: { id: true, roles: true, status: true },
  });

  if (!staff) {
    throw new ForbiddenException(options.deniedMessage);
  }

  // Nhân sự ngừng hoạt động mất toàn bộ quyền theo role (chỉ xem phần của mình).
  if (staff.status === StaffStatus.inactive) {
    throw new ForbiddenException(INACTIVE_STAFF_PROFILE_MESSAGE);
  }

  if (staff.roles.some((role) => options.allStudentRoles.includes(role))) {
    return;
  }

  const isCustomerCare = staff.roles.includes(StaffRole.customer_care);
  if (isCustomerCare) {
    const assignment = await db.customerCareService.findUnique({
      where: { studentId: studentInfoId },
      select: { staffId: true },
    });
    if (assignment?.staffId === staff.id) {
      return;
    }
  }

  const viewOnlyMessages = options.viewOnlyDeniedMessages;
  if (
    viewOnlyMessages &&
    staff.roles.some((role) => STUDENT_VIEW_ONLY_STAFF_ROLES.includes(role))
  ) {
    // Trong phạm vi xem mọi học sinh: chỉ báo 403 khi học sinh có thật, để id
    // rác vẫn là 404 như mọi màn khác.
    const student = await db.studentInfo.findUnique({
      where: { id: studentInfoId },
      select: { id: true },
    });
    if (!student) {
      throw new NotFoundException('Student not found');
    }
    throw new ForbiddenException(
      isCustomerCare
        ? viewOnlyMessages.customerCare
        : viewOnlyMessages.pureViewOnly,
    );
  }

  if (isCustomerCare) {
    throw new NotFoundException('Student not found');
  }

  throw new ForbiddenException(options.deniedMessage);
}

/**
 * Chặn thao tác trên tài khoản học sinh (xem/đăng xuất thiết bị, buộc đăng xuất,
 * thành tích, gallery) ngoài phạm vi: Admin và Trưởng phòng Sale & CSKH được mọi
 * học sinh; CSKH chỉ học sinh mình đang chăm sóc (`customer_care_service.staff_id`).
 * Role khác bị từ chối.
 *
 * @param studentInfoId id hồ sơ `student_info` (UNIST-*), không phải `users.id`.
 */
export async function assertCanManageStudentAccount(
  db: StudentAccountScopeDb,
  actor: StudentAccountScopeActor,
  studentInfoId: string,
): Promise<void> {
  await assertStudentInStaffScope(db, actor, studentInfoId, {
    allStudentRoles: STUDENT_MANAGER_STAFF_ROLES,
    deniedMessage: 'Không có quyền thao tác tài khoản học sinh',
    viewOnlyDeniedMessages: {
      pureViewOnly: STUDENT_EDIT_VIEW_ONLY_MESSAGE,
      customerCare: STUDENT_EDIT_NOT_CARED_MESSAGE,
    },
  });
}

/**
 * Phạm vi SỬA hồ sơ học sinh (PATCH hồ sơ, trạng thái, email-verified, lịch thi,
 * liên kết Moodle/UNIOJ, avatar): như `assertCanManageStudentAccount`. Kế toán
 * thu chỉ xem — kiêm CSKH thì chỉ sửa học sinh mình chăm sóc.
 */
export async function assertCanMutateStudentProfileScope(
  db: StudentAccountScopeDb,
  actor: StudentAccountScopeActor,
  studentInfoId: string,
): Promise<void> {
  await assertStudentInStaffScope(db, actor, studentInfoId, {
    allStudentRoles: STUDENT_MANAGER_STAFF_ROLES,
    deniedMessage: GENERIC_DENIED_MESSAGE,
    viewOnlyDeniedMessages: {
      pureViewOnly: STUDENT_EDIT_VIEW_ONLY_MESSAGE,
      customerCare: STUDENT_EDIT_NOT_CARED_MESSAGE,
    },
  });
}

/**
 * Phạm vi XEM hồ sơ học sinh (`GET /student/:id`, lịch sử ví, lịch thi, thành
 * tích, gallery): Admin, Trưởng phòng, Kế toán thu → mọi học sinh; CSKH → học
 * sinh mình chăm sóc.
 */
export async function assertCanViewStudentDetail(
  db: StudentAccountScopeDb,
  actor: StudentAccountScopeActor,
  studentInfoId: string,
): Promise<void> {
  await assertStudentInStaffScope(db, actor, studentInfoId, {
    allStudentRoles: STUDENT_VIEWER_STAFF_ROLES,
    deniedMessage: GENERIC_DENIED_MESSAGE,
  });
}

/**
 * Bảng điểm học sinh (CONTEXT.md): Admin, Trưởng phòng Sale & CSKH → mọi học
 * sinh; CSKH → chỉ học sinh mình ĐANG chăm sóc (thấy cả lịch sử trước khi nhận;
 * CSKH cũ mất quyền ngay khi chuyển). Kế toán thu xem được hồ sơ nhưng không xem
 * Bảng điểm → 403 có lý do; học sinh ngoài mọi phạm vi xem → 404.
 */
export async function assertCanViewStudentGradebook(
  db: StudentAccountScopeDb,
  actor: StudentAccountScopeActor,
  studentInfoId: string,
): Promise<void> {
  await assertStudentInStaffScope(db, actor, studentInfoId, {
    allStudentRoles: STUDENT_MANAGER_STAFF_ROLES,
    deniedMessage: GENERIC_DENIED_MESSAGE,
    viewOnlyDeniedMessages: {
      pureViewOnly: STUDENT_GRADEBOOK_VIEW_ONLY_MESSAGE,
      customerCare: STUDENT_GRADEBOOK_VIEW_ONLY_MESSAGE,
    },
  });
}
