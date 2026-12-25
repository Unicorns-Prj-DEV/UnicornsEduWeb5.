import { describe, expect, it } from "vitest";
import type { ClassStudent } from "@/dtos/class.dto";
import {
  buildStopLearningRosterPayload,
  getStudentPackageSummary,
  toClassStudentRosterPayload,
} from "./class-student-roster-payload";

const student = (overrides: Partial<ClassStudent> & { id: string }): ClassStudent =>
  ({ fullName: overrides.id, status: "active", ...overrides }) as ClassStudent;

describe("toClassStudentRosterPayload", () => {
  it("giữ học phí riêng đang có, kể cả 0 (miễn phí)", () => {
    expect(
      toClassStudentRosterPayload(
        student({
          id: "S1",
          customTuitionPerSession: 0,
          customTuitionPackageTotal: 1_200_000,
          customTuitionPackageSession: 12,
        }),
      ),
    ).toEqual({
      id: "S1",
      custom_tuition_per_session: 0,
      custom_tuition_package_total: 1_200_000,
      custom_tuition_package_session: 12,
    });
  });

  it("bỏ trường null / thiếu (không ghi đè thành kế thừa lớp)", () => {
    expect(
      toClassStudentRosterPayload(student({ id: "S2", customTuitionPerSession: null })),
    ).toEqual({ id: "S2" });
  });
});

describe("buildStopLearningRosterPayload", () => {
  it("bỏ học sinh nghỉ, giữ nguyên gói của các bạn còn lại", () => {
    expect(
      buildStopLearningRosterPayload(
        [
          student({ id: "S1", customTuitionPackageTotal: 900_000 }),
          student({ id: "S2" }),
          student({ id: "S3", customTuitionPackageSession: 8 }),
        ],
        "S2",
      ),
    ).toEqual([
      { id: "S1", custom_tuition_package_total: 900_000 },
      { id: "S3", custom_tuition_package_session: 8 },
    ]);
  });

  it("học sinh cuối cùng nghỉ → roster rỗng", () => {
    expect(buildStopLearningRosterPayload([student({ id: "S1" })], "S1")).toEqual([]);
  });
});

describe("getStudentPackageSummary", () => {
  it("chưa có gói → null", () => {
    expect(getStudentPackageSummary({})).toBeNull();
  });

  it("có số buổi nhưng thiếu tổng → «— / n buổi»", () => {
    expect(getStudentPackageSummary({ effectiveTuitionPackageSession: 10 })).toBe(
      "— / 10 buổi",
    );
  });

  it("có tổng nhưng thiếu số buổi → «… / — buổi»", () => {
    expect(getStudentPackageSummary({ effectiveTuitionPackageTotal: 0 })).toMatch(
      / \/ — buổi$/,
    );
  });
});
