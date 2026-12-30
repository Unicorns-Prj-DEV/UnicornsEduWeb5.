import type { AdminShellAccess } from "@/lib/admin-shell-access";
import {
  buildStaffRoleDetailHref,
  type AdminLikeRouteBase,
} from "@/lib/admin-shell-paths";
import type { ClassStudentCaretaker } from "@/dtos/class.dto";
import type { UserInfoDto } from "@/dtos/Auth.dto";
import type { FullProfileDto } from "@/dtos/profile.dto";
import { resolveStaffShellRouteAccess } from "@/lib/staff-shell-access";

/**
 * Link hồ sơ học sinh từ bảng «Danh sách học sinh» của workspace lớp
 * (`/staff/classes/:id`). Từ #339 (25/12/2026) Trưởng phòng Sale & CSKH / Kế
 * toán kiêm gia sư / Quản lý lớp xem lớp mình qua workspace thay vì trang admin,
 * nên mất thao tác bấm tên mở hồ sơ học sinh. Không tự liệt kê role: hỏi đúng
 * gate `StaffAccessGate` của `/staff/students/:id` để link chỉ hiện khi bấm vào
 * thật sự mở được (gia sư thường, Trưởng ban Đào tạo không kiêm → `null`).
 */
export function resolveClassStudentProfileHref(options: {
  studentId: string | null | undefined;
  profile: FullProfileDto | UserInfoDto | null | undefined;
  isAdmin: boolean;
}): string | null {
  const studentId = options.studentId?.trim();
  if (!studentId) {
    return null;
  }
  const path = `/students/${encodeURIComponent(studentId)}`;
  if (options.isAdmin) {
    return `/admin${path}`;
  }
  const staffHref = `/staff${path}`;
  return resolveStaffShellRouteAccess(options.profile, staffHref).isAllowed
    ? staffHref
    : null;
}

export function resolveClassStudentCaretakerHref(options: {
  routeBase: AdminLikeRouteBase;
  caretaker: ClassStudentCaretaker | null | undefined;
  access: Pick<
    AdminShellAccess,
    "isAdmin" | "isAssistant" | "isAccountantExpense" | "isCustomerCare"
  >;
  viewerStaffId?: string | null;
}): string | null {
  const caretakerId = options.caretaker?.id?.trim();
  if (!caretakerId) {
    return null;
  }

  if (options.access.isAdmin) {
    return buildStaffRoleDetailHref(
      options.routeBase,
      "customer_care",
      caretakerId,
    );
  }

  // 25/12/2026 (mục 28): `/admin/*` chỉ dành cho Admin → mọi role khác luôn
  // sang trang chi tiết CSKH ở staff shell (#271), bất kể shell đang mở.
  if (options.access.isAccountantExpense || options.access.isAssistant) {
    return buildStaffRoleDetailHref("/staff", "customer_care", caretakerId);
  }

  const viewerStaffId = options.viewerStaffId?.trim();
  if (
    options.access.isCustomerCare &&
    viewerStaffId &&
    viewerStaffId === caretakerId
  ) {
    return "/staff/customer-care-detail";
  }

  return null;
}

/**
 * Link trang hồ sơ gia sư từ card «Gia sư phụ trách». Trang nhân sự
 * đầy đủ (`/admin/staffs/:id`, `/staff/staffs/:id`) chỉ cho Admin và Kế toán chi;
 * các trưởng chỉ xem được bản giới hạn theo phạm vi ở `/staff/staffs/:id`, gia
 * sư lớp có thể nằm ngoài phạm vi đó nên role khác trả `null` (card không bấm
 * được) — trước đây card luôn đẩy tới
 * `/admin/staffs/:id` và gate đưa Trưởng phòng Sale & CSKH về `/admin/students`.
 */
export function resolveClassTeacherHref(options: {
  routeBase: AdminLikeRouteBase;
  teacherId: string | null | undefined;
  access: Pick<AdminShellAccess, "isAdmin" | "isAccountantExpense">;
  /**
   * Trưởng ban Đào tạo: gia sư lớp luôn trong phạm vi hồ sơ giới hạn
   * `/staff/staffs/:id` (#270) — Trưởng ban không vào admin shell.
   */
  viewerIsTrainingHead?: boolean;
}): string | null {
  const teacherId = options.teacherId?.trim();
  if (!teacherId) {
    return null;
  }
  const path = `/staffs/${encodeURIComponent(teacherId)}`;
  if (options.access.isAdmin) {
    // Admin luôn vào được admin shell, kể cả khi đang mở lớp từ staff shell.
    return `/admin${path}`;
  }
  // 25/12/2026 (mục 28): non-admin không còn vào `/admin/*`.
  if (options.access.isAccountantExpense || options.viewerIsTrainingHead) {
    return `/staff${path}`;
  }
  return null;
}
