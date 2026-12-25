import type { FullProfileDto } from "@/dtos/profile.dto";
import { resolveAdminShellAccess } from "@/lib/admin-shell-access";

/**
 * Trang trợ cấp theo role ở staff shell (`/staff/<role>-detail?staffId=`):
 * - `cross`: xem trợ cấp của nhân sự `staffId` (trang admin);
 * - `self`: trang tự xem của người đăng nhập;
 * - `forbidden`: có `staffId` của người khác nhưng không được xem — KHÔNG được
 *   rơi về trang `self` (trước đây người xem thấy dữ liệu của chính mình dưới
 *   URL của người khác mà không biết).
 */
export type StaffRoleDetailView = "cross" | "self" | "forbidden";

/**
 * Được xem trợ cấp của nhân sự khác: Admin (gồm staff mang role `admin` —
 * ADR staff-role-union) và Kế toán chi. #267: Trưởng phòng Sale & CSKH (tên cũ
 * Trợ lí) không còn xem trợ cấp của nhân sự khác.
 */
export function canViewCrossStaffRoleDetail(
  profile: FullProfileDto | null | undefined,
  staffId: string | null | undefined,
): boolean {
  if (!staffId?.trim()) {
    return false;
  }

  const { isAdmin, isAccountantExpense } = resolveAdminShellAccess(profile);
  return isAdmin || isAccountantExpense;
}

export function resolveStaffRoleDetailView(
  profile: FullProfileDto | null | undefined,
  staffId: string | null | undefined,
): StaffRoleDetailView {
  const targetStaffId = staffId?.trim();
  if (!targetStaffId) {
    return "self";
  }

  const ownStaffId = profile?.staffInfo?.id ?? null;
  const isOwnRecord = ownStaffId != null && ownStaffId === targetStaffId;
  const { isAdmin } = resolveAdminShellAccess(profile);

  // Luật 1: ngoài Admin, mở trợ cấp của chính mình qua `?staffId=` vẫn là trang
  // tự xem (trang admin có nút sửa / thanh toán mà BE sẽ trả 403).
  if (isOwnRecord && !isAdmin) {
    return "self";
  }

  return canViewCrossStaffRoleDetail(profile, targetStaffId)
    ? "cross"
    : "forbidden";
}
