import type { ClassStudent, UpdateClassStudentItemPayload } from "@/dtos/class.dto";
import { formatCurrency } from "@/lib/class.helpers";

/**
 * Một dòng roster gửi lên `PATCH /class/:id/students` — giữ nguyên học phí
 * riêng đang có (bỏ trường null để BE không ghi đè thành «kế thừa lớp»).
 */
export function toClassStudentRosterPayload(
  student: Pick<
    ClassStudent,
    | "id"
    | "customTuitionPerSession"
    | "customTuitionPackageTotal"
    | "customTuitionPackageSession"
  >,
): UpdateClassStudentItemPayload {
  return {
    id: student.id,
    ...(student.customTuitionPerSession != null
      ? { custom_tuition_per_session: student.customTuitionPerSession }
      : {}),
    ...(student.customTuitionPackageTotal != null
      ? { custom_tuition_package_total: student.customTuitionPackageTotal }
      : {}),
    ...(student.customTuitionPackageSession != null
      ? { custom_tuition_package_session: student.customTuitionPackageSession }
      : {}),
  };
}

/**
 * Roster còn lại sau khi chuyển một học sinh sang «Đã nghỉ» (thao tác «Nghỉ
 * học»). Phải dựng từ `GET /class/:id` (đủ học phí riêng) — roster staff-ops
 * bị lược học phí, gửi lên sẽ xoá học phí riêng của các bạn còn lại.
 */
export function buildStopLearningRosterPayload(
  activeStudents: readonly ClassStudent[],
  stoppedStudentId: string,
): UpdateClassStudentItemPayload[] {
  return activeStudents
    .filter((student) => student.id !== stoppedStudentId)
    .map(toClassStudentRosterPayload);
}

/** «1.200.000 ₫ / 12 buổi» — gói học phí hiệu lực của học sinh, null khi chưa có. */
export function getStudentPackageSummary(
  student: Pick<
    ClassStudent,
    "effectiveTuitionPackageTotal" | "effectiveTuitionPackageSession"
  >,
): string | null {
  const effectivePackageTotal = student.effectiveTuitionPackageTotal;
  const effectivePackageSession = student.effectiveTuitionPackageSession;

  if (effectivePackageTotal == null && effectivePackageSession == null) {
    return null;
  }

  return `${formatCurrency(effectivePackageTotal)} / ${effectivePackageSession ?? "—"} buổi`;
}
