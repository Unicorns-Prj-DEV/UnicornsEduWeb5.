import { SALE_CS_HEAD_ROLE } from "@/lib/sale-cs-head-access";

/**
 * #274 — quyền tạo lớp / sửa Thông tin lớp theo role (khớp
 * `apps/api/src/class/class-write-field-policy.ts`). Web chỉ ẩn UI; backend
 * vẫn chặn 403 khi gửi trường ngoài quyền.
 *
 * - Admin: mọi phần (trạng thái lúc tạo, kết thúc/xoá lớp…).
 * - Trưởng ban Đào tạo: thông tin lớp + gia sư + Quản lý lớp + lương gia sư.
 * - Trưởng phòng Sale & CSKH: thông tin lớp + học phí + học sinh + Quản lý lớp.
 * - Cả hai role trưởng: lịch học, cách thu học phí, «Không cần điểm danh»
 *   khi tạo / sửa lớp (24/12/2026).
 * - Kiêm cả hai: hợp hai phần.
 * - Hai role trưởng được gán chính mình làm Quản lý lớp và tự nhập % (12/2026).
 */
export type ClassWriteAccess = {
  isAdmin: boolean;
  /** Được tạo lớp và sửa Thông tin lớp (tên, khoá học, sĩ số). */
  canWriteClassInfo: boolean;
  /** Gia sư, lương gia sư (trợ cấp, scale, % vận hành). */
  canEditTeachersAndPay: boolean;
  /**
   * Giao / gỡ Quản lý lớp + % trợ cấp quản lý mức lớp (kể cả chính mình).
   * Khớp BE `canAssignClassManager`.
   */
  canAssignClassManager: boolean;
  /** Học phí lớp + học sinh khi tạo lớp. */
  canEditTuitionAndStudents: boolean;
  /**
   * Lịch học, cách thu học phí, «Không cần điểm danh» khi tạo / sửa lớp.
   * Admin + hai role trưởng (24/12/2026). Khớp BE `HEAD_CLASS_SETUP_CREATE_FIELDS`
   * và `assertUpdateClassPricingModeAllowed`.
   */
  canEditClassSetup: boolean;
  /**
   * «Ngày hiệu lực» khung giờ (kể cả backdate) khi tạo lớp / sửa Lịch lớp:
   * chỉ Admin + Trưởng ban Đào tạo (24/12/2026). Khớp BE
   * `canSetScheduleEffectiveFrom` — người khác gửi lên bị bỏ qua (tính từ hôm nay).
   */
  canSetScheduleEffectiveFrom: boolean;
  /**
   * Lịch lớp trên route admin (`PATCH /class/:id/schedule`, mọi khung giờ), lịch
   * bù, đồng bộ Google Calendar, Kết thúc / Mở lại lớp: Admin + hai role trưởng,
   * mọi lớp. Khớp BE `CLASS_LIFECYCLE_HEAD_ROLES`.
   */
  canManageClassLifecycle: boolean;
  /**
   * Gán / đổi gia sư của khung giờ trên route admin: Admin + Trưởng ban Đào tạo.
   * Trưởng phòng Sale & CSKH (không kiêm) chỉ sửa ngày / giờ — khung giờ mới để
   * «Chưa có gia sư», BE 403 nếu gán (25/12/2026). Quản lý lớp vẫn chọn gia sư
   * qua route staff-ops của lớp mình (trang tự xét, không có ở đây).
   */
  canAssignScheduleTeacher: boolean;
  /**
   * Gói học phí riêng của học sinh (`PATCH /class/:id/student-tuition`): Admin,
   * Trưởng phòng Sale & CSKH, Kế toán thu.
   */
  canEditStudentTuition: boolean;
  /** Chỉ Admin: chọn trạng thái lúc tạo lớp, kết thúc/xoá lớp. */
  canEditAdminOnlyFields: boolean;
  /**
   * Staff id của người dùng. Không còn dùng để ẩn chính mình khỏi danh sách
   * gia sư — Admin + Trưởng ban Đào tạo tự gán mình được (01/01/2027).
   */
  staffId: string | null;
};

export const TRAINING_HEAD_ROLE = "training_head" as const;

export function resolveClassWriteAccess(input: {
  isAdmin: boolean;
  staffRoles: readonly string[] | null | undefined;
  staffId?: string | null;
}): ClassWriteAccess {
  const roles = input.staffRoles ?? [];
  const isAdmin = input.isAdmin || roles.includes("admin");
  const isTrainingHead = roles.includes(TRAINING_HEAD_ROLE);
  const isSaleCsHead = roles.includes(SALE_CS_HEAD_ROLE);
  return {
    isAdmin,
    canWriteClassInfo: isAdmin || isTrainingHead || isSaleCsHead,
    canEditTeachersAndPay: isAdmin || isTrainingHead,
    canAssignClassManager: isAdmin || isTrainingHead || isSaleCsHead,
    canEditTuitionAndStudents: isAdmin || isSaleCsHead,
    canEditClassSetup: isAdmin || isTrainingHead || isSaleCsHead,
    canSetScheduleEffectiveFrom: isAdmin || isTrainingHead,
    canManageClassLifecycle: isAdmin || isTrainingHead || isSaleCsHead,
    canAssignScheduleTeacher: isAdmin || isTrainingHead,
    canEditStudentTuition:
      isAdmin || isSaleCsHead || roles.includes("accountant_income"),
    canEditAdminOnlyFields: isAdmin,
    staffId: input.staffId ?? null,
  };
}

export const ADMIN_CLASS_WRITE_ACCESS: ClassWriteAccess = resolveClassWriteAccess({
  isAdmin: true,
  staffRoles: [],
});
