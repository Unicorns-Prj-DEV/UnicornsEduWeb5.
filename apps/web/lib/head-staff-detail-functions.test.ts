import { describe, expect, it } from "vitest";
import { resolveHeadStaffDetailFunctions } from "./head-staff-detail-functions";

const saleMember = (canManageBonuses: boolean, canEditAchievements: boolean) => ({
  permissions: { canManageBonuses, canEditAchievements },
});
const tutor = (
  canEditAchievements: boolean,
  bonuses?: { canViewBonuses: boolean; canManageBonuses: boolean },
) => ({
  canEditAchievements,
  ...(bonuses ? { management: { permissions: bonuses } } : {}),
});

describe("HeadStaffDetailPage — hợp quyền từng chức năng (mục 12, 17)", () => {
  it("TP xem thành viên đội trong phạm vi quản lý thưởng → card thưởng Sale & CSKH", () => {
    expect(
      resolveHeadStaffDetailFunctions({ member: saleMember(true, true) }),
    ).toEqual({
      achievementMode: "saleCsTeam",
      allowAchievementEdit: true,
      bonusSource: "saleCsTeam",
      canManageBonuses: true,
    });
  });

  it("TP xem thành viên ngoài phạm vi thưởng (trưởng / Admin) → ẩn card thưởng, thành tích chỉ đọc", () => {
    expect(
      resolveHeadStaffDetailFunctions({ member: saleMember(false, false) }),
    ).toEqual({
      achievementMode: "saleCsTeam",
      allowAchievementEdit: false,
      bonusSource: null,
      canManageBonuses: false,
    });
  });

  it("TP kiêm TB: ngoài phạm vi thưởng TP nhưng là cấp dưới TB → card thưởng Ban Đào Tạo", () => {
    expect(
      resolveHeadStaffDetailFunctions({
        member: saleMember(false, false),
        tutor: tutor(true, { canViewBonuses: true, canManageBonuses: true }),
      }),
    ).toEqual({
      achievementMode: "training",
      allowAchievementEdit: true,
      bonusSource: "training",
      canManageBonuses: true,
    });
  });

  it("Ban Đào Tạo thường xem gia sư mang role trưởng → thành tích chỉ đọc, không thưởng", () => {
    expect(resolveHeadStaffDetailFunctions({ tutor: tutor(false) })).toEqual({
      achievementMode: "training",
      allowAchievementEdit: false,
      bonusSource: null,
      canManageBonuses: false,
    });
  });

  it("Ban Đào Tạo thường xem gia sư thường → sửa thành tích", () => {
    expect(
      resolveHeadStaffDetailFunctions({ tutor: tutor(true) }).allowAchievementEdit,
    ).toBe(true);
  });

  it("TB kiêm TP: TB không sửa được (không phải cấp dưới) nhưng TP sửa được → route Sale & CSKH", () => {
    const result = resolveHeadStaffDetailFunctions({
      member: saleMember(true, true),
      tutor: tutor(false, { canViewBonuses: false, canManageBonuses: false }),
    });
    expect(result.achievementMode).toBe("saleCsTeam");
    expect(result.allowAchievementEdit).toBe(true);
    expect(result.bonusSource).toBe("saleCsTeam");
  });

  it("không có nguồn nào (chỉ TBCM) → không thưởng, không sửa thành tích", () => {
    expect(resolveHeadStaffDetailFunctions({})).toEqual({
      achievementMode: "saleCsTeam",
      allowAchievementEdit: false,
      bonusSource: null,
      canManageBonuses: false,
    });
  });
});
