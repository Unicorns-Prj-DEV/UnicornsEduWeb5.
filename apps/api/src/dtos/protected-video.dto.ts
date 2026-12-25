import type { ProtectedVideoStatus } from 'generated/enums';

/** Trạng thái Đồng bộ video cho staff (badge + nút Thử lại). */
export interface ProtectedVideoStatusDto {
  youtubeId: string;
  status: ProtectedVideoStatus;
  progress: number;
  errorCode: string | null;
  lastSyncError: string | null;
  queuePosition: number | null;
  queueTotal: number | null;
  syncedAt: string | null;
}

/**
 * Body `POST /protected-videos/retry`. Cần đúng một trong `lessonId` / `sessionId`:
 * tiết / buổi đang giữ link (24/12/2026 — không nhận link tuỳ ý). Query của
 * `GET /protected-videos/status` dùng cùng ba field.
 */
export interface ProtectedVideoRetryDto {
  url: string;
  lessonId?: string;
  sessionId?: string;
}

/** Giai đoạn đồng bộ học sinh thấy (`pending` gộp vào `queued`). */
export type ProtectedVideoProcessingStage =
  | 'queued'
  | 'downloading'
  | 'transcoding'
  | 'uploading';

/**
 * Link phát cho học sinh. Không bao giờ chứa link YouTube hay youtube_id.
 * - `ready`: `masterUrl` HLS đã ký, hết hạn ở `expiresAt` (Worker trả 403 sau đó).
 * - `processing`: đang đồng bộ — `stage`, `progress` (% tổng, `null` khi 0), vị trí hàng đợi.
 * - `failed`: đồng bộ lỗi, chờ staff Thử lại (Thử lại → về `processing`).
 * - `unavailable`: link không phải YouTube hoặc server chưa cấu hình kho video.
 * - `none`: tiết/buổi không có video.
 */
export type ProtectedVideoPlaybackDto =
  | { state: 'ready'; masterUrl: string; expiresAt: string }
  | {
      state: 'processing';
      stage: ProtectedVideoProcessingStage;
      progress: number | null;
      queuePosition: number | null;
      queueTotal: number | null;
    }
  | { state: 'failed' }
  | { state: 'unavailable' }
  | { state: 'none' };
