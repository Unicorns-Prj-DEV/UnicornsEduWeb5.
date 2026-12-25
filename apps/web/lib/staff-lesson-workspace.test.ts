import { describe, expect, it } from "vitest";
import type { UserInfoDto } from "@/dtos/Auth.dto";
import {
  resolveOutputPopupEditMode,
  resolveStaffLessonWorkspace,
} from "./staff-lesson-workspace";
import { canViewCrossStaffRoleDetail } from "./staff-role-detail-access";
import type { FullProfileDto } from "@/dtos/profile.dto";

function staffProfile(staffRoles: string[]): UserInfoDto {
  return {
    roleType: "staff",
    staffRoles,
    hasStaffProfile: true,
    staffProfileComplete: true,
  } as unknown as UserInfoDto;
}

function fullStaffProfile(roles: string[]): FullProfileDto {
  return {
    roleType: "staff",
    staffInfo: { id: "staff-1", roles },
  } as unknown as FullProfileDto;
}

describe("giáo án / trợ cấp nhân sự khác chỉ Admin (#267)", () => {
  it("Trợ lí không còn vào workspace giáo án", () => {
    const access = resolveStaffLessonWorkspace(staffProfile(["sale_customer_care_head"]));
    expect(access.canAccessWorkspace).toBe(false);
    expect(access.workAccessMode).toBeNull();
    expect(access.createOutputAccessMode).toBeNull();
  });

  it("Admin và Trưởng ban Chuyên môn vẫn quản lý giáo án", () => {
    expect(
      resolveStaffLessonWorkspace(staffProfile(["admin"])).workAccessMode,
    ).toBe("manage");
    expect(
      resolveStaffLessonWorkspace(staffProfile(["lesson_plan_head"]))
        .workAccessMode,
    ).toBe("manage");
  });

  it("Trợ lí không xem trợ cấp của nhân sự khác; Kế toán chi vẫn xem", () => {
    expect(
      canViewCrossStaffRoleDetail(fullStaffProfile(["sale_customer_care_head"]), "S2"),
    ).toBe(false);
    expect(
      canViewCrossStaffRoleDetail(fullStaffProfile(["accountant_expense"]), "S2"),
    ).toBe(true);
    expect(
      canViewCrossStaffRoleDetail(
        { roleType: "admin" } as unknown as FullProfileDto,
        "S2",
      ),
    ).toBe(true);
  });
});

describe("khu giáo án học sinh giỏi: xoá + cài đặt (#279)", () => {
  it("Admin và Trưởng ban Chuyên môn được xoá và sửa bậc độ khó / level / hạng mục output người khác", () => {
    for (const roles of [["admin"], ["lesson_plan_head"], ["lesson_plan", "lesson_plan_head"]]) {
      const access = resolveStaffLessonWorkspace(staffProfile(roles));
      expect(access.canDeleteLessonWork).toBe(true);
      expect(access.canSetLessonOutputPricing).toBe(true);
    }
  });

  it("Ban Chuyên môn thường, Kế toán chi và Trợ lí bị từ chối xoá và sửa chi phí output người khác", () => {
    for (const roles of [["lesson_plan"], ["accountant_expense"], ["sale_customer_care_head"]]) {
      const access = resolveStaffLessonWorkspace(staffProfile(roles));
      expect(access.canDeleteLessonWork).toBe(false);
      expect(access.canSetLessonOutputPricing).toBe(false);
    }
  });
});

describe("trạng thái thanh toán output khớp backend (24/12/2026)", () => {
  it("Admin và Kế toán chi sửa được trạng thái thanh toán, kể cả khi kiêm Ban Chuyên môn", () => {
    for (const roles of [
      ["admin"],
      ["accountant_expense"],
      ["lesson_plan", "accountant_expense"],
      ["lesson_plan_head", "accountant_expense"],
    ]) {
      expect(
        resolveStaffLessonWorkspace(staffProfile(roles)).canEditOutputPaymentStatus,
      ).toBe(true);
    }
    expect(
      resolveStaffLessonWorkspace({ roleType: "admin" } as unknown as UserInfoDto)
        .canEditOutputPaymentStatus,
    ).toBe(true);
  });

  it("Trưởng ban / Ban Chuyên môn / Trợ lí không sửa trạng thái thanh toán", () => {
    for (const roles of [
      ["lesson_plan_head"],
      ["lesson_plan"],
      ["sale_customer_care_head"],
    ]) {
      expect(
        resolveStaffLessonWorkspace(staffProfile(roles)).canEditOutputPaymentStatus,
      ).toBe(false);
    }
  });

  it("chế độ chỉ-sửa-thanh-toán theo thứ tự mode backend manage → account → participant", () => {
    const mode = (roles: string[]) =>
      resolveStaffLessonWorkspace(staffProfile(roles)).accountantMode;
    expect(mode(["accountant_expense"])).toBe(true);
    // Ban Chuyên môn kiêm Kế toán chi: backend vào mode account → khoá nội dung.
    expect(mode(["lesson_plan", "accountant_expense"])).toBe(true);
    // Trưởng ban kiêm Kế toán chi: backend vào mode manage → không khoá.
    expect(mode(["lesson_plan_head", "accountant_expense"])).toBe(false);
    expect(mode(["admin", "accountant_expense"])).toBe(false);
    expect(mode(["lesson_plan"])).toBe(false);
    expect(mode(["lesson_plan_head"])).toBe(false);
  });
});

describe("resolveOutputPopupEditMode — chế độ sửa theo từng output (24/12/2026)", () => {
  // Kế toán chi kiêm Ban Chuyên môn: trang mặc định khoá nội dung.
  const accountantPlannerPage = {
    paymentStatusOnly: true,
    hideStaffFields: true,
  };

  it("output mình nhận thanh toán (participant) mở form nội dung, ẩn đổi người nhận", () => {
    expect(
      resolveOutputPopupEditMode(accountantPlannerPage, "participant"),
    ).toEqual({ paymentStatusOnly: false, hideStaffFields: true, readOnly: false });
  });

  it("output người khác (account) chỉ sửa trạng thái thanh toán", () => {
    expect(
      resolveOutputPopupEditMode(
        { paymentStatusOnly: false, hideStaffFields: false },
        "account",
      ),
    ).toEqual({ paymentStatusOnly: true, hideStaffFields: true, readOnly: false });
  });

  it("Ban Chuyên môn trên output người khác / chưa có người nhận (view): chỉ xem (25/12/2026)", () => {
    // Trang Ban Chuyên môn mặc định mở form nội dung — `view` phải khoá lại.
    expect(
      resolveOutputPopupEditMode(
        { paymentStatusOnly: false, hideStaffFields: true },
        "view",
      ),
    ).toEqual({ paymentStatusOnly: false, hideStaffFields: true, readOnly: true });
  });

  it("manage hoặc chưa tải output: giữ mặc định của trang", () => {
    const managerPage = { paymentStatusOnly: false, hideStaffFields: false };
    expect(resolveOutputPopupEditMode(managerPage, "manage")).toEqual({
      ...managerPage,
      readOnly: false,
    });
    expect(resolveOutputPopupEditMode(accountantPlannerPage, null)).toEqual({
      ...accountantPlannerPage,
      readOnly: false,
    });
    expect(
      resolveOutputPopupEditMode(accountantPlannerPage, undefined),
    ).toEqual({ ...accountantPlannerPage, readOnly: false });
  });
});
