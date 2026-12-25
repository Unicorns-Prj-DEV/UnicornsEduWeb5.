import type { ClassDetail } from "@/dtos/class.dto";

export interface ClassTeacherStandingView {
  /** Người xem có trong roster gia sư của lớp (staff-ops chỉ trả gia sư đang dạy). */
  teacherAssignedToClass: boolean;
  /**
   * Quyền gia sư tại lớp (tạo / sửa buổi, lịch, khảo sát, dạy bù): chỉ khi còn
   * phân công active — khớp BE `resolveClassWorkAccess`. Kiêm gia sư nhưng
   * không dạy (hoặc đã nghỉ dạy) lớp này thì không có quyền gia sư ở lớp ấy.
   */
  hasTeacherSelfServiceAccess: boolean;
  /**
   * BE trả `viewerIsFormerTeacher` (mode `former_teacher`): gia sư đã nghỉ dạy,
   * không kiêm Quản lý lớp / Trưởng ban / Admin / CSKH — trang lớp read-only,
   * chỉ thông tin lớp + các buổi mình đã dạy.
   */
  isFormerTeacherView: boolean;
}

/** Gia sư đang dạy hay đã nghỉ dạy lớp, suy từ `GET /staff-ops/classes/:id`. */
export function resolveClassTeacherStandingView(input: {
  isTeacher: boolean;
  staffId: string | null | undefined;
  classDetail:
    | Pick<ClassDetail, "teachers" | "viewerIsFormerTeacher">
    | null
    | undefined;
}): ClassTeacherStandingView {
  const { classDetail, staffId } = input;
  const isFormerTeacherView = classDetail?.viewerIsFormerTeacher === true;
  const teacherAssignedToClass =
    Boolean(staffId) &&
    !isFormerTeacherView &&
    (classDetail?.teachers ?? []).some((teacher) => teacher.id === staffId);
  return {
    teacherAssignedToClass,
    hasTeacherSelfServiceAccess: input.isTeacher && teacherAssignedToClass,
    isFormerTeacherView,
  };
}
