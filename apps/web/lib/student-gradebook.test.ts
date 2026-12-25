import { describe, expect, it } from "vitest";
import type { StudentGradebookRowDto } from "@/dtos/student-gradebook.dto";
import {
  gradebookScoreLabel,
  gradebookStatusBadge,
  groupGradebookRows,
} from "./student-gradebook";

function row(over: Partial<StudentGradebookRowDto>): StudentGradebookRowDto {
  return {
    classId: "cls-1",
    className: "12A3",
    assignmentId: "cci-1",
    title: "Đề A",
    openAt: null,
    closeAt: null,
    inClass: true,
    scoring: "equal_100",
    score: null,
    scoreMax: null,
    scoredAt: null,
    attemptCount: 0,
    status: "not_started",
    ...over,
  };
}

describe("groupGradebookRows", () => {
  it("gom theo lớp, giữ thứ tự API", () => {
    const groups = groupGradebookRows({
      studentId: "stu-1",
      studentName: "An",
      rows: [
        row({ classId: "b", className: "B", assignmentId: "b1" }),
        row({ classId: "b", className: "B", assignmentId: "b2" }),
        row({
          classId: "a",
          className: "A",
          assignmentId: "a1",
          inClass: false,
        }),
      ],
    });
    expect(
      groups.map((g) => [g.classId, g.inClass, g.rows.map((r) => r.assignmentId)]),
    ).toEqual([
      ["b", true, ["b1", "b2"]],
      ["a", false, ["a1"]],
    ]);
  });

  it("chưa có dữ liệu → rỗng", () => {
    expect(groupGradebookRows(undefined)).toEqual([]);
  });
});

describe("gradebookStatusBadge", () => {
  const now = new Date("2026-12-25T10:00:00Z");

  it("chưa làm + chưa tới giờ mở → Chưa mở", () => {
    expect(
      gradebookStatusBadge(
        row({ status: "not_started", openAt: "2026-12-26T00:00:00Z" }),
        now,
      ),
    ).toEqual({ label: "Chưa mở", variant: "secondary" });
  });

  it("chưa làm + đã mở → Chưa làm", () => {
    expect(
      gradebookStatusBadge(
        row({ status: "not_started", openAt: "2026-12-24T00:00:00Z" }),
        now,
      ),
    ).toEqual({ label: "Chưa làm", variant: "destructive" });
  });

  it("chờ chấm / đã chấm theo nhãn Kết quả lần giao", () => {
    expect(gradebookStatusBadge(row({ status: "pending_essay" }), now)).toEqual({
      label: "Chờ chấm",
      variant: "warning",
    });
    expect(gradebookStatusBadge(row({ status: "graded" }), now)).toEqual({
      label: "Đã chấm",
      variant: "success",
    });
  });
});

describe("gradebookScoreLabel", () => {
  it("chưa có điểm → —", () => {
    expect(gradebookScoreLabel(row({}))).toBe("—");
  });

  it("thang 100 và thang IT (1/100 điểm)", () => {
    expect(
      gradebookScoreLabel(row({ score: 72, scoreMax: 100, scoring: "equal_100" })),
    ).toBe("72/100");
    expect(
      gradebookScoreLabel(
        row({ score: 875, scoreMax: 1000, scoring: "absolute_it" }),
      ),
    ).toBe("8,75/10,00");
  });
});
