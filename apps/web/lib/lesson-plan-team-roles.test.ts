import { describe, expect, it } from "vitest";
import {
  buildLessonPlanRoleAddConfirm,
  buildLessonPlanRoleRemoveConfirm,
  canRemoveLessonPlanRole,
  formatLessonPlanRoleToast,
} from "./lesson-plan-team-roles";

describe("lesson-plan-team-roles", () => {
  it("chỉ cho tắt khi còn role khác (bỏ role cuối → backend 400)", () => {
    expect(canRemoveLessonPlanRole({ hasOtherRoles: true })).toBe(true);
    expect(canRemoveLessonPlanRole({ hasOtherRoles: false })).toBe(false);
  });

  it("xác nhận tắt: destructive, nói rõ mức đè bị xoá và công việc giữ nguyên", () => {
    const request = buildLessonPlanRoleRemoveConfirm("  Nguyễn An ");
    expect(request.variant).toBe("destructive");
    expect(request.title).toBe("Tắt role Ban Chuyên môn?");
    expect(request.description).toContain("Nguyễn An rời đội Ban Chuyên môn");
    expect(request.description).toContain(
      "Mức lương cứng / % vận hành riêng đã đặt cho role này bị xoá",
    );
    expect(request.description).toContain("đã chốt hoặc đã trả giữ nguyên");
    expect(request.description).toContain(
      "Công việc và sản phẩm giáo án của người này giữ nguyên",
    );
  });

  it("xác nhận bật: không destructive, tên trống → «Nhân sự này»", () => {
    const request = buildLessonPlanRoleAddConfirm("   ");
    expect(request.variant).toBeUndefined();
    expect(request.description).toMatch(/^Nhân sự này vào đội Ban Chuyên môn/);
  });

  it("toast theo hướng bật / tắt", () => {
    expect(formatLessonPlanRoleToast("An", true)).toBe(
      "Đã thêm An vào đội Ban Chuyên môn.",
    );
    expect(formatLessonPlanRoleToast("", false)).toBe(
      "Đã tắt role Ban Chuyên môn của Nhân sự.",
    );
  });
});
