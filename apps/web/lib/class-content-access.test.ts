import { describe, expect, it } from "vitest";
import {
  classContentRouteBase,
  courseLessonEditHref,
  isViewerOnClassRoster,
  mayReachClassContent,
  theoryLessonEditorMode,
} from "./class-content-access";

describe("mayReachClassContent (gợi ý role cho tab Chuyên đề, 24/12/2026)", () => {
  it.each([
    ["Admin (roleType)", true, []],
    ["staff role admin", false, ["admin"]],
    ["gia sư", false, ["teacher"]],
    ["Ban Đào tạo", false, ["training"]],
    ["Trưởng ban Đào tạo", false, ["training_head"]],
    ["Trưởng phòng Sale & CSKH", false, ["sale_customer_care_head"]],
    ["kế toán + gia sư", false, ["accountant_income", "teacher"]],
  ])("%s → true", (_label, isAdmin, staffRoles) => {
    expect(mayReachClassContent({ isAdmin, staffRoles })).toBe(true);
  });

  it.each([
    ["kế toán thu", ["accountant_income"]],
    ["kế toán chi", ["accountant_expense"]],
    ["CSKH", ["customer_care"]],
    ["không role", []],
  ])("%s → false", (_label, staffRoles) => {
    expect(mayReachClassContent({ isAdmin: false, staffRoles })).toBe(false);
  });

  it("thiếu roles → false", () => {
    expect(mayReachClassContent({ isAdmin: false, staffRoles: null })).toBe(false);
  });
});

describe("theoryLessonEditorMode (mục 23)", () => {
  it("tiết của khoá luôn chỉ đọc, kể cả người quản lý", () => {
    expect(theoryLessonEditorMode({ source: "course", canManage: true })).toBe(
      "read-only",
    );
    expect(theoryLessonEditorMode({ source: "course", canManage: false })).toBe(
      "read-only",
    );
  });

  it("tiết riêng lớp (legacy): người quản lý sửa, người chỉ xem đọc", () => {
    expect(theoryLessonEditorMode({ source: "class", canManage: true })).toBe(
      "edit",
    );
    expect(theoryLessonEditorMode({ source: "class", canManage: false })).toBe(
      "read-only",
    );
  });
});

describe("classContentRouteBase", () => {
  it("suy shell từ trang lớp", () => {
    expect(classContentRouteBase("/admin/classes/c1")).toBe("/admin");
    expect(classContentRouteBase("/staff/classes/c1")).toBe("/staff");
  });
});

describe("courseLessonEditHref («Sửa trong khoá»)", () => {
  const lesson = { id: "l1", courseId: "k1", moduleId: "m1" };

  it("tiết của khoá + sửa được khoá → link trang tiết trong khoá", () => {
    expect(
      courseLessonEditHref({
        routeBase: "/staff",
        source: "course",
        canEditCourseContent: true,
        lesson,
      }),
    ).toBe("/staff/courses/k1/modules/m1/lessons/l1");
    expect(
      courseLessonEditHref({
        routeBase: "/admin",
        source: "course",
        canEditCourseContent: true,
        lesson,
      }),
    ).toBe("/admin/courses/k1/modules/m1/lessons/l1");
  });

  it("không sửa được khoá → không có link", () => {
    expect(
      courseLessonEditHref({
        routeBase: "/staff",
        source: "course",
        canEditCourseContent: false,
        lesson,
      }),
    ).toBeNull();
  });

  it("tiết riêng lớp / thiếu khoá hoặc chuyên đề → không có link", () => {
    expect(
      courseLessonEditHref({
        routeBase: "/staff",
        source: "class",
        canEditCourseContent: true,
        lesson,
      }),
    ).toBeNull();
    expect(
      courseLessonEditHref({
        routeBase: "/staff",
        source: "course",
        canEditCourseContent: true,
        lesson: { ...lesson, moduleId: null },
      }),
    ).toBeNull();
    expect(
      courseLessonEditHref({
        routeBase: "/staff",
        source: "course",
        canEditCourseContent: true,
        lesson: null,
      }),
    ).toBeNull();
  });
});

describe("isViewerOnClassRoster (mục 29 — thay tín hiệu 404 staff-ops)", () => {
  const classDetail = {
    teachers: [{ id: "t1", fullName: "Gia sư 1" }],
    trainingManager: { id: "m1", fullName: "QLL" },
    trainingManagerStaffId: "m1",
  };

  it("gia sư đang dạy lớp → true", () => {
    expect(isViewerOnClassRoster(classDetail, "t1")).toBe(true);
  });

  it("Quản lý lớp → true (cả khi chỉ có trainingManagerStaffId)", () => {
    expect(isViewerOnClassRoster(classDetail, "m1")).toBe(true);
    expect(
      isViewerOnClassRoster(
        { teachers: [], trainingManager: null, trainingManagerStaffId: "m1" },
        "m1",
      ),
    ).toBe(true);
  });

  it("không dạy / không quản lý → false", () => {
    expect(isViewerOnClassRoster(classDetail, "x9")).toBe(false);
  });

  it("chưa có roster hoặc staffId → false", () => {
    expect(isViewerOnClassRoster(undefined, "t1")).toBe(false);
    expect(isViewerOnClassRoster(classDetail, null)).toBe(false);
    expect(isViewerOnClassRoster(classDetail, "")).toBe(false);
  });
});
