import { StaffRole } from 'generated/enums';

/**
 * Phần chung của các route «trưởng bật/tắt role trong nhóm mình» (Trưởng ban
 * Đào tạo, Trưởng phòng Sale & CSKH, Trưởng ban Chuyên môn): `requestedRoles`
 * là trạng thái đích của các role trưởng quản lý được; role khác của target
 * giữ nguyên thứ tự cũ, role mới bật nối vào cuối theo thứ tự `manageableRoles`.
 *
 * Không ném lỗi — mỗi policy tự kiểm tra (tự chỉnh, target được bảo vệ, role
 * ngoài phạm vi, ứng viên, còn ít nhất một role) theo thứ tự và câu chữ riêng.
 */
export function diffManagedRoles(params: {
  targetRoles: readonly StaffRole[];
  requestedRoles: readonly StaffRole[];
  manageableRoles: readonly StaffRole[];
}): { nextRoles: StaffRole[]; added: StaffRole[]; removed: StaffRole[] } {
  const { targetRoles, manageableRoles } = params;
  const requested = new Set(params.requestedRoles);
  const kept = targetRoles.filter(
    (role) => !manageableRoles.includes(role) || requested.has(role),
  );
  const added = manageableRoles.filter(
    (role) => requested.has(role) && !targetRoles.includes(role),
  );
  const nextRoles = [...kept, ...added];
  return {
    nextRoles,
    added,
    removed: targetRoles.filter((role) => !nextRoles.includes(role)),
  };
}
