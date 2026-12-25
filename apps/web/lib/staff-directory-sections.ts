import { hasSaleCsHeadAccess } from "@/lib/sale-cs-head-access";
import { hasTrainingAccess } from "@/lib/training-access";

/**
 * Hợp quyền **từng chức năng** trên `/staff/staffs` và `/staff/staffs/:id`
 * (ADR staff-role-union 24/12/2026, mục 20): người kiêm nhiều role thấy khối
 * chức năng của mọi role mình mang, mỗi khối theo phạm vi của role đó — không
 * còn «Admin / Kế toán chi thắng, role trưởng mất chức năng».
 */

export type StaffDirectorySection =
  /** Danh sách `/admin/staffs` đầy đủ (Admin; Kế toán chi theo phạm vi Kế toán chi). */
  | "admin"
  /** Đội Sale & CSKH của Trưởng phòng Sale & CSKH. */
  | "saleCsTeam"
  /** Ban Đào Tạo: gia sư; Trưởng ban Đào tạo thêm Ban Chuyên môn / Đào tạo. */
  | "training"
  /** Cấp dưới Ban Chuyên môn của Trưởng ban Chuyên môn. */
  | "lessonPlanTeam";

export type StaffDetailSection =
  /** Hồ sơ `/admin/staffs/:id` (thu nhập, thanh toán… theo Kế toán chi / Admin). */
  | "admin"
  /** `HeadStaffDetailPage`: chức năng role trưởng / Ban Đào Tạo / TBCM. */
  | "head";

export interface StaffDirectoryViewer {
  isAdmin: boolean;
  isAccountantExpense: boolean;
  staffRoles: readonly string[];
}

export const STAFF_DIRECTORY_SECTION_LABELS: Record<
  StaffDirectorySection,
  string
> = {
  admin: "Toàn bộ nhân sự",
  saleCsTeam: "Đội Sale & CSKH",
  training: "Ban Đào Tạo",
  lessonPlanTeam: "Đội Ban Chuyên môn",
};

export const STAFF_DETAIL_SECTION_LABELS: Record<StaffDetailSection, string> = {
  admin: "Hồ sơ & thanh toán",
  head: "Quản lý theo vai trò trưởng",
};

function headSections(roles: readonly string[]): StaffDirectorySection[] {
  const sections: StaffDirectorySection[] = [];
  if (hasSaleCsHeadAccess(roles)) sections.push("saleCsTeam");
  if (hasTrainingAccess(roles)) sections.push("training");
  if (roles.includes("lesson_plan_head")) sections.push("lessonPlanTeam");
  return sections;
}

/**
 * Khối danh sách trên `/staff/staffs`. Admin đã có mọi chức năng ở danh sách
 * admin; người khác: Kế toán chi → danh sách admin (phạm vi Kế toán chi) + khối
 * của từng role trưởng / Ban Đào Tạo đang giữ. Rỗng → không có quyền.
 */
export function resolveStaffDirectorySections(
  viewer: StaffDirectoryViewer,
): StaffDirectorySection[] {
  if (viewer.isAdmin) return ["admin"];
  return [
    ...(viewer.isAccountantExpense ? (["admin"] as const) : []),
    ...headSections(viewer.staffRoles),
  ];
}

/**
 * Khối hồ sơ trên `/staff/staffs/:id`. Admin → hồ sơ admin. Kế toán chi → hồ sơ
 * admin + (nếu kiêm trưởng / Ban Đào Tạo / TBCM và không xem chính mình) khối
 * chức năng trưởng. Chỉ trưởng → khối trưởng. Xem chính mình không có khối
 * trưởng (luật «không tự sửa»; route chuyển về `/staff/profile` khi không còn
 * khối nào).
 */
export function resolveStaffDetailSections(
  viewer: StaffDirectoryViewer,
  { isSelf }: { isSelf: boolean },
): StaffDetailSection[] {
  if (viewer.isAdmin) return ["admin"];
  const hasHead = !isSelf && headSections(viewer.staffRoles).length > 0;
  return [
    ...(viewer.isAccountantExpense ? (["admin"] as const) : []),
    ...(hasHead ? (["head"] as const) : []),
  ];
}
