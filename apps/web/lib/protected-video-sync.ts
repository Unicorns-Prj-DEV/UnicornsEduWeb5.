import { isAxiosError } from "axios";
import type { ProtectedVideoSyncSource } from "@/dtos/protected-video.dto";

/** Query / body gửi kèm link: đúng một trong `lessonId` / `sessionId`. */
export function protectedVideoSyncParams(
  url: string,
  source: ProtectedVideoSyncSource,
): { url: string; lessonId?: string; sessionId?: string } {
  return "lessonId" in source
    ? { url, lessonId: source.lessonId }
    : { url, sessionId: source.sessionId };
}

/**
 * 24/12/2026: chỉ người lưu được link ở tiết / buổi đó xem trạng thái đồng bộ và
 * bấm Thử lại. 403 (xem được tiết / buổi nhưng không lưu được link — vd. tiết của
 * khoá mở từ nội dung lớp) và 404 (ngoài phạm vi xem) → ẩn hẳn badge + nút, không
 * báo lỗi oan, không retry query.
 */
export function isProtectedVideoSyncHiddenError(error: unknown): boolean {
  if (!isAxiosError(error)) return false;
  const status = error.response?.status;
  return status === 403 || status === 404;
}
