/**
 * Bảng điểm học sinh (CONTEXT.md «Bảng điểm học sinh»): điểm đang tính của
 * từng lần giao ở các lớp học sinh đang / đã học. Chỉ đọc — không có bài làm.
 * `GET /student/:id/gradebook` — Admin, Trưởng phòng Sale & CSKH, CSKH đang
 * chăm sóc học sinh.
 */
import type { AttemptScoringDto } from "@/dtos/attempt.dto";
import type { PracticeStatsStudentStatus } from "@/dtos/practice-stats.dto";

export interface StudentGradebookRowDto {
  classId: string;
  className: string;
  /** id lần giao (`class_content_items.id`). */
  assignmentId: string;
  title: string;
  openAt: string | null;
  closeAt: string | null;
  /** false = học sinh đã rời lớp (chỉ còn lần giao đã làm). */
  inClass: boolean;
  scoring: AttemptScoringDto;
  /** Điểm đang tính; null = chưa có lượt chấm xong. */
  score: number | null;
  scoreMax: number | null;
  /** Giờ nộp của lượt đang tính điểm. */
  scoredAt: string | null;
  /** Số lượt đã nộp. */
  attemptCount: number;
  status: PracticeStatsStudentStatus;
}

export interface StudentGradebookDto {
  studentId: string;
  studentName: string;
  rows: StudentGradebookRowDto[];
}
