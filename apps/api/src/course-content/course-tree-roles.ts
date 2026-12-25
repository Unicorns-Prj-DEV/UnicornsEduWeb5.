import { StaffRole } from 'generated/enums';
import { SALE_CS_HEAD_ROLE } from 'src/common/sale-cs-head-access';

/** Staff được decorator cây Chuyên đề / Tiết học. Service vẫn `assertCanManageCourse`. */
export const COURSE_TREE_STAFF_ROLES = [
  StaffRole.teacher,
  StaffRole.lesson_plan,
  StaffRole.lesson_plan_head,
] as const;

/**
 * Staff được decorator nội dung lớp (tab **Chuyên đề** trang lớp, tiết riêng
 * legacy của lớp): gia sư, Ban Đào tạo (Quản lý lớp), Trưởng ban Đào tạo và
 * Trưởng phòng Sale & CSKH (24/12/2026 — chỉ xem). Guard chỉ lọc role; phạm vi
 * thật nằm ở `src/common/class-content-access.ts`: đọc = `assertClassContentView`
 * (ngoài phạm vi → 404), ghi = `assertClassContentManage` (Trưởng phòng → 403
 * kèm lý do).
 */
export const CLASS_CONTENT_STAFF_ROLES = [
  StaffRole.teacher,
  StaffRole.training,
  StaffRole.training_head,
  SALE_CS_HEAD_ROLE,
] as const;
