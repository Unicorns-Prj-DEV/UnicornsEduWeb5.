import { hasSaleCsHeadAccess } from "@/lib/sale-cs-head-access";
import { Role, type UserInfoDto } from "@/dtos/Auth.dto";
import type { FullProfileDto } from "@/dtos/profile.dto";
import { isStaffSelfReadOnly } from "@/lib/staff-self-read-only";
import { resolveStaffPathForAdminPath } from "@/lib/admin-shell-paths";
import { resolveStaffShellRouteAccess } from "@/lib/staff-shell-access";

export type AdminShellAccess = {
  isAdmin: boolean;
  isAssistant: boolean;
  isAccountant: boolean;
  isAccountantIncome: boolean;
  isAccountantExpense: boolean;
  isCustomerCare: boolean;
  isLessonPlanHead: boolean;
  staffId: string | null;
  staffRoles: string[];
};

export type StudentAdminCapabilities = {
  isCustomerCareReadOnlyView: boolean;
  canManageStudent: boolean;
  canEditStudentProfile: boolean;
  /**
   * 12/2026: sửa Lịch thi / Thành tích / Feedback (ảnh) trên trang chi tiết học sinh —
   * Admin, Trưởng phòng Sale & CSKH, và CSKH (backend giới hạn CSKH ở học sinh mình chăm sóc).
   */
  canEditStudentExamsAchievementsAndGallery: boolean;
  canManageCustomerCareAssignment: boolean;
  canCreateWalletQr: boolean;
  canDirectlyAdjustWallet: boolean;
  canDirectlyWithdrawWallet: boolean;
  canRequestDirectTopUp: boolean;
  canEditStudentClassTuition: boolean;
  canViewWalletHistory: boolean;
  /**
   * Buộc đăng xuất + quản trị thiết bị học sinh (`POST /auth/admin/students/:id/force-logout`,
   * `/device/*`). Admin, Trưởng phòng Sale & CSKH, CSKH (backend giới hạn CSKH ở học sinh mình chăm sóc).
   */
  canManageStudentDevices: boolean;
  canDeleteStudent: boolean;
  /**
   * Bảng điểm học sinh (`GET /student/:id/gradebook`): Admin, Trưởng phòng Sale & CSKH
   * (mọi học sinh) và CSKH ĐANG chăm sóc học sinh này. Kế toán thu không xem.
   */
  canViewStudentGradebook: boolean;
  /**
   * Tạo học sinh kèm tài khoản (`POST /users/student`) trên trang Học sinh.
   * 15/11: Trưởng phòng Sale & CSKH; 12/2026: thêm Admin và CSKH (khớp quyền backend).
   */
  canCreateStudent: boolean;
  /**
   * Form tạo học sinh: `customerCare` = CSKH thuần (backend tự gán người tạo làm Người chăm sóc),
   * `saleCsHead` = Admin / Trưởng phòng (tuỳ chọn gán Người chăm sóc).
   */
  createStudentVariant: "customerCare" | "saleCsHead";
  /**
   * 01/01/2027: Trưởng phòng Sale & CSKH kiêm CSKH (không phải Admin) → form `saleCsHead`
   * điền sẵn Người chăm sóc = chính mình kèm % mặc định; sửa hoặc bỏ chọn được.
   */
  prefillCreateStudentCarerWithSelf: boolean;
};

/**
 * Ngữ cảnh một học sinh cụ thể (trang chi tiết). Có ngữ cảnh → quyền CSKH chỉ áp
 * khi người xem ĐANG chăm sóc học sinh đó («Hợp quyền xem ≠ hợp quyền sửa»: CSKH
 * kiêm Kế toán thu xem mọi học sinh nhưng chỉ sửa học sinh mình chăm sóc).
 * Không truyền (trang danh sách) → giữ quyền theo role.
 */
export type StudentCapabilityContext = {
  /** `StudentDetail.customerCare.staff.id`; `null`/`undefined` = chưa có CSKH. */
  customerCareStaffId?: string | null;
};

export type UserAdminCapabilities = {
  canManageUsers: boolean;
  canDeleteUser: boolean;
  hideAdminRoleOptions: boolean;
};

