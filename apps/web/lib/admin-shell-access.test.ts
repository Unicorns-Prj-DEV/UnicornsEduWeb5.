import { describe, expect, it } from "vitest";
import type { UserInfoDto } from "@/dtos/Auth.dto";
import type { FullProfileDto } from "@/dtos/profile.dto";
import {
  canViewCustomerCareStudentData,
  canManageAdminExtraAllowance,
  resolveAdminRouteRedirectHref,
  resolveAdminShellAccess,
  resolveStudentAdminCapabilities,
  resolveUserAdminCapabilities,
} from "./admin-shell-access";

function staffProfile(staffRoles: string[]): UserInfoDto {
  return {
    roleType: "staff",
    staffRoles,
    hasStaffProfile: true,
    staffProfileComplete: true,
  } as unknown as UserInfoDto;
}

const ADMIN_PAGES_WITHOUT_STAFF_MIRROR = [
  "/admin",
  "/admin/",
  "/admin/dashboard",
  "/admin/dashboard/statistics",
  "/admin/home",
  "/admin/categories",
  "/admin/lessons",
  "/admin/some-future-page",
];

describe("25/12/2026 (mục 28): `/admin/*` chỉ dành cho Admin", () => {
  it("Admin (roleType admin, tier full, role staff admin) ở lại mọi trang admin", () => {
    const admins = [
      { roleType: "admin" } as unknown as UserInfoDto,
      {
        roleType: "staff",
        staffRoles: [],
        hasStaffProfile: true,
        staffProfileComplete: false,
        access: { admin: { tier: "full" } },
      } as unknown as UserInfoDto,
      staffProfile(["admin"]),
      staffProfile(["admin", "training"]),
    ];
    for (const admin of admins) {
      expect(resolveAdminShellAccess(admin).isAdmin).toBe(true);
      for (const route of [
        ...ADMIN_PAGES_WITHOUT_STAFF_MIRROR,
        "/admin/classes/class-1",
        "/admin/customer_care_detail/cc-1",
        "/admin/wallet-direct-topup-requests",
      ]) {
        expect(resolveAdminRouteRedirectHref(admin, route, "?x=1"), route).toBe(
          null,
        );
      }
    }
  });

  it.each([
    ["Trưởng phòng Sale & CSKH", ["sale_customer_care_head"]],
    ["Kế toán thu", ["accountant_income"]],
    ["Kế toán chi", ["accountant_expense"]],
    ["Trưởng ban Chuyên môn", ["lesson_plan_head"]],
    ["Ban Đào tạo", ["training"]],
    ["gia sư", ["teacher"]],
  ])("%s: trang admin không có bản nhân sự → `/staff` (bỏ query)", (_l, roles) => {
    const profile = staffProfile(roles);
    for (const route of ADMIN_PAGES_WITHOUT_STAFF_MIRROR) {
      expect(
        resolveAdminRouteRedirectHref(profile, route, "?month=2026-12"),
        route,
      ).toBe("/staff");
    }
  });

  it("đổi sang trang tương ứng trên `/staff/*`, giữ query string", () => {
    expect(
      resolveAdminRouteRedirectHref(
        staffProfile(["accountant_income"]),
        "/admin/classes/class-1",
        "?tab=hoc-sinh",
      ),
    ).toBe("/staff/classes/class-1?tab=hoc-sinh");
    expect(
      resolveAdminRouteRedirectHref(
        staffProfile(["sale_customer_care_head"]),
        "/admin/students/student-1",
        "",
      ),
    ).toBe("/staff/students/student-1");
    expect(
      resolveAdminRouteRedirectHref(
        staffProfile(["accountant_expense"]),
        "/admin/customer_care_detail/cc-1",
        "?tab=hoa-hong",
      ),
    ).toBe("/staff/customer-care-detail/cc-1?tab=hoa-hong");
    expect(
      resolveAdminRouteRedirectHref(
        staffProfile(["accountant_expense"]),
        "/admin/accountant_detail",
        "?staffId=s1&roleType=accountant_income",
      ),
    ).toBe("/staff/accountant-detail?staffId=s1&roleType=accountant_income");
    expect(
      resolveAdminRouteRedirectHref(
        staffProfile(["accountant_expense"]),
        "/admin/costs",
        "",
      ),
    ).toBe("/staff/costs");
    expect(
      resolveAdminRouteRedirectHref(
        staffProfile(["lesson_plan_head"]),
        "/admin/lesson-plans",
        "?tab=work",
      ),
    ).toBe("/staff/lesson-plans?tab=work");
  });

  it("không đủ quyền ở trang nhân sự tương ứng → điểm vào Trang nhân sự", () => {
    // Kế toán thu không có Chi phí / Báo cáo tháng; Trưởng phòng không có User.
    expect(
      resolveAdminRouteRedirectHref(staffProfile(["accountant_income"]), "/admin/costs"),
    ).toBe("/staff");
    expect(
      resolveAdminRouteRedirectHref(
        staffProfile(["accountant_income"]),
        "/admin/monthly-report",
        "?month=2026-12",
      ),
    ).toBe("/staff");
    expect(
      resolveAdminRouteRedirectHref(
        staffProfile(["accountant_expense"]),
        "/admin/system-settings",
      ),
    ).toBe("/staff");
  });

  it("nhân sự ngừng hoạt động → trang Cá nhân; chưa hoàn thiện hồ sơ → hồ sơ; không phải nhân sự → `/`", () => {
    const inactive = {
      ...staffProfile(["accountant_income"]),
      access: { staff: { canAccess: true, selfReadOnly: true } },
    } as unknown as UserInfoDto;
    expect(
      resolveAdminRouteRedirectHref(inactive, "/admin/classes", "?x=1"),
    ).toBe("/staff/profile");

    const incomplete = {
      ...staffProfile(["accountant_income"]),
      staffProfileComplete: false,
    } as unknown as UserInfoDto;
    expect(resolveAdminRouteRedirectHref(incomplete, "/admin/classes")).toBe(
      "/user-profile?profile_required=1&from=%2Fstaff%2Fclasses",
    );

    expect(
      resolveAdminRouteRedirectHref(
        { roleType: "student" } as unknown as UserInfoDto,
        "/admin/classes",
      ),
    ).toBe("/");
    expect(resolveAdminRouteRedirectHref(null, "/admin")).toBe("/");
  });
});

