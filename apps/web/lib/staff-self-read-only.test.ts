import { describe, expect, it } from "vitest";
import type { UserInfoDto } from "@/dtos/Auth.dto";
import type { FullProfileDto } from "@/dtos/profile.dto";
import {
  STAFF_SELF_READ_ONLY_HOME,
  isStaffSelfReadOnly,
} from "./staff-self-read-only";
import { resolveAdminShellAccess } from "./admin-shell-access";
import { resolveStaffShellRouteAccess } from "./staff-shell-access";

function sessionUser(options: {
  roleType?: "staff" | "student" | "admin";
  selfReadOnly?: boolean;
  staffRoles?: string[];
}): UserInfoDto {
  return {
    roleType: options.roleType ?? "staff",
    // BE không trả role của người ngừng hoạt động; giữ role để chắc FE cũng
    // không dùng chúng khi có cờ.
    staffRoles: options.staffRoles ?? ["teacher", "customer_care"],
    hasStaffProfile: !options.selfReadOnly,
    staffProfileComplete: !options.selfReadOnly,
    access: {
      staff: {
        canAccess: true,
        profileComplete: !options.selfReadOnly,
        selfReadOnly: options.selfReadOnly ?? false,
      },
    },
  } as unknown as UserInfoDto;
}

function fullProfile(
  status: "active" | "inactive" | null,
  roleType: "staff" | "admin" = "staff",
): FullProfileDto {
  return {
    roleType,
    staffInfo: status
      ? { id: "S1", status, roles: ["teacher", "customer_care"] }
      : null,
  } as unknown as FullProfileDto;
}

describe("isStaffSelfReadOnly (nhân sự ngừng hoạt động)", () => {
  it("đọc cờ access.staff.selfReadOnly từ session", () => {
    expect(isStaffSelfReadOnly(sessionUser({ selfReadOnly: true }))).toBe(true);
    expect(isStaffSelfReadOnly(sessionUser({ selfReadOnly: false }))).toBe(
      false,
    );
  });

  it("full profile: suy ra từ staffInfo.status", () => {
    expect(isStaffSelfReadOnly(fullProfile("inactive"))).toBe(true);
    expect(isStaffSelfReadOnly(fullProfile("active"))).toBe(false);
    expect(isStaffSelfReadOnly(fullProfile(null))).toBe(false);
  });

  it("admin và người chưa đăng nhập không bao giờ ở chế độ này", () => {
    expect(isStaffSelfReadOnly(fullProfile("inactive", "admin"))).toBe(false);
    expect(
      isStaffSelfReadOnly(sessionUser({ roleType: "admin", selfReadOnly: true })),
    ).toBe(false);
    expect(isStaffSelfReadOnly(null)).toBe(false);
    expect(isStaffSelfReadOnly(undefined)).toBe(false);
  });
});

describe("staff shell cho nhân sự ngừng hoạt động", () => {
  const inactive = sessionUser({ selfReadOnly: true });

  it("chỉ vào được /staff/profile", () => {
    const access = resolveStaffShellRouteAccess(inactive, "/staff/profile");
    expect(access.isAllowed).toBe(true);
    expect(access.redirectHref).toBeNull();
    expect(access.context.isSelfReadOnly).toBe(true);
    expect(access.context.staffRoles).toEqual([]);
  });

  it.each([
    "/staff",
    "/staff/classes",
    "/staff/classes/C1",
    "/staff/students",
    "/staff/customer-care-detail",
    "/staff/notes-subject",
    "/staff/calendar",
  ])("%s → về /staff/profile, không đòi hoàn thiện hồ sơ", (pathname) => {
    const access = resolveStaffShellRouteAccess(inactive, pathname);
    expect(access.isAllowed).toBe(false);
    expect(access.redirectHref).toBe(STAFF_SELF_READ_ONLY_HOME);
    expect(access.context.shouldRedirectToUserProfile).toBe(false);
  });

  it("nhân sự đang hoạt động không bị ảnh hưởng", () => {
    const active = sessionUser({ selfReadOnly: false, staffRoles: ["teacher"] });
    const access = resolveStaffShellRouteAccess(active, "/staff/profile");
    expect(access.isAllowed).toBe(true);
    expect(access.context.isSelfReadOnly).toBe(false);
  });
});

describe("admin shell cho nhân sự ngừng hoạt động", () => {
  it("full profile còn staffInfo.roles nhưng không cấp quyền role nào", () => {
    const profile = {
      roleType: "staff",
      staffInfo: {
        id: "S1",
        status: "inactive",
        roles: ["admin", "customer_care", "accountant_income"],
      },
    } as unknown as FullProfileDto;
    const access = resolveAdminShellAccess(profile);
    expect(access.staffRoles).toEqual([]);
    expect(access.isAdmin).toBe(false);
    expect(access.isCustomerCare).toBe(false);
    expect(access.isAccountantIncome).toBe(false);
  });
});
