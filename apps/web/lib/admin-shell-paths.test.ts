import { describe, expect, it } from "vitest";
import { resolveStaffPathForAdminPath } from "./admin-shell-paths";

describe("resolveStaffPathForAdminPath (25/12/2026, mục 28)", () => {
  it.each([
    ["/admin/classes", "/staff/classes"],
    ["/admin/classes/class-1", "/staff/classes/class-1"],
    [
      "/admin/classes/class-1/practice/c-1/students/st-1",
      "/staff/classes/class-1/practice/c-1/students/st-1",
    ],
    ["/admin/students/student_1", "/staff/students/student_1"],
    ["/admin/staffs/UNISTAFF-1", "/staff/staffs/UNISTAFF-1"],
    ["/admin/customer_care_detail/cc-1", "/staff/customer-care-detail/cc-1"],
    ["/admin/lesson_plan_detail/lp-1", "/staff/lesson-plan-detail/lp-1"],
    ["/admin/accountant_detail", "/staff/accountant-detail"],
    ["/admin/assistant_detail", "/staff/assistant-detail"],
    ["/admin/communication_detail", "/staff/communication-detail"],
    ["/admin/technical_detail", "/staff/technical-detail"],
    ["/admin/training_detail", "/staff/training-detail"],
    ["/admin/training_head_detail", "/staff/training-head-detail"],
    ["/admin/sale_detail", "/staff/sale-detail"],
    ["/admin/lesson-plans/tasks/t-1", "/staff/lesson-plans/tasks/t-1"],
    ["/admin/lesson-manage-details", "/staff/lesson-manage-details"],
    [
      "/admin/courses/c-1/modules/m-1/lessons/new",
      "/staff/courses/c-1/modules/m-1/lessons/new",
    ],
    ["/admin/wallet-direct-topup-requests", "/staff/wallet-direct-topup-requests"],
    ["/admin/system-settings", "/staff/system-settings"],
    ["/admin/notification", "/staff/notification"],
  ])("%s → %s", (adminPath, staffPath) => {
    expect(resolveStaffPathForAdminPath(adminPath)).toBe(staffPath);
  });

  it("chỉ đổi `_` → `-` ở segment đầu (segment sau có thể là id)", () => {
    expect(resolveStaffPathForAdminPath("/admin/customer_care_detail/a_b")).toBe(
      "/staff/customer-care-detail/a_b",
    );
  });

  it.each([
    "/admin",
    "/admin/",
    "/admin/dashboard",
    "/admin/dashboard/statistics",
    "/admin/home",
    "/admin/categories",
    "/admin/lessons",
    "/admin/some-future-page",
    "/administrator",
    "/staff/classes",
  ])("%s không có trang nhân sự tương ứng → /staff", (adminPath) => {
    expect(resolveStaffPathForAdminPath(adminPath)).toBe("/staff");
  });
});
