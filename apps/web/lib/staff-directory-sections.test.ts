import { describe, expect, it } from "vitest";
import {
  resolveStaffDetailSections,
  resolveStaffDirectorySections,
  type StaffDetailSection,
  type StaffDirectorySection,
} from "./staff-directory-sections";

const viewer = (
  staffRoles: string[],
  { isAdmin = false }: { isAdmin?: boolean } = {},
) => ({
  isAdmin,
  isAccountantExpense: staffRoles.includes("accountant_expense"),
  staffRoles,
});

describe("/staff/staffs — hợp quyền từng chức năng (mục 20)", () => {
  it.each<[string, string[], StaffDirectorySection[]]>([
    ["Kế toán chi", ["accountant_expense"], ["admin"]],
    ["Trưởng phòng Sale & CSKH", ["sale_customer_care_head"], ["saleCsTeam"]],
    ["Ban Đào Tạo thường", ["training"], ["training"]],
    ["Trưởng ban Đào tạo", ["training_head"], ["training"]],
    ["Trưởng ban Chuyên môn", ["lesson_plan_head"], ["lessonPlanTeam"]],
    [
      "Kế toán chi + Trưởng phòng Sale & CSKH",
      ["accountant_expense", "sale_customer_care_head"],
      ["admin", "saleCsTeam"],
    ],
    [
      "Kế toán chi + Trưởng ban Đào tạo",
      ["accountant_expense", "training_head"],
      ["admin", "training"],
    ],
    [
      "Kế toán chi + Trưởng ban Chuyên môn",
      ["accountant_expense", "lesson_plan_head"],
      ["admin", "lessonPlanTeam"],
    ],
    [
      "Kế toán chi + Ban Đào Tạo thường",
      ["accountant_expense", "training"],
      ["admin", "training"],
    ],
    [
      "Trưởng phòng Sale & CSKH + Ban Đào Tạo (trước đây chỉ thấy Sale & CSKH)",
      ["sale_customer_care_head", "training"],
      ["saleCsTeam", "training"],
    ],
    [
      "TB + TBCM",
      ["training_head", "lesson_plan_head"],
      ["training", "lessonPlanTeam"],
    ],
    ["Gia sư", ["teacher"], []],
    ["Kế toán thu", ["accountant_income"], []],
  ])("%s", (_label, roles, expected) => {
    expect(resolveStaffDirectorySections(viewer(roles))).toEqual(expected);
  });

  it("Admin → chỉ danh sách admin (đã đủ mọi chức năng)", () => {
    expect(
      resolveStaffDirectorySections(
        viewer(["admin", "training_head"], { isAdmin: true }),
      ),
    ).toEqual(["admin"]);
  });
});

describe("/staff/staffs/:id — hợp quyền từng chức năng (mục 20)", () => {
  it.each<[string, string[], StaffDetailSection[]]>([
    ["Kế toán chi", ["accountant_expense"], ["admin"]],
    ["Trưởng phòng Sale & CSKH", ["sale_customer_care_head"], ["head"]],
    ["Ban Đào Tạo thường", ["training"], ["head"]],
    ["Trưởng ban Chuyên môn", ["lesson_plan_head"], ["head"]],
    [
      "Kế toán chi + Trưởng ban Đào tạo",
      ["accountant_expense", "training_head"],
      ["admin", "head"],
    ],
    [
      "Kế toán chi + Trưởng phòng Sale & CSKH",
      ["accountant_expense", "sale_customer_care_head"],
      ["admin", "head"],
    ],
    [
      "Kế toán chi + Trưởng ban Chuyên môn",
      ["accountant_expense", "lesson_plan_head"],
      ["admin", "head"],
    ],
    ["Gia sư", ["teacher"], []],
  ])("%s xem người khác", (_label, roles, expected) => {
    expect(resolveStaffDetailSections(viewer(roles), { isSelf: false })).toEqual(
      expected,
    );
  });

  it("Kế toán chi + trưởng xem chính mình → chỉ hồ sơ admin", () => {
    expect(
      resolveStaffDetailSections(viewer(["accountant_expense", "training_head"]), {
        isSelf: true,
      }),
    ).toEqual(["admin"]);
  });

  it("trưởng xem chính mình → không khối nào (route chuyển /staff/profile)", () => {
    expect(
      resolveStaffDetailSections(viewer(["training_head"]), { isSelf: true }),
    ).toEqual([]);
  });

  it("Admin → hồ sơ admin", () => {
    expect(
      resolveStaffDetailSections(viewer(["admin"], { isAdmin: true }), {
        isSelf: false,
      }),
    ).toEqual(["admin"]);
  });
});
