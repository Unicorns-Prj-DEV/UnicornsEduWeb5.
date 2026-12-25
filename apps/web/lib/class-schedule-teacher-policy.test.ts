import { describe, expect, it } from "vitest";
import {
  resolveScheduleTeacherPolicy,
  resolveStaffClassScheduleEditorMode,
  usesAdminScheduleRoute,
} from "./class-schedule-teacher-policy";
import { resolveClassWriteAccess } from "./class-write-access";

const T1 = { id: "T1" };
const T2 = { id: "T2" };

describe("resolveScheduleTeacherPolicy", () => {
  describe("mặc định (Admin / Trưởng ban Đào tạo / Quản lý lớp) — giữ hành vi cũ", () => {
    it("lớp 1 gia sư: khung giờ mới tự điền gia sư duy nhất", () => {
      expect(resolveScheduleTeacherPolicy({ teachers: [T1] })).toEqual({
        canSelectTeacher: true,
        newSlotTeacherId: "T1",
        scopeTeacherId: undefined,
        canAddRange: true,
      });
    });

    it("lớp ≥ 2 gia sư: khung giờ mới «Chưa có gia sư», vẫn thêm được", () => {
      expect(resolveScheduleTeacherPolicy({ teachers: [T1, T2] })).toMatchObject({
        canSelectTeacher: true,
        newSlotTeacherId: "",
        canAddRange: true,
      });
    });

    it("lớp 0 gia sư: vẫn thêm được (chọn «Chưa có gia sư»)", () => {
      expect(resolveScheduleTeacherPolicy({ teachers: [] })).toMatchObject({
        canSelectTeacher: true,
        newSlotTeacherId: "",
        canAddRange: true,
      });
    });

    it("defaultTeacherId thắng gia sư duy nhất", () => {
      expect(
        resolveScheduleTeacherPolicy({ teachers: [T1], defaultTeacherId: "T2" }).newSlotTeacherId,
      ).toBe("T2");
    });
  });

  describe("gia sư tự sửa (allowTeacherSelection=false)", () => {
    it("có defaultTeacherId: chỉ khung giờ của mình, khung giờ mới gán mình", () => {
      expect(
        resolveScheduleTeacherPolicy({
          teachers: [T1, T2],
          allowTeacherSelection: false,
          defaultTeacherId: "T2",
        }),
      ).toEqual({
        canSelectTeacher: false,
        newSlotTeacherId: "T2",
        scopeTeacherId: "T2",
        canAddRange: true,
      });
    });

    it("không xác định được gia sư: không thêm được khung giờ", () => {
      expect(
        resolveScheduleTeacherPolicy({ teachers: [T1, T2], allowTeacherSelection: false }),
      ).toMatchObject({ canSelectTeacher: false, newSlotTeacherId: "", canAddRange: false });
    });
  });

  describe("khoá gán gia sư (Trưởng phòng Sale & CSKH, 25/12/2026)", () => {
    it.each([
      ["0 gia sư", []],
      ["1 gia sư", [T1]],
      ["2 gia sư", [T1, T2]],
    ] as const)("%s: gia sư chỉ đọc, khung giờ mới «Chưa có gia sư», thêm được", (_l, teachers) => {
      expect(
        resolveScheduleTeacherPolicy({ teachers, lockTeacherAssignment: true }),
      ).toEqual({
        canSelectTeacher: false,
        newSlotTeacherId: "",
        scopeTeacherId: undefined,
        canAddRange: true,
      });
    });

    it("không bao giờ tự điền gia sư — kể cả có defaultTeacherId / allowTeacherSelection", () => {
      const policy = resolveScheduleTeacherPolicy({
        teachers: [T1],
        allowTeacherSelection: true,
        defaultTeacherId: "T1",
        lockTeacherAssignment: true,
      });
      expect(policy.newSlotTeacherId).toBe("");
      expect(policy.canSelectTeacher).toBe(false);
      // Sửa mọi khung giờ, không lọc theo gia sư.
      expect(policy.scopeTeacherId).toBeUndefined();
    });
  });
});

describe("resolveStaffClassScheduleEditorMode", () => {
  const modeFor = (
    staffRoles: readonly string[],
    flags: Partial<{
      isAdmin: boolean;
      isClassManager: boolean;
      hasTeacherSelfServiceAccess: boolean;
      canViewReadonly: boolean;
    }> = {},
  ) =>
    resolveStaffClassScheduleEditorMode({
      access: resolveClassWriteAccess({ isAdmin: flags.isAdmin ?? false, staffRoles }),
      isClassManager: flags.isClassManager ?? false,
      hasTeacherSelfServiceAccess: flags.hasTeacherSelfServiceAccess ?? false,
      canViewReadonly: flags.canViewReadonly ?? false,
    });

  it.each([
    ["Admin", modeFor([], { isAdmin: true }), "head-assign"],
    ["Trưởng ban Đào tạo", modeFor(["training_head"]), "head-assign"],
    [
      "Trưởng ban Đào tạo kiêm Quản lý lớp",
      modeFor(["training_head"], { isClassManager: true }),
      "head-assign",
    ],
    [
      "Trưởng ban kiêm Trưởng phòng",
      modeFor(["training_head", "sale_customer_care_head"]),
      "head-assign",
    ],
    ["Trưởng phòng Sale & CSKH", modeFor(["sale_customer_care_head"]), "head-locked"],
    [
      "Trưởng phòng kiêm gia sư lớp",
      modeFor(["sale_customer_care_head", "teacher"], { hasTeacherSelfServiceAccess: true }),
      "head-locked",
    ],
    [
      "Trưởng phòng kiêm Quản lý lớp (route staff-ops, được chọn gia sư)",
      modeFor(["sale_customer_care_head", "training"], { isClassManager: true }),
      "manager",
    ],
    ["Quản lý lớp", modeFor(["training"], { isClassManager: true }), "manager"],
    ["Gia sư lớp", modeFor(["teacher"], { hasTeacherSelfServiceAccess: true }), "teacher"],
    ["Ban Đào tạo không quản lý lớp", modeFor(["training"], { canViewReadonly: true }), "readonly"],
    ["Kế toán thu", modeFor(["accountant_income"]), "none"],
  ] as const)("%s → %s", (_label, actual, expected) => {
    expect(actual).toBe(expected);
  });

  it("chỉ head-assign / head-locked dùng route admin", () => {
    expect(usesAdminScheduleRoute("head-assign")).toBe(true);
    expect(usesAdminScheduleRoute("head-locked")).toBe(true);
    expect(usesAdminScheduleRoute("manager")).toBe(false);
    expect(usesAdminScheduleRoute("teacher")).toBe(false);
    expect(usesAdminScheduleRoute("readonly")).toBe(false);
    expect(usesAdminScheduleRoute("none")).toBe(false);
  });
});