export function resolveAdminShellAccess(
  profile?: FullProfileDto | UserInfoDto | null,
): AdminShellAccess {
  // Nhân sự ngừng hoạt động mất mọi quyền theo role (full profile vẫn còn
  // `staffInfo.roles` nên phải tự bỏ).
  const staffRoles = isStaffSelfReadOnly(profile)
    ? []
    : Array.isArray((profile as UserInfoDto | undefined)?.staffRoles)
      ? (profile as UserInfoDto).staffRoles ?? []
      : (profile as FullProfileDto | undefined)?.staffInfo?.roles ?? [];
  const effectiveRoleTypes =
    (profile as UserInfoDto | undefined)?.effectiveRoleTypes ?? [];
  const hasStaffProfile =
    typeof (profile as UserInfoDto | undefined)?.hasStaffProfile === "boolean"
      ? Boolean((profile as UserInfoDto).hasStaffProfile)
      : Boolean((profile as FullProfileDto | undefined)?.staffInfo?.id);
  const isStaff =
    profile?.roleType === "staff" ||
    effectiveRoleTypes.includes(Role.staff) ||
    (hasStaffProfile && profile?.roleType !== "guest");
  const adminTier = (profile as UserInfoDto | undefined)?.access?.admin?.tier;
  const isAccountantIncome =
    isStaff &&
    hasStaffProfile &&
    staffRoles.includes("accountant_income");
  const isAccountantExpense =
    isStaff && hasStaffProfile && staffRoles.includes("accountant_expense");
  const isAccountant =
    adminTier === "accountant" || isAccountantIncome || isAccountantExpense;

  return {
    isAdmin:
      adminTier === "full" ||
      profile?.roleType === "admin" ||
      (isStaff && hasStaffProfile && staffRoles.includes("admin")),
    isAssistant:
      adminTier === "sale_customer_care_head" ||
      (isStaff && hasStaffProfile && hasSaleCsHeadAccess(staffRoles)),
    isAccountant,
    isAccountantIncome,
    isAccountantExpense,
    isCustomerCare: isStaff && hasStaffProfile && staffRoles.includes("customer_care"),
    isLessonPlanHead:
      adminTier === "lesson_plan_head" ||
      isStaff && hasStaffProfile && staffRoles.includes("lesson_plan_head"),
    staffId:
      (profile as FullProfileDto | undefined)?.staffInfo?.id ??
      (hasStaffProfile ? "linked" : null),
    staffRoles,
  };
}

/**
 * 25/12/2026 (mục 28): Trang quản trị `/admin/*` chỉ dành cho Admin (roleType
 * `admin`, tier `full`, hoặc role staff `admin`). Mọi người khác mở URL admin
 * được chuyển sang trang tương ứng trên Trang nhân sự (`/staff/*`, giữ query
 * string); không có trang tương ứng hoặc không đủ quyền → điểm vào của Trang
 * nhân sự (`/staff`, trang Cá nhân với nhân sự ngừng hoạt động, hoàn thiện hồ
 * sơ…), người không phải nhân sự → `/`.
 *
 * Trả `null` khi được ở lại `/admin/*`.
 */
export function resolveAdminRouteRedirectHref(
  profile: FullProfileDto | UserInfoDto | null | undefined,
  pathname: string,
  search = "",
): string | null {
  if (resolveAdminShellAccess(profile).isAdmin) {
    return null;
  }

  const staffPath = resolveStaffPathForAdminPath(pathname);
  const staffAccess = resolveStaffShellRouteAccess(profile, staffPath);
  if (staffAccess.isAllowed) {
    // Trang không có bản nhân sự → `/staff` (bỏ query của trang admin).
    return staffPath === "/staff" ? staffPath : `${staffPath}${search}`;
  }

  return staffAccess.redirectHref ?? "/staff";
}

export function canManageAdminExtraAllowance(access: AdminShellAccess): boolean {
  // #267: trợ cấp thêm chỉ Admin (và kế toán chi theo phạm vi riêng).
  return access.isAdmin || access.isAccountantExpense;
}

