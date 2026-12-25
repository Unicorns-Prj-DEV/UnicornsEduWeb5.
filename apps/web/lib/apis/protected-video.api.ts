import { api } from "@/lib/client";
import type {
  ProtectedVideoPlaybackDto,
  ProtectedVideoSource,
  ProtectedVideoStatusDto,
  ProtectedVideoSyncSource,
} from "@/dtos/protected-video.dto";
import { protectedVideoSyncParams } from "@/lib/protected-video-sync";

const enc = encodeURIComponent;

export function protectedVideoPlaybackPath(source: ProtectedVideoSource): string {
  return source.kind === "lesson"
    ? `/class/${enc(source.classId)}/lessons/${enc(source.lessonId)}/playback`
    : `/class/${enc(source.classId)}/timeline/sessions/${enc(source.sessionId)}/playback`;
}

/** Link phát đã ký (mỗi lần gọi là một token mới, TTL 4 giờ). */
export async function getProtectedVideoPlayback(
  source: ProtectedVideoSource,
): Promise<ProtectedVideoPlaybackDto> {
  const { data } = await api.get<ProtectedVideoPlaybackDto>(
    protectedVideoPlaybackPath(source),
  );
  return data;
}

/**
 * Trạng thái Đồng bộ video của link đang lưu ở tiết / buổi `source`; null nếu không
 * phải link YouTube. 403/404 khi người xem không lưu được link ở đó (24/12/2026).
 */
export async function getProtectedVideoStatus(
  url: string,
  source: ProtectedVideoSyncSource,
): Promise<ProtectedVideoStatusDto | null> {
  const { data } = await api.get<ProtectedVideoStatusDto | null>(
    "/protected-videos/status",
    { params: protectedVideoSyncParams(url, source) },
  );
  return data || null;
}

export async function retryProtectedVideo(
  url: string,
  source: ProtectedVideoSyncSource,
): Promise<ProtectedVideoStatusDto | null> {
  const { data } = await api.post<ProtectedVideoStatusDto | null>(
    "/protected-videos/retry",
    protectedVideoSyncParams(url, source),
  );
  return data || null;
}
