import { describe, expect, it } from "vitest";
import type { UserInfoDto } from "@/dtos/Auth.dto";
import {
  resolveClassStudentCaretakerHref,
  resolveClassStudentProfileHref,
  resolveClassTeacherHref,
} from "./class-student-caretaker";

function staffProfile(staffRoles: string[]): UserInfoDto {
  return {
    roleType: "staff",
    staffRoles,
    hasStaffProfile: true,
    staffProfileComplete: true,
  } as unknown as UserInfoDto;
}

const none = {
  isAdmin: false,
  isAssistant: false,
  isAccountantExpense: false,
  isCustomerCare: false,
};

describe("resolveClassTeacherHref (card Gia sư phụ trách)", () => {
  it("Admin luôn vào hồ sơ gia sư ở admin shell", () => {
    for (const routeBase of ["/admin", "/staff"] as const) {
      expect(
        resolveClassTeacherHref({
          routeBase,
          teacherId: "UNISTAFF-1",
          access: { ...none, isAdmin: true },
        }),
      ).toBe("/admin/staffs/UNISTAFF-1");
    }
  });

  it("25/12/2026 (mục 28): Kế toán chi luôn sang staff shell (`/admin/*` chỉ Admin)", () => {
    const access = { ...none, isAccountantExpense: true };
    for (const routeBase of ["/admin", "/staff"] as const) {
      expect(
        resolveClassTeacherHref({ routeBase, teacherId: "t1", access }),
      ).toBe("/staff/staffs/t1");
    }
  });

  it("Trưởng phòng Sale & CSKH, Kế toán thu, CSKH: card không bấm (không bị đẩy về /admin/students)", () => {
    for (const access of [
      { ...none, isAssistant: true },
      { ...none, isCustomerCare: true },
      none,
    ]) {
      for (const routeBase of ["/admin", "/staff"] as const) {
        expect(
          resolveClassTeacherHref({ routeBase, teacherId: "t1", access }),
        ).toBeNull();
      }
    }
  });

  it("Trưởng ban Đào tạo luôn sang hồ sơ giới hạn ở staff shell", () => {
    for (const routeBase of ["/admin", "/staff"] as const) {
      expect(
        resolveClassTeacherHref({
          routeBase,
          teacherId: "t1",
          access: none,
          viewerIsTrainingHead: true,
        }),
      ).toBe("/staff/staffs/t1");
    }
  });

  it("không có id thì không có link", () => {
    expect(
      resolveClassTeacherHref({
        routeBase: "/admin",
        teacherId: " ",
        access: { ...none, isAdmin: true },
      }),
    ).toBeNull();
  });
});

describe("resolveClassStudentCaretakerHref (CSKH phụ trách học sinh)", () => {
  const caretaker = { id: "cc-1", fullName: "CSKH" };

  it("Trưởng phòng Sale & CSKH luôn sang trang CSKH ở staff shell (#267, #271)", () => {
    for (const routeBase of ["/admin", "/staff"] as const) {
      expect(
        resolveClassStudentCaretakerHref({
          routeBase,
          caretaker,
          access: { ...none, isAssistant: true },
        }),
      ).toBe("/staff/customer-care-detail/cc-1");
    }
  });

  it("Admin giữ trang CSKH của admin shell", () => {
    expect(
      resolveClassStudentCaretakerHref({
        routeBase: "/admin",
        caretaker,
        access: { ...none, isAdmin: true },
      }),
    ).toBe("/admin/customer_care_detail/cc-1");
  });

  it("25/12/2026 (mục 28): Kế toán chi và CSKH (chính mình) luôn sang staff shell", () => {
    for (const routeBase of ["/admin", "/staff"] as const) {
      expect(
        resolveClassStudentCaretakerHref({
          routeBase,
          caretaker,
          access: { ...none, isAccountantExpense: true },
        }),
      ).toBe("/staff/customer-care-detail/cc-1");
      expect(
        resolveClassStudentCaretakerHref({
          routeBase,
          caretaker,
          access: { ...none, isCustomerCare: true },
          viewerStaffId: "cc-1",
        }),
      ).toBe("/staff/customer-care-detail");
    }
  });
});

describe("resolveClassStudentProfileHref (bấm tên học sinh ở workspace lớp)", () => {
  const studentId = "UNISTU-1";
  const staffHref = "/staff/students/UNISTU-1";

  it("Admin vào hồ sơ học sinh ở admin shell", () => {
    expect(
      resolveClassStudentProfileHref({
        studentId,
        profile: null,
        isAdmin: true,
      }),
    ).toBe("/admin/students/UNISTU-1");
  });

  it("#339: Trưởng phòng Sale & CSKH kiêm gia sư / Quản lý lớp vẫn mở được hồ sơ", () => {
    // Tổ hợp role của chị Linh (report 30/12/2026).
    const profile = staffProfile([
      "customer_care",
      "sale_customer_care_head",
      "lesson_plan_head",
      "accountant_income",
      "accountant_expense",
      "training_head",
      "teacher",
    ]);
    expect(
      resolveClassStudentProfileHref({ studentId, profile, isAdmin: false }),
    ).toBe(staffHref);
  });

  it("Kế toán thu, CSKH kiêm gia sư mở được hồ sơ (cùng gate /staff/students/:id)", () => {
    for (const roles of [
      ["accountant_income", "teacher"],
      ["customer_care", "teacher"],
    ]) {
      expect(
        resolveClassStudentProfileHref({
          studentId,
          profile: staffProfile(roles),
          isAdmin: false,
        }),
      ).toBe(staffHref);
    }
  });

  it("Gia sư thường / Trưởng ban Đào tạo không kiêm → tên không bấm", () => {
    for (const roles of [["teacher"], ["training_head"], ["training", "teacher"]]) {
      expect(
        resolveClassStudentProfileHref({
          studentId,
          profile: staffProfile(roles),
          isAdmin: false,
        }),
      ).toBeNull();
    }
  });

  it("Thiếu studentId → null", () => {
    expect(
      resolveClassStudentProfileHref({
        studentId: "  ",
        profile: null,
        isAdmin: true,
      }),
    ).toBeNull();
  });

  it("encode studentId trong href", () => {
    expect(
      resolveClassStudentProfileHref({
        studentId: "a/b",
        profile: null,
        isAdmin: true,
      }),
    ).toBe("/admin/students/a%2Fb");
  });
});