describe("Quyền thao tác theo role trên trang dùng chung (#267)", () => {
  it("Trợ lí không quản lý tài khoản / trợ cấp thêm; sửa được học phí riêng HS (#272)", () => {
    const assistantProfile = staffProfile(["sale_customer_care_head"]);
    const assistantUsers = resolveUserAdminCapabilities(assistantProfile);
    expect(assistantUsers.canManageUsers).toBe(false);
    expect(assistantUsers.canDeleteUser).toBe(false);
    expect(
      canManageAdminExtraAllowance(resolveAdminShellAccess(assistantProfile)),
    ).toBe(false);
    expect(
      resolveStudentAdminCapabilities(assistantProfile)
        .canEditStudentClassTuition,
    ).toBe(true);

    const adminProfile = staffProfile(["admin"]);
    const adminUsers = resolveUserAdminCapabilities(adminProfile);
    expect(adminUsers.canManageUsers).toBe(true);
    expect(adminUsers.canDeleteUser).toBe(true);
    expect(
      canManageAdminExtraAllowance(resolveAdminShellAccess(adminProfile)),
    ).toBe(true);
    expect(
      resolveStudentAdminCapabilities(adminProfile).canEditStudentClassTuition,
    ).toBe(true);
  });

  it("Trợ lí giữ thao tác học sinh và ví (trừ nạp thẳng)", () => {
    const caps = resolveStudentAdminCapabilities(staffProfile(["sale_customer_care_head"]));
    expect(caps.canDeleteStudent).toBe(true);
    expect(caps.canDirectlyWithdrawWallet).toBe(true);
    expect(caps.canRequestDirectTopUp).toBe(true);
    expect(caps.canDirectlyAdjustWallet).toBe(false);
  });

  it("Tạo học sinh trên trang Học sinh: Admin, Trưởng phòng Sale & CSKH, CSKH (12/2026)", () => {
    const admin = resolveStudentAdminCapabilities(staffProfile(["admin"]));
    expect(admin.canCreateStudent).toBe(true);
    expect(admin.createStudentVariant).toBe("saleCsHead");
    const head = resolveStudentAdminCapabilities(staffProfile(["sale_customer_care_head"]), "/staff");
    expect(head.canCreateStudent).toBe(true);
    expect(head.createStudentVariant).toBe("saleCsHead");
    const cskh = resolveStudentAdminCapabilities(staffProfile(["customer_care"]), "/staff");
    expect(cskh.canCreateStudent).toBe(true);
    expect(cskh.createStudentVariant).toBe("customerCare");
    // 01/01/2027: chỉ Trưởng phòng kiêm CSKH được điền sẵn chính mình.
    expect(admin.prefillCreateStudentCarerWithSelf).toBe(false);
    expect(head.prefillCreateStudentCarerWithSelf).toBe(false);
    expect(cskh.prefillCreateStudentCarerWithSelf).toBe(false);
    for (const route of ["/admin", "/staff"]) {
      const headCskh = resolveStudentAdminCapabilities(
        staffProfile(["sale_customer_care_head", "customer_care"]),
        route,
      );
      expect(headCskh.createStudentVariant).toBe("saleCsHead");
      expect(headCskh.prefillCreateStudentCarerWithSelf).toBe(true);
    }
    expect(
      resolveStudentAdminCapabilities(staffProfile(["admin", "customer_care"]))
        .prefillCreateStudentCarerWithSelf,
    ).toBe(false);
    for (const roles of [["accountant_income"], ["training_head"]]) {
      expect(
        resolveStudentAdminCapabilities(staffProfile(roles), "/staff").canCreateStudent,
      ).toBe(false);
    }
  });

  it("12/2026: CSKH sửa Lịch thi / Thành tích / Feedback trên trang chi tiết học sinh", () => {
    for (const roles of [["customer_care"], ["sale_customer_care_head"], ["admin"]]) {
      expect(
        resolveStudentAdminCapabilities(staffProfile(roles), "/staff")
          .canEditStudentExamsAchievementsAndGallery,
      ).toBe(true);
    }
    for (const roles of [["accountant_income"], ["accountant_expense"], ["training_head"]]) {
      expect(
        resolveStudentAdminCapabilities(staffProfile(roles), "/staff")
          .canEditStudentExamsAchievementsAndGallery,
      ).toBe(false);
    }
  });

  it("#272: học phí riêng HS — Kế toán thu sửa, Kế toán chi không", () => {
    expect(
      resolveStudentAdminCapabilities(staffProfile(["accountant_income"]))
        .canEditStudentClassTuition,
    ).toBe(true);
    expect(
      resolveStudentAdminCapabilities(staffProfile(["accountant_expense"]))
        .canEditStudentClassTuition,
    ).toBe(false);
  });

  it("Kế toán thu xem lịch sử ví học sinh, Kế toán chi không (quyết định 13/11)", () => {
    expect(
      resolveStudentAdminCapabilities(staffProfile(["accountant_income"]))
        .canViewWalletHistory,
    ).toBe(true);
    expect(
      resolveStudentAdminCapabilities(staffProfile(["accountant_expense"]))
        .canViewWalletHistory,
    ).toBe(false);
  });

  it("Kế toán chi giữ quyền trợ cấp thêm, Kế toán thu không", () => {
    expect(
      canManageAdminExtraAllowance(
        resolveAdminShellAccess(staffProfile(["accountant_expense"])),
      ),
    ).toBe(true);
    expect(
      canManageAdminExtraAllowance(
        resolveAdminShellAccess(staffProfile(["accountant_income"])),
      ),
    ).toBe(false);
  });
});

