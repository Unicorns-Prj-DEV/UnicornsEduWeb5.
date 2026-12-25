import { describe, expect, it } from "vitest";
import { resolveClassWriteAccess } from "./class-write-access";

describe("#274 resolveClassWriteAccess", () => {
  it("Admin được mọi phần", () => {
    expect(resolveClassWriteAccess({ isAdmin: true, staffRoles: [] })).toMatchObject({
      isAdmin: true,
      canWriteClassInfo: true,
      canEditTeachersAndPay: true,
      canEditTuitionAndStudents: true,
      canEditClassSetup: true,
      canEditAdminOnlyFields: true,
    });
  });

  it("staff mang role admin coi như Admin", () => {
    expect(
      resolveClassWriteAccess({ isAdmin: false, staffRoles: ["admin"] }).canEditAdminOnlyFields,
    ).toBe(true);
  });

  it("Trưởng ban Đào tạo: gia sư + lương, không học phí/học sinh, không phần Admin", () => {
    expect(
      resolveClassWriteAccess({ isAdmin: false, staffRoles: ["training_head"], staffId: "S1" }),
    ).toEqual({
      isAdmin: false,
      canWriteClassInfo: true,
      canEditTeachersAndPay: true,
      canAssignClassManager: true,
      canEditTuitionAndStudents: false,
      canEditClassSetup: true,
      canSetScheduleEffectiveFrom: true,
      canManageClassLifecycle: true,
      canAssignScheduleTeacher: true,
      canEditStudentTuition: false,
      canEditAdminOnlyFields: false,
      staffId: "S1",
    });
  });

  it("Trưởng phòng: học phí + học sinh + Quản lý lớp, không gia sư/lương", () => {
    expect(
      resolveClassWriteAccess({ isAdmin: false, staffRoles: ["sale_customer_care_head"] }),
    ).toMatchObject({
      canWriteClassInfo: true,
      canEditTeachersAndPay: false,
      canAssignClassManager: true,
      canEditTuitionAndStudents: true,
      canEditClassSetup: true,
      canEditAdminOnlyFields: false,
    });
  });

  it("kiêm hai role trưởng: hợp hai phần, vẫn không phần Admin", () => {
    expect(
      resolveClassWriteAccess({
        isAdmin: false,
        staffRoles: ["training_head", "sale_customer_care_head"],
      }),
    ).toMatchObject({
      canWriteClassInfo: true,
      canEditTeachersAndPay: true,
      canEditTuitionAndStudents: true,
      canEditAdminOnlyFields: false,
    });
  });

  it.each([["training"], ["accountant_income"], ["accountant_expense"], ["customer_care"], ["teacher"]])(
    "%s không tạo/sửa lớp",
    (role) => {
      expect(
        resolveClassWriteAccess({ isAdmin: false, staffRoles: [role] }).canWriteClassInfo,
      ).toBe(false);
      expect(
        resolveClassWriteAccess({ isAdmin: false, staffRoles: [role] }).canAssignClassManager,
      ).toBe(false);
      expect(
        resolveClassWriteAccess({ isAdmin: false, staffRoles: [role] }).canEditClassSetup,
      ).toBe(false);
    },
  );

  describe("Ngày hiệu lực khung giờ (24/12/2026): chỉ Admin + Trưởng ban Đào tạo", () => {
    it.each([
      ["Admin", true, []],
      ["staff mang role admin", false, ["admin"]],
      ["Trưởng ban Đào tạo", false, ["training_head"]],
      ["Trưởng ban Đào tạo kiêm Trưởng phòng", false, ["training_head", "sale_customer_care_head"]],
    ] as const)("%s đặt được", (_label, isAdmin, staffRoles) => {
      expect(
        resolveClassWriteAccess({ isAdmin, staffRoles }).canSetScheduleEffectiveFrom,
      ).toBe(true);
    });

    it.each([
      ["Trưởng phòng Sale & CSKH", ["sale_customer_care_head"]],
      ["Quản lý lớp / Ban Đào tạo", ["training"]],
      ["Gia sư", ["teacher"]],
      ["Kế toán", ["accountant_income", "accountant_expense"]],
    ] as const)("%s không đặt được", (_label, staffRoles) => {
      expect(
        resolveClassWriteAccess({ isAdmin: false, staffRoles }).canSetScheduleEffectiveFrom,
      ).toBe(false);
    });
  });

  describe("Thao tác trưởng trên chi tiết lớp (25/12/2026)", () => {
    type Row = readonly [
      label: string,
      isAdmin: boolean,
      staffRoles: readonly string[],
      lifecycle: boolean,
      assignTeacher: boolean,
      studentTuition: boolean,
    ];
    it.each<Row>([
      ["Admin", true, [], true, true, true],
      ["staff mang role admin", false, ["admin"], true, true, true],
      ["Trưởng ban Đào tạo", false, ["training_head"], true, true, false],
      ["Trưởng phòng Sale & CSKH", false, ["sale_customer_care_head"], true, false, true],
      [
        "kiêm hai role trưởng",
        false,
        ["training_head", "sale_customer_care_head"],
        true,
        true,
        true,
      ],
      ["Kế toán thu", false, ["accountant_income"], false, false, true],
      ["Kế toán chi", false, ["accountant_expense"], false, false, false],
      ["Ban Đào tạo / Quản lý lớp", false, ["training"], false, false, false],
      ["Gia sư", false, ["teacher"], false, false, false],
      ["CSKH", false, ["customer_care"], false, false, false],
      ["không role", false, [], false, false, false],
    ])(
      "%s → lifecycle=%s / gán gia sư khung giờ=%s / gói học phí học sinh=%s",
      (_label, isAdmin, staffRoles, lifecycle, assignTeacher, studentTuition) => {
        const access = resolveClassWriteAccess({ isAdmin, staffRoles });
        expect(access.canManageClassLifecycle).toBe(lifecycle);
        expect(access.canAssignScheduleTeacher).toBe(assignTeacher);
        expect(access.canEditStudentTuition).toBe(studentTuition);
      },
    );

    it("Trưởng phòng kiêm Kế toán thu vẫn không gán gia sư khung giờ", () => {
      const access = resolveClassWriteAccess({
        isAdmin: false,
        staffRoles: ["sale_customer_care_head", "accountant_income"],
      });
      expect(access.canManageClassLifecycle).toBe(true);
      expect(access.canAssignScheduleTeacher).toBe(false);
      expect(access.canEditStudentTuition).toBe(true);
    });
  });
});
