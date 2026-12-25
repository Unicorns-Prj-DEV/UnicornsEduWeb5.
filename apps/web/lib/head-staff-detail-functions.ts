/**
 * Chức năng trên hồ sơ `/staff/staffs/:id` của các trưởng (HeadStaffDetailPage)
 * theo **hợp quyền từng chức năng** (ADR staff-role-union, 24/12/2026): mỗi
 * chức năng lấy từ nguồn dữ liệu (role) cho phép nó, không role nào «thắng».
 * Cờ quyền đều do backend tính; đây chỉ chọn nguồn.
 */

export type HeadStaffBonusSource = "saleCsTeam" | "training";
export type HeadStaffAchievementMode = "saleCsTeam" | "training";

export interface HeadStaffDetailSaleMember {
  permissions: { canEditAchievements: boolean; canManageBonuses: boolean };
}

export interface HeadStaffDetailTrainingTutor {
  canEditAchievements: boolean;
  management?: {
    permissions: { canViewBonuses: boolean; canManageBonuses: boolean };
  };
}

export interface HeadStaffDetailFunctions {
  /** Route thành tích dùng cho khối thành tích (sửa qua đúng route có quyền). */
  achievementMode: HeadStaffAchievementMode;
  allowAchievementEdit: boolean;
  /** `null`: ẩn card «Thưởng tháng». */
  bonusSource: HeadStaffBonusSource | null;
  canManageBonuses: boolean;
}

export function resolveHeadStaffDetailFunctions({
  member,
  tutor,
}: {
  member?: HeadStaffDetailSaleMember | null;
  tutor?: HeadStaffDetailTrainingTutor | null;
}): HeadStaffDetailFunctions {
  // Mục 17: sửa thành tích theo cờ backend của từng route; ưu tiên route có
  // quyền sửa, không có thì hiện chỉ đọc qua route đang xem được.
  const achievementMode: HeadStaffAchievementMode = tutor?.canEditAchievements
    ? "training"
    : member?.permissions.canEditAchievements
      ? "saleCsTeam"
      : tutor
        ? "training"
        : "saleCsTeam";
  const allowAchievementEdit = Boolean(
    tutor?.canEditAchievements || member?.permissions.canEditAchievements,
  );

  // Mục 12: Trưởng phòng Sale & CSKH chỉ xem thưởng trong phạm vi quản lý
  // thưởng (backend 403 ngoài phạm vi) → card chỉ hiện khi có quyền đó; còn
  // lại rơi về nguồn Ban Đào Tạo (Trưởng ban Đào tạo xem thưởng cấp dưới).
  const bonusSource: HeadStaffBonusSource | null = member?.permissions
    .canManageBonuses
    ? "saleCsTeam"
    : tutor?.management?.permissions.canViewBonuses
      ? "training"
      : null;
  const canManageBonuses =
    bonusSource === "saleCsTeam"
      ? true
      : bonusSource === "training"
        ? Boolean(tutor?.management?.permissions.canManageBonuses)
        : false;

  return {
    achievementMode,
    allowAchievementEdit,
    bonusSource,
    canManageBonuses,
  };
}
