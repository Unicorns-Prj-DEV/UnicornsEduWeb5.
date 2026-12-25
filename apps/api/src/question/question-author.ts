import { ForbiddenException } from '@nestjs/common';
import type { CourseQuestionWriteScope } from '../class/course-access.service';

/** Kết quả kiểm tra quyền ghi ngân hàng câu hỏi của một khoá. */
export type QuestionWriteAccess = {
  scope: CourseQuestionWriteScope;
  /** Hồ sơ nhân sự của người ghi — tác giả của câu mới. null với Admin thuần. */
  staffId: string | null;
};

export const QUESTION_AUTHOR_ONLY_MESSAGE =
  'Gia sư và Trưởng ban Đào tạo chỉ sửa / xoá được câu hỏi do chính mình tạo. Câu của người khác do đội chuyên môn của khoá hoặc Admin sửa.';

/**
 * Tác giả câu hỏi (CONTEXT.md, 24/12/2026): phạm vi `own` (gia sư, Trưởng ban Đào tạo)
 * chỉ sửa / xoá câu mình là tác giả; phạm vi `all` (đội chuyên môn của khoá, Admin) sửa /
 * xoá mọi câu. Câu không rõ tác giả (`createdByStaffId` null) là câu của đội.
 * Người ghi đã trong phạm vi xem ngân hàng nên báo thiếu quyền (403), không 404.
 */
export function assertCanModifyQuestion(
  access: QuestionWriteAccess,
  createdByStaffId: string | null | undefined,
): void {
  if (access.scope === 'all') return;
  if (access.staffId && createdByStaffId === access.staffId) return;
  throw new ForbiddenException(QUESTION_AUTHOR_ONLY_MESSAGE);
}
