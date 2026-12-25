import type { MissedTeachingAlert } from "@/dtos/session.dto";

/**
 * Cảnh báo chưa dạy của khung giờ «Chưa có gia sư» (24/12/2026). Chỉ người xem
 * mọi lớp (Admin, Kế toán chi, hai trưởng) nhận; chỉ để biết — chưa giải trình
 * vắng / xếp bù được vì giải trình và buổi bù gắn với một gia sư.
 */
export function isUnassignedSlotAlert(alert: MissedTeachingAlert): boolean {
  return Boolean(alert.unassignedSlot) || !alert.teacherId;
}