export function resolveStudentAdminCapabilities(
  profile?: FullProfileDto | UserInfoDto | null,
  routeBase: string = "/admin",
  student?: StudentCapabilityContext,
): StudentAdminCapabilities {
  const access = resolveAdminShellAccess(profile);
  const isStaffRoute = routeBase === "/staff";
  const isCustomerCareRole = isStaffRoute && access.isCustomerCare;
  const ownStaffId = (profile as FullProfileDto | undefined)?.staffInfo?.id ?? null;
  // Có ngữ cảnh học sinh: CSKH chỉ có quyền CSKH trên học sinh mình đang chăm sóc.
  const isCurrentCarer =
    student === undefined ||
    (Boolean(ownStaffId) && ownStaffId === student.customerCareStaffId);
  const isCustomerCareStaff = isCustomerCareRole && isCurrentCarer;
  const canManageStudent = access.isAdmin || access.isAssistant;
  const canEditStudentProfile = canManageStudent || isCustomerCareStaff;

  return {
    // Staff kiêm Admin (StaffRole.admin) không bị coi là view CSKH dù có role customer_care.
    isCustomerCareReadOnlyView:
      !access.isAdmin && !access.isAssistant && isCustomerCareStaff,
    canManageStudent,
    canEditStudentProfile,
    canEditStudentExamsAchievementsAndGallery: canEditStudentProfile,
    canManageCustomerCareAssignment: access.isAdmin || access.isAssistant,
    canCreateWalletQr:
      access.isAdmin || access.isAssistant || isCustomerCareStaff,
    canDirectlyAdjustWallet: access.isAdmin,
    canDirectlyWithdrawWallet: access.isAdmin || access.isAssistant,
    canRequestDirectTopUp: access.isAssistant || isCustomerCareStaff,
    // #267: học phí theo lớp thuộc quản lý lớp → chỉ Admin / kế toán thu.
    // #272: học phí riêng của học sinh — Admin, Trưởng phòng, Kế toán thu.
    canEditStudentClassTuition:
      access.isAdmin || access.isAssistant || access.isAccountantIncome,
    // Quyết định 13/11: Kế toán thu xem lịch sử ví để đối soát (chỉ xem).
    // CSKH xem lịch sử ví học sinh mình chăm sóc (backend chặn học sinh khác bằng 404).
    canViewWalletHistory:
      canManageStudent || access.isAccountantIncome || isCustomerCareStaff,
    canManageStudentDevices: canManageStudent || isCustomerCareStaff,
    canDeleteStudent: access.isAdmin || access.isAssistant,
    canViewStudentGradebook: canManageStudent || isCustomerCareStaff,
    canCreateStudent: canManageStudent || isCustomerCareRole,
    createStudentVariant: canManageStudent ? "saleCsHead" : "customerCare",
    prefillCreateStudentCarerWithSelf:
      !access.isAdmin && access.isAssistant && access.isCustomerCare,
  };
}

/**
 * Màn chi tiết CSKH — tab Học sinh / Thanh toán (`/customer-care/staff/:staffId/students|summary|topup-history`).
 * Khớp `resolveAccessibleStaffId` backend: Admin (kể cả staff kiêm Admin), Trưởng phòng Sale & CSKH
 * xem mọi CSKH; CSKH chỉ xem chính mình. Kế toán chi chỉ được tab Hoa hồng (#270:
 * hoa hồng là khoản chi nhân sự) nên các query học sinh / nạp ví phải tắt để khỏi dính 403.
 * Chốt 24/12/2026: Kế toán thu đối soát theo học sinh/ví, không xem màn CSKH của nhân sự.
 */
export function canViewCustomerCareStudentData(
  profile: FullProfileDto | UserInfoDto | null | undefined,
  staffId: string,
): boolean {
  const access = resolveAdminShellAccess(profile);
  if (access.isAdmin || access.isAssistant) {
    return true;
  }

  const ownStaffId = (profile as FullProfileDto | undefined)?.staffInfo?.id;
  return access.isCustomerCare && Boolean(ownStaffId) && ownStaffId === staffId;
}

export function resolveUserAdminCapabilities(
  profile?: FullProfileDto | UserInfoDto | null,
  routeBase: string = "/admin",
): UserAdminCapabilities {
  const access = resolveAdminShellAccess(profile);
  const isStaffRoute = routeBase === "/staff";

  return {
    // #267: quản lý tài khoản chỉ Admin.
    canManageUsers: access.isAdmin,
    canDeleteUser: access.isAdmin,
    hideAdminRoleOptions:
      isStaffRoute && access.isAssistant && !access.isAdmin,
  };
}
