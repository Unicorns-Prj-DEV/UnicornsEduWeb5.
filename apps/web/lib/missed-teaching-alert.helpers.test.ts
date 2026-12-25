import { describe, expect, it } from "vitest";
import type { MissedTeachingAlert } from "@/dtos/session.dto";
import { isUnassignedSlotAlert } from "./missed-teaching-alert.helpers";

const baseAlert: MissedTeachingAlert = {
  id: "class-1:teacher-1:slot-1:2026-12-21",
  classId: "class-1",
  className: "Lớp A",
  teacherId: "teacher-1",
  teacherName: "Gia sư A",
  scheduleEntryId: "slot-1",
  originalDate: "2026-12-21",
  scheduledStartTime: "18:00:00",
  scheduledEndTime: "19:30:00",
  status: "pending_explanation",
};

describe("isUnassignedSlotAlert (Slot chưa có gia sư, 24/12/2026)", () => {
  it("cảnh báo có gia sư không phải slot trống", () => {
    expect(isUnassignedSlotAlert(baseAlert)).toBe(false);
  });

  it("cờ unassignedSlot từ backend", () => {
    expect(
      isUnassignedSlotAlert({
        ...baseAlert,
        id: "class-1:unassigned:slot-1:2026-12-21",
        teacherId: null,
        teacherName: null,
        unassignedSlot: true,
      }),
    ).toBe(true);
  });

  it("teacherId null dù thiếu cờ vẫn coi là slot trống", () => {
    expect(isUnassignedSlotAlert({ ...baseAlert, teacherId: null })).toBe(true);
  });
});
