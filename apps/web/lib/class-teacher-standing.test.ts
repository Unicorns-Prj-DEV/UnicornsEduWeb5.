import { describe, expect, it } from "vitest";
import { resolveClassTeacherStandingView } from "./class-teacher-standing";

describe("resolveClassTeacherStandingView (gia sư đã nghỉ dạy chỉ xem, 24/12/2026)", () => {
  const roster = { teachers: [{ id: "t1", fullName: "Gia sư 1" }] };

  it("gia sư đang dạy lớp → có quyền gia sư", () => {
    expect(
      resolveClassTeacherStandingView({ isTeacher: true, staffId: "t1", classDetail: roster }),
    ).toEqual({
      teacherAssignedToClass: true,
      hasTeacherSelfServiceAccess: true,
      isFormerTeacherView: false,
    });
  });

  it("gia sư đã nghỉ dạy (BE viewerIsFormerTeacher) → read-only, không quyền gia sư", () => {
    expect(
      resolveClassTeacherStandingView({
        isTeacher: true,
        staffId: "t9",
        classDetail: { teachers: roster.teachers, viewerIsFormerTeacher: true },
      }),
    ).toEqual({
      teacherAssignedToClass: false,
      hasTeacherSelfServiceAccess: false,
      isFormerTeacherView: true,
    });
  });

  it("kiêm gia sư nhưng không dạy lớp này (vd Ban Đào tạo) → không quyền gia sư", () => {
    expect(
      resolveClassTeacherStandingView({ isTeacher: true, staffId: "x1", classDetail: roster }),
    ).toEqual({
      teacherAssignedToClass: false,
      hasTeacherSelfServiceAccess: false,
      isFormerTeacherView: false,
    });
  });

  it("không mang role gia sư → không quyền gia sư dù có trong roster", () => {
    expect(
      resolveClassTeacherStandingView({ isTeacher: false, staffId: "t1", classDetail: roster })
        .hasTeacherSelfServiceAccess,
    ).toBe(false);
  });

  it("chưa có lớp hoặc staffId → false", () => {
    expect(
      resolveClassTeacherStandingView({ isTeacher: true, staffId: "t1", classDetail: undefined }),
    ).toEqual({
      teacherAssignedToClass: false,
      hasTeacherSelfServiceAccess: false,
      isFormerTeacherView: false,
    });
    expect(
      resolveClassTeacherStandingView({ isTeacher: true, staffId: "", classDetail: roster })
        .hasTeacherSelfServiceAccess,
    ).toBe(false);
  });
});
