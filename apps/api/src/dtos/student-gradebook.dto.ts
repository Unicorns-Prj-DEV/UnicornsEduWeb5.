import type {
  AttemptScoringDto,
  PracticeStatsStudentStatus,
} from 'src/dtos/attempt.dto';

/**
 * Một dòng Bảng điểm học sinh = một lần giao luyện tập (CONTEXT.md «Bảng điểm
 * học sinh»). Chỉ đọc: không kèm bài làm / đáp án.
 */
export interface StudentGradebookRowDto {
  classId: string;
  className: string;
  /** `class_content_items.id` (lần giao). */
  assignmentId: string;
  /** Tên tiết luyện tập. */
  title: string;
  openAt: Date | null;
  closeAt: Date | null;
  /** `true` = học sinh đang học lớp này; `false` = đã rời lớp (chỉ hiện lần giao đã làm). */
  inClass: boolean;
  /** Thang điểm của lượt đang tính (hoặc lượt gần nhất / thang hiện tại khi chưa có). */
  scoring: AttemptScoringDto;
  /** Điểm đang tính = lượt đã chấm xong có giờ nộp muộn nhất; null nếu chưa có. */
  score: number | null;
  /** Điểm tối đa của lượt đang tính; null nếu chưa có. */
  scoreMax: number | null;
  /** Giờ nộp lượt đang tính. */
  scoredAt: Date | null;
  /** Số lượt đã nộp (submitted / timed_out). */
  attemptCount: number;
  /**
   * `pending_essay` = lượt nộp mới nhất còn tự luận chưa chấm («chờ chấm»; điểm
   * vẫn là lượt chấm xong trước đó nếu có). `in_progress` = đang làm lượt mới.
   */
  status: PracticeStatsStudentStatus;
}

export interface StudentGradebookDto {
  studentId: string;
  studentName: string;
  rows: StudentGradebookRowDto[];
}