function fullStaffProfile(staffId: string, roles: string[]): FullProfileDto {
  return {
    roleType: "staff",
    staffInfo: { id: staffId, roles },
  } as unknown as FullProfileDto;
}

describe("24/12/2026: quyền CSKH trên trang chi tiết học sinh / màn CSKH", () => {
  it("CSKH thấy nút thiết bị, lịch sử ví, chip đối tác (backend giới hạn HS mình chăm sóc)", () => {
    const cskh = resolveStudentAdminCapabilities(staffProfile(["customer_care"]), "/staff");
    expect(cskh.canManageStudentDevices).toBe(true);
    expect(cskh.canViewWalletHistory).toBe(true);
    expect(cskh.canEditStudentProfile).toBe(true);
    expect(cskh.canManageStudent).toBe(false);
    expect(cskh.isCustomerCareReadOnlyView).toBe(true);
  });

  it("Admin / Trưởng phòng giữ quyền thiết bị; Kế toán / đào tạo không", () => {
    for (const roles of [["admin"], ["sale_customer_care_head"]]) {
      expect(
        resolveStudentAdminCapabilities(staffProfile(roles), "/staff").canManageStudentDevices,
      ).toBe(true);
    }
    for (const roles of [["accountant_income"], ["accountant_expense"], ["training_head"]]) {
      expect(
        resolveStudentAdminCapabilities(staffProfile(roles), "/staff").canManageStudentDevices,
      ).toBe(false);
    }
  });

  it("staff kiêm Admin + CSKH không bị coi là view CSKH", () => {
    const caps = resolveStudentAdminCapabilities(
      staffProfile(["admin", "customer_care"]),
      "/staff",
    );
    expect(caps.isCustomerCareReadOnlyView).toBe(false);
    expect(caps.canDirectlyAdjustWallet).toBe(true);
  });

  it("màn CSKH: Kế toán chi chỉ được tab Hoa hồng", () => {
    expect(
      canViewCustomerCareStudentData(fullStaffProfile("s-exp", ["accountant_expense"]), "s-cskh"),
    ).toBe(false);
  });

  it("màn CSKH: Admin / Trưởng phòng xem mọi CSKH, CSKH chỉ chính mình", () => {
    expect(
      canViewCustomerCareStudentData({ roleType: "admin" } as unknown as FullProfileDto, "s-cskh"),
    ).toBe(true);
    for (const roles of [
      ["admin"],
      ["sale_customer_care_head"],
      ["sale_customer_care_head", "accountant_income"],
    ]) {
      expect(canViewCustomerCareStudentData(fullStaffProfile("s-x", roles), "s-cskh")).toBe(true);
    }
    expect(
      canViewCustomerCareStudentData(fullStaffProfile("s-cskh", ["customer_care"]), "s-cskh"),
    ).toBe(true);
    expect(
      canViewCustomerCareStudentData(fullStaffProfile("s-other", ["customer_care"]), "s-cskh"),
    ).toBe(false);
    expect(
      canViewCustomerCareStudentData(
        fullStaffProfile("s-cskh", ["customer_care", "accountant_expense"]),
        "s-cskh",
      ),
    ).toBe(true);
    expect(canViewCustomerCareStudentData(undefined, "s-cskh")).toBe(false);
  });

  it("24/12: CSKH kiêm Kế toán thu chỉ có nút sửa trên học sinh mình đang chăm sóc", () => {
    const profile = fullStaffProfile("s-cskh", ["customer_care", "accountant_income"]);
    const own = resolveStudentAdminCapabilities(profile, "/staff", {
      customerCareStaffId: "s-cskh",
    });
    expect(own.canEditStudentProfile).toBe(true);
    expect(own.canEditStudentExamsAchievementsAndGallery).toBe(true);
    expect(own.canManageStudentDevices).toBe(true);
    expect(own.canCreateWalletQr).toBe(true);
    expect(own.canRequestDirectTopUp).toBe(true);
    expect(own.isCustomerCareReadOnlyView).toBe(true);
    expect(own.canViewStudentGradebook).toBe(true);

    for (const customerCareStaffId of ["s-other", null]) {
      const other = resolveStudentAdminCapabilities(profile, "/staff", {
        customerCareStaffId,
      });
      expect(other.canEditStudentProfile).toBe(false);
      expect(other.canEditStudentExamsAchievementsAndGallery).toBe(false);
      expect(other.canManageStudentDevices).toBe(false);
      expect(other.canCreateWalletQr).toBe(false);
      expect(other.canRequestDirectTopUp).toBe(false);
      expect(other.isCustomerCareReadOnlyView).toBe(false);
      expect(other.canViewStudentGradebook).toBe(false);
      // Phạm vi xem qua Kế toán thu giữ nguyên.
      expect(other.canViewWalletHistory).toBe(true);
      expect(other.canEditStudentClassTuition).toBe(true);
    }
  });

  it("24/12: không truyền ngữ cảnh học sinh (trang danh sách) → giữ quyền theo role", () => {
    const caps = resolveStudentAdminCapabilities(
      fullStaffProfile("s-cskh", ["customer_care"]),
      "/staff",
    );
    expect(caps.canEditStudentProfile).toBe(true);
    expect(caps.canCreateStudent).toBe(true);
    const otherStudent = resolveStudentAdminCapabilities(
      fullStaffProfile("s-cskh", ["customer_care"]),
      "/staff",
      { customerCareStaffId: "s-other" },
    );
    // Tạo học sinh không phụ thuộc học sinh đang xem.
    expect(otherStudent.canCreateStudent).toBe(true);
  });

  it("Bảng điểm học sinh: Admin, Trưởng phòng mọi học sinh; CSKH đang chăm sóc; Kế toán thu không", () => {
    const ctx = { customerCareStaffId: "s-cskh" };
    expect(
      resolveStudentAdminCapabilities({ roleType: "admin" } as unknown as FullProfileDto, "/admin", ctx)
        .canViewStudentGradebook,
    ).toBe(true);
    expect(
      resolveStudentAdminCapabilities(fullStaffProfile("s-x", ["sale_customer_care_head"]), "/staff", ctx)
        .canViewStudentGradebook,
    ).toBe(true);
    expect(
      resolveStudentAdminCapabilities(fullStaffProfile("s-cskh", ["customer_care"]), "/staff", ctx)
        .canViewStudentGradebook,
    ).toBe(true);
    expect(
      resolveStudentAdminCapabilities(fullStaffProfile("s-old", ["customer_care"]), "/staff", ctx)
        .canViewStudentGradebook,
    ).toBe(false);
    for (const roles of [["accountant_income"], ["accountant_expense"], ["teacher"]]) {
      expect(
        resolveStudentAdminCapabilities(fullStaffProfile("s-x", roles), "/staff", ctx)
          .canViewStudentGradebook,
      ).toBe(false);
    }
  });

  it("24/12: Kế toán thu không xem màn CSKH của nhân sự (kể cả kiêm Kế toán chi / CSKH)", () => {
    for (const roles of [
      ["accountant_income"],
      ["accountant_income", "accountant_expense"],
    ]) {
      expect(canViewCustomerCareStudentData(fullStaffProfile("s-x", roles), "s-cskh")).toBe(false);
    }
    // CSKH kiêm Kế toán thu: vẫn xem màn CSKH của chính mình, không xem CSKH khác.
    expect(
      canViewCustomerCareStudentData(
        fullStaffProfile("s-cskh", ["customer_care", "accountant_income"]),
        "s-cskh",
      ),
    ).toBe(true);
    expect(
      canViewCustomerCareStudentData(
        fullStaffProfile("s-other", ["customer_care", "accountant_income"]),
        "s-cskh",
      ),
    ).toBe(false);
  });
});
