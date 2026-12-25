import type { UserInfoDto } from "@/dtos/Auth.dto";
import type { FullProfileDto } from "@/dtos/profile.dto";

/** Trang duy nhất người ngừng hoạt động vào được ở Trang nhân sự. */
export const STAFF_SELF_READ_ONLY_HOME = "/staff/profile";

/**
 * **Nhân sự ngừng hoạt động** (CONTEXT.md, 24/12/2026): `staff_info.status =
 * inactive`, tài khoản chưa khoá. Mất mọi quyền theo role; chỉ xem hồ sơ, thu
 * nhập, khoản chưa nhận, lịch sử thanh toán và buổi đã dạy của chính mình.
 *
 * - Session (`/auth/session`): đọc cờ `access.staff.selfReadOnly` từ BE.
 * - Full profile (`/users/me/full`): suy ra từ `staffInfo.status`.
 * User `roleType = admin` không bao giờ ở chế độ này.
 */
export function isStaffSelfReadOnly(
  profile: FullProfileDto | UserInfoDto | null | undefined,
): boolean {
  if (!profile || profile.roleType === "admin") return false;
  const sessionFlag = (profile as UserInfoDto).access?.staff?.selfReadOnly;
  if (typeof sessionFlag === "boolean") return sessionFlag;
  return (profile as FullProfileDto).staffInfo?.status === "inactive";
}
