import type {
  StudentGradebookDto,
  StudentGradebookRowDto,
} from "@/dtos/student-gradebook.dto";
import { formatScore } from "@/lib/attempt-score";
import {
  STUDENT_STATUS_LABEL,
  STUDENT_STATUS_VARIANT,
} from "@/lib/practice-results";

export type StudentGradebookClassGroup = {
  classId: string;
  className: string;
  /** false = học sinh đã rời lớp. */
  inClass: boolean;
  rows: StudentGradebookRowDto[];
};

/** Gom dòng theo lớp, giữ thứ tự API trả (lớp đang học trước, rồi tên lớp). */
export function groupGradebookRows(
  gradebook: StudentGradebookDto | undefined,
): StudentGradebookClassGroup[] {
  const groups: StudentGradebookClassGroup[] = [];
  const byClass = new Map<string, StudentGradebookClassGroup>();
  for (const row of gradebook?.rows ?? []) {
    let group = byClass.get(row.classId);
    if (!group) {
      group = {
        classId: row.classId,
        className: row.className,
        inClass: row.inClass,
        rows: [],
      };
      byClass.set(row.classId, group);
      groups.push(group);
    }
    group.rows.push(row);
  }
  return groups;
}

export type GradebookStatusBadge = {
  label: string;
  variant: "success" | "warning" | "info" | "destructive" | "secondary";
};

/**
 * Nhãn trạng thái một lần giao. Lần giao chưa tới giờ mở mà học sinh chưa làm
 * → «Chưa mở» (không tính là bỏ bài).
 */
export function gradebookStatusBadge(
  row: Pick<StudentGradebookRowDto, "status" | "openAt">,
  now: Date = new Date(),
): GradebookStatusBadge {
  if (
    row.status === "not_started" &&
    row.openAt &&
    new Date(row.openAt).getTime() > now.getTime()
  ) {
    return { label: "Chưa mở", variant: "secondary" };
  }
  return {
    label: STUDENT_STATUS_LABEL[row.status],
    variant: STUDENT_STATUS_VARIANT[row.status],
  };
}

/** Điểm đang tính, vd `8,75/10,00` (IT) hoặc `72/100`; chưa có → «—». */
export function gradebookScoreLabel(
  row: Pick<StudentGradebookRowDto, "score" | "scoreMax" | "scoring">,
): string {
  if (row.score == null || row.scoreMax == null) return "—";
  return formatScore(row.score, row.scoreMax, row.scoring);
}
