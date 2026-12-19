import { beforeEach, describe, expect, it, vi } from "vitest";

const { getMock, patchMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  patchMock: vi.fn(),
}));

vi.mock("../client", () => ({
  api: { get: getMock, patch: patchMock, post: vi.fn(), delete: vi.fn() },
}));

import { getClassById, updateClassSchedule } from "./staff-ops.api";

// Prisma Decimal về JSON là string; TutorCard chỉ nhận number nên trước đây
// trang staff hiện «0.00%» cho tỷ lệ trợ cấp Quản lý lớp (19/12/2026).
describe("staff-ops.api chuẩn hoá Decimal của lớp", () => {
  beforeEach(() => {
    getMock.mockReset();
    patchMock.mockReset();
  });

  it("getClassById đổi trainingManagerRatePercent string → number", async () => {
    getMock.mockResolvedValue({
      data: {
        id: "UNICL-1",
        name: "Lớp A",
        trainingManagerRatePercent: "7",
        teachers: [{ id: "T1", operatingDeductionRatePercent: "2.5" }],
      },
    });

    const result = await getClassById("UNICL-1");

    expect(result.trainingManagerRatePercent).toBe(7);
    expect(result.teachers?.[0]?.operatingDeductionRatePercent).toBe(2.5);
  });

  it("updateClassSchedule chuẩn hoá class trong response, giữ warnings", async () => {
    patchMock.mockResolvedValue({
      data: {
        class: { id: "UNICL-1", name: "Lớp A", trainingManagerRatePercent: "12.50" },
        warnings: ["w"],
      },
    });

    const result = await updateClassSchedule("UNICL-1", { schedule: [] });

    expect(result.class.trainingManagerRatePercent).toBe(12.5);
    expect(result.warnings).toEqual(["w"]);
  });
});
