import { describe, expect, it } from "vitest";
import type { UserInfoDto } from "@/dtos/Auth.dto";
import { resolvePostLoginRedirect } from "./auth-redirect";

function staffSession(staffRoles: string[]): UserInfoDto {
  return {
    roleType: "staff",
    staffRoles,
    hasStaffProfile: true,
    staffProfileComplete: true,
  } as unknown as UserInfoDto;
}

const adminSession = { roleType: "admin" } as unknown as UserInfoDto;

describe("resolvePostLoginRedirect — `/admin/*` chỉ Admin (25/12/2026, mục 28)", () => {
  it("Admin giữ `next` trên `/admin/*`, mặc định về dashboard admin", () => {
    expect(resolvePostLoginRedirect(adminSession, "/admin/classes?tab=x")).toBe(
      "/admin/classes?tab=x",
    );
    expect(resolvePostLoginRedirect(adminSession, null)).toBe(
      "/admin/dashboard",
    );
    expect(
      resolvePostLoginRedirect(staffSession(["admin"]), "/admin/users"),
    ).toBe("/admin/users");
  });

  it("nhân sự khác mang `next` admin → trang tương ứng trên `/staff/*` (giữ query)", () => {
    expect(
      resolvePostLoginRedirect(
        staffSession(["accountant_income"]),
        "/admin/classes/class-1?tab=hoc-sinh",
      ),
    ).toBe("/staff/classes/class-1?tab=hoc-sinh");
    expect(
      resolvePostLoginRedirect(
        staffSession(["accountant_expense"]),
        "/admin/customer_care_detail/cc-1",
      ),
    ).toBe("/staff/customer-care-detail/cc-1");
  });

  it("không có trang tương ứng / không đủ quyền → điểm vào Trang nhân sự, không bao giờ `/admin`", () => {
    for (const next of [
      "/admin",
      "/admin/dashboard",
      "/admin/dashboard/statistics",
      "/admin/costs",
    ]) {
      expect(
        resolvePostLoginRedirect(staffSession(["accountant_income"]), next),
        next,
      ).toBe("/staff");
    }
    expect(
      resolvePostLoginRedirect({
        ...staffSession(["sale_customer_care_head"]),
        preferredRedirect: "/admin/dashboard",
      } as unknown as UserInfoDto),
    ).toBe("/staff");
  });
});
