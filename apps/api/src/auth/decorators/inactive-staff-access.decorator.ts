import { SetMetadata } from '@nestjs/common';

export const INACTIVE_STAFF_ACCESS_KEY = 'inactiveStaffAccess';

/**
 * Chính sách cho **Nhân sự ngừng hoạt động** (CONTEXT.md, 24/12/2026): người có
 * `staff_info.status = inactive` (tài khoản chưa khoá) chỉ xem được phần của
 * riêng mình ở Trang nhân sự. Chỉ có tác dụng khi
 * `access.staff.selfReadOnly = true`; người khác không bị ảnh hưởng.
 *
 * - `deny`: 403 (mặc định của controller tự phục vụ `users/me`).
 * - `self-read`: chỉ GET/HEAD đọc dữ liệu của chính mình.
 * - `student`: chỉ khi user còn hồ sơ học sinh đang học (route phía học sinh
 *   và sửa tài khoản chung).
 *
 * Route có `@Roles(...)` không cần decorator này: RolesGuard đã bỏ role
 * `staff` của người ngừng hoạt động nên mọi route nhân sự / quản trị đều 403.
 */
export type InactiveStaffAccessPolicy = 'deny' | 'self-read' | 'student';

export const InactiveStaffAccess = (policy: InactiveStaffAccessPolicy) =>
  SetMetadata(INACTIVE_STAFF_ACCESS_KEY, policy);

export const INACTIVE_STAFF_SELF_READ_ONLY_MESSAGE =
  'Nhân sự đã ngừng hoạt động chỉ được xem hồ sơ, thu nhập và buổi dạy của chính mình, không thao tác được.';
