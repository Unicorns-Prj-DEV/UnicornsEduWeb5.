import { describe, expect, it } from "vitest";
import type { FullProfileDto } from "@/dtos/profile.dto";
import {
  canViewCrossStaffRoleDetail,
  resolveStaffRoleDetailView,
} from "./staff-role-detail-access";

const OWN_STAFF_ID = "staff-self";
const OTHER_STAFF_ID = "staff-other";

function staffProfile(roles: string[]): FullProfileDto {
  return {
    roleType: "staff",
    staffInfo: { id: OWN_STAFF_ID, roles },
  } as unknown as FullProfileDto;
}

const adminProfile = {
  roleType: "admin",
  staffInfo: null,
} as unknown as FullProfileDto;

describe("canViewCrossStaffRoleDetail", () => {
  it("không có staffId → false", () => {
    expect(canViewCrossStaffRoleDetail(adminProfile, null)).toBe(false);
    expect(canViewCrossStaffRoleDetail(adminProfile, "  ")).toBe(false);
  });

  it.each([
    ["Admin (roleType admin)", adminProfile],
    ["staff mang role admin", staffProfile(["admin"])],
    ["staff kiêm admin + gia sư", staffProfile(["teacher", "admin"])],
    ["Kế toán chi", staffProfile(["accountant_expense"])],
    ["Kế toán chi kiêm Trưởng phòng", staffProfile(["sale_customer_care_head", "accountant_expense"])],
  ])("%s → được xem trợ cấp người khác", (_label, profile) => {
    expect(canViewCrossStaffRoleDetail(profile, OTHER_STAFF_ID)).toBe(true);
  });

  it.each([
    ["Trưởng phòng Sale & CSKH (#267)", ["sale_customer_care_head"]],
    ["Trưởng ban Đào tạo", ["training_head"]],
    ["Kế toán thu", ["accountant_income"]],
    ["Gia sư", ["teacher"]],
  ])("%s → không được xem trợ cấp người khác", (_label, roles) => {
    expect(canViewCrossStaffRoleDetail(staffProfile(roles), OTHER_STAFF_ID)).toBe(false);
  });
});

describe("resolveStaffRoleDetailView", () => {
  it("không có staffId → trang tự xem", () => {
    expect(resolveStaffRoleDetailView(staffProfile(["teacher"]), null)).toBe("self");
    expect(resolveStaffRoleDetailView(adminProfile, undefined)).toBe("self");
  });

  it("staffId của người khác nhưng không đủ quyền → forbidden, không rơi về trang của mình", () => {
    expect(
      resolveStaffRoleDetailView(staffProfile(["training_head"]), OTHER_STAFF_ID),
    ).toBe("forbidden");
    expect(
      resolveStaffRoleDetailView(staffProfile(["sale_customer_care_head"]), OTHER_STAFF_ID),
    ).toBe("forbidden");
  });

  it("Admin / staff role admin / Kế toán chi xem người khác → cross", () => {
    expect(resolveStaffRoleDetailView(adminProfile, OTHER_STAFF_ID)).toBe("cross");
    expect(resolveStaffRoleDetailView(staffProfile(["admin"]), OTHER_STAFF_ID)).toBe("cross");
    expect(
      resolveStaffRoleDetailView(staffProfile(["accountant_expense"]), OTHER_STAFF_ID),
    ).toBe("cross");
  });

  it("Luật 1: Kế toán chi mở chính mình qua ?staffId= → trang tự xem", () => {
    expect(
      resolveStaffRoleDetailView(staffProfile(["accountant_expense"]), OWN_STAFF_ID),
    ).toBe("self");
    expect(
      resolveStaffRoleDetailView(staffProfile(["training"]), OWN_STAFF_ID),
    ).toBe("self");
  });

  it("staff mang role admin mở chính mình → vẫn trang admin (Admin được miễn Luật 1)", () => {
    expect(resolveStaffRoleDetailView(staffProfile(["admin"]), OWN_STAFF_ID)).toBe("cross");
  });
});
