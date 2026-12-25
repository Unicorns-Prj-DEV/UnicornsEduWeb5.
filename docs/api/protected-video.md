# Video bảo vệ — API

ADR: [`docs/adr/2026-10-18-protected-video-via-unioj-sync.md`](../adr/2026-10-18-protected-video-via-unioj-sync.md). Thuật ngữ: `CONTEXT.md` › *Video bảo vệ*.

Video tiết lý thuyết (`lessons.video_url`) và recording buổi học (`sessions.recording_url`) phát qua kho UniVideo (HLS mã hoá, Cloudflare Worker) thay cho YouTube nhúng. **Link YouTube không bao giờ tới trình duyệt học sinh.**

## Luồng

```mermaid
sequenceDiagram
    participant Staff
    participant LMS as LMS API
    participant OJ as UNIOJ video-sync
    participant W as Worker UniVideo
    participant HS as Học sinh

    Staff->>LMS: Lưu/đổi video_url / recording_url
    LMS->>OJ: POST /api/video-sync/ {youtube_url}
    loop cron mỗi 60s
      LMS->>OJ: GET /api/video-sync/?youtube_url= (dòng đang xử lý)
    end
    OJ-->>LMS: status, progress, video_id
    HS->>LMS: GET …/playback (kiểm quyền)
    LMS-->>HS: masterUrl = EDGE/t/{token}/v/{video_id}/master.m3u8 (token tự ký, TTL 4h)
    HS->>W: HLS (master → variant → key → segment)
    W-->>HS: 403 khi token hết hạn → player gọi lại …/playback
```

- Module: `apps/api/src/protected-video/` (`ProtectedVideoService`, `UniojVideoSyncClient`, `ProtectedVideoSyncJob`).
- Lưu link: `CourseLessonService.createLesson/updateLesson` gọi `track(url)`; `SessionCreateService.createSession`, `SessionUpdateService.updateSession` gọi `trackSessionRecording(classId, url)` — fire-and-forget, lỗi UNIOJ không làm hỏng lưu tiết/buổi.
- **Ghi hình buổi học theo khoá (30/11):** recording buổi học chỉ gửi UNIOJ khi khoá của lớp bật `courses.record_sessions` (`ProtectedVideoService.isSessionRecordingEnabled`). Khoá tắt: `recording_url` vẫn lưu ở buổi (staff xem, gửi Zalo) nhưng không vào kho; học sinh nhận `hasRecording = false` (timeline + `users/me/student-classes/:classId/sessions`) và `GET …/timeline/sessions/:sessionId/playback` trả `{ state: 'none' }` mà không tự xếp hàng. Danh sách buổi cho staff (`GET /sessions/class/…`, `/sessions/teacher/…`, `GET /staff-ops/classes/:classId/sessions`) trả thêm `recordingEnabled` để form sửa buổi ẩn trạng thái đồng bộ / nút «Thử lại». Bật cờ không backfill buổi cũ — lưu lại buổi để gửi đồng bộ. Video tiết lý thuyết không đổi.
- Cron `EVERY_MINUTE`: gửi tối đa 20 dòng `pending` (mới nhất trước) rồi poll tối đa 50 dòng đang xử lý (cũ nhất trước). UNIOJ GET `404` → dòng về `pending` để gửi lại.
- Token: `b64url({"v":video_id,"tv":1,"exp"}) + "." + b64url(HMAC-SHA256(UNIVIDEO_TOKEN_SECRET, payload_b64))` — giống `UniVideo/src/shared/token.ts`.

## Endpoints học sinh

Cả hai trả `ProtectedVideoPlaybackDto`:

| `state` | Ý nghĩa | UI |
|---|---|---|
| `ready` | `masterUrl`, `expiresAt` (ISO) | Phát HLS |
| `processing` | `stage`: `queued` (chưa có dòng / `pending` / `queued`), `downloading`, `transcoding`, `uploading` (kể cả `ready` mà chưa có `videoId`). `progress`: % tổng của UNIOJ, chỉ tăng (tải về 0, chuyển mã 0→89, tải lên 90); `null` khi bằng 0. `queuePosition`/`queueTotal`: chỉ có khi `stage = queued` và UNIOJ báo, còn lại `null` | «Video đang xử lý» + thanh tiến trình + nhãn giai đoạn: «Đang xếp hàng (thứ X/Y)», «Đang tải video về», «Đang chuyển mã · N%», «Sắp xong · N%». Thanh không xác định khi `queued`/`downloading` |
| `failed` | Đồng bộ UNIOJ lỗi (`status = failed`), chờ staff bấm **Thử lại** | «Video không xem được» — «Video gặp lỗi khi xử lý. Liên hệ gia sư hoặc trợ giảng của lớp nếu em cần xem video này.» |
| `unavailable` | Link không phải YouTube hoặc server thiếu `UNIVIDEO_*` | «Video không khả dụng» |
| `none` | Tiết/buổi không có video | Ẩn player |

### `GET /class/:classId/lessons/:lessonId/playback`

Role `student`. Cùng điều kiện mở tiết với `GET /class/:classId/lessons/:lessonId` (đang học lớp, lớp chưa hết hạn xem nội dung, tiết có trong lớp, không ẩn/lưu trữ, tiết thực hành chưa tới `openAt` → 403).

### `GET /class/:classId/timeline/sessions/:sessionId/playback`

Role `student`. Đang học lớp, lớp chưa hết hạn, buổi thuộc lớp và có dòng timeline. 404 nếu không.

### Response học sinh đã bỏ link YouTube

| Route | Field | Thay bằng |
|---|---|---|
| `GET /class/:classId/lessons`, `GET /class/:classId/lessons/:lessonId` (học sinh) | `videoUrl: null` | `hasVideo: boolean` |
| `GET /users/me/student-classes/:classId/lessons` (danh sách), `GET /users/me/student-classes/:classId/lessons/:lessonId` | `videoUrl: null` | `hasVideo` |
| `GET /courses/:courseId/modules/:moduleId/lessons[/:lessonId]` (khi role `student`) | `videoUrl: null` | `hasVideo` |
| `GET /class/:classId/timeline/student` | `session.recordingUrl: null` | `session.hasRecording` |
| `GET /users/me/student-classes/:classId/sessions` | `recordingUrl: null` | `hasRecording` |

Staff/admin vẫn nhận link gốc (xem trước bằng YouTube).

## Frontend

- Học sinh: `apps/web/components/ui/ProtectedVideoPlayer.tsx` (TanStack Query xin playback, `staleTime: Infinity` vì mỗi lần gọi là token mới → player nạp lại; `processing` hỏi lại 15 giây, `failed` hỏi lại 60 giây để tự hồi phục khi staff bấm Thử lại; khung xử lý: `ProtectedVideoProcessingNotice.tsx` + `components/ui/progress.tsx` (Radix Progress, `value = null` → thanh chạy không xác định, tắt animation khi `prefers-reduced-motion`)) + `ProtectedHlsPlayer.tsx` (Video.js v10 `@videojs/react`, `HlsJsVideo`, nạp qua `next/dynamic` `ssr: false`). Engine báo lỗi cuối (Worker `403` khi token hết hạn) → nhớ vị trí, xin link mới, phát tiếp; tối đa 1 lần / 20 giây để không lặp vô hạn. Mở DevTools → gỡ player.
- Staff: `apps/web/components/admin/ProtectedVideoSyncStatus.tsx` dưới ô link video (`TheoryLessonEditor`, `ClassContentManager`, form sửa buổi `SessionHistoryTable`): badge trạng thái của link **đã lưu** (hỏi lại 15 giây khi đang đồng bộ), nút **Thử lại** khi `failed`; ô nhập khác link đã lưu → nhắc «Lưu để bắt đầu đồng bộ». Prop bắt buộc `source` (`{ lessonId }` / `{ sessionId }`, `ProtectedVideoSyncSource` trong `apps/web/dtos/protected-video.dto.ts`) gửi kèm mọi request; `canSync` (24/12/2026) — `TheoryLessonEditor` truyền `canEdit`, form sửa buổi truyền `!readOnlySessionDetails` (Trưởng ban Đào tạo chỉnh trợ cấp / chế độ chỉ nhận xét không sửa được link) → `false` thì không gọi API, không hiện badge hay **Thử lại**. Backend trả `403`/`404` → ẩn hẳn, không retry query (`isProtectedVideoSyncHiddenError`, `apps/web/lib/protected-video-sync.ts`); `400` (link không còn khớp link đã lưu, khoá tắt ghi hình) → «Không đọc được trạng thái đồng bộ video.».

## Endpoints staff

**Ai dùng được (24/12/2026, CONTEXT «Đồng bộ video»):** người **lưu được link** ở tiết / buổi đó mới xem trạng thái và bấm **Thử lại**; chỉ nhận link đang gắn với một tiết hoặc buổi, không nhận link tuỳ ý. Mỗi request phải kèm **đúng một** trong `lessonId` / `sessionId` (thiếu hoặc có cả hai → `400`).

Guard: `@Roles(admin)` + `@AllowStaffRolesOnAdminRoutes(teacher, training, training_head, lesson_plan, lesson_plan_head)` (`PROTECTED_VIDEO_SYNC_STAFF_ROLES`). Quyền thật xét theo tiết / buổi ở `ProtectedVideoAccessService` (`apps/api/src/protected-video/protected-video-access.service.ts`):

| Nguồn | Được (lưu được link) | `403` (xem được, không lưu được link) | `404` (ngoài phạm vi xem / không tồn tại) |
| --- | --- | --- | --- |
| Tiết của khoá (`lessons.course_id`, `class_id` null) | Admin, đội chuyên môn của khoá — Ban Chuyên môn / Trưởng ban Chuyên môn được gán (`CourseAccessService.canManageCourse`) | Người thấy tiết trong **nội dung lớp** của một lớp đang dùng tiết (gia sư lớp, Quản lý lớp, Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH). Chỉ thấy qua lớp mình **đã nghỉ dạy** → `403` «Bạn đã nghỉ dạy lớp này…» (25/12/2026; còn một lớp xem được thì lý do «chỉ xem» thắng) | Còn lại (Ban Chuyên môn khoá khác, …) |
| Tiết riêng của lớp (cũ, `lessons.class_id`) | Cấp nội dung lớp `manage` (Admin, gia sư active của lớp, Quản lý lớp, Trưởng ban Đào tạo) | Cấp `view` (Trưởng phòng Sale & CSKH); gia sư **đã nghỉ dạy** lớp → `403` «Bạn đã nghỉ dạy lớp này…» (25/12/2026) | Cấp `none` |
| Recording buổi (`sessions.recording_url`) | Người sửa được buổi qua staff-ops (`resolveClassWorkAccess` + `canWorkOnClassSession`): Admin, gia sư dạy buổi đó, Quản lý lớp (mọi buổi của lớp) | Xem được lớp (`resolveClassAccess`) nhưng không sửa nội dung buổi: gia sư cùng lớp với buổi của gia sư khác, Trưởng ban Đào tạo không quản lý lớp, Kế toán chi (chỉ đổi thanh toán / Dạy thử) | Ngoài phạm vi xem lớp |

Sau khi qua quyền: link gửi lên phải trùng `youtube_id` với link đang lưu ở tiết / buổi đó, khác → `400` «Link này không phải link video đang lưu ở tiết / buổi đã chọn…»; recording buổi của lớp mà khoá tắt «Ghi hình buổi học» → `400`. Link không phải YouTube → `200 null` (không có gì để đồng bộ).

### `GET /protected-videos/status?url=<link YouTube>&lessonId=<id>` (hoặc `&sessionId=<id>`)

`ProtectedVideoStatusDto | null` (`null` nếu không phải link YouTube): `youtubeId`, `status` (`pending|queued|downloading|transcoding|uploading|ready|failed`), `progress`, `errorCode`, `lastSyncError`, `queuePosition`, `queueTotal`, `syncedAt`. Link chưa có dòng → `pending`.

### `POST /protected-videos/retry` — body `{ "url": "<link YouTube>", "lessonId": "<id>" }` (hoặc `"sessionId"`)

Đưa dòng về `pending`, xoá lỗi, gửi lại UNIOJ ngay; trả trạng thái mới (hoặc `null`). Bị chặn (`400`/`403`/`404`) → không đụng UNIOJ.

## Cấu hình

`apps/api/.env`: `UNIOJ_API_KEY` (khoá phải có quyền video sync), `UNIOJ_BASE_URL`, `UNIVIDEO_EDGE_URL`, `UNIVIDEO_TOKEN_SECRET` (trùng `TOKEN_SECRET` của VPS + Worker UniVideo). LMS **không** cần KEK.

## Vận hành

1. Điền env, `pnpm db:migrate` — migration `20261023100000_protected_videos` tự backfill mọi link YouTube cũ thành `pending`.
2. Cron gửi dần 20 link/phút (mới nhất trước); học sinh thấy «Video đang xử lý» tới khi `ready`.
3. Theo dõi: `SELECT status, count(*) FROM protected_videos GROUP BY 1;`

### Production (VPS multi-instance)

- Env nằm trong `.env` sửa tay của **từng** thư mục deploy (`/root/UnicornsEdu`, `/root/UnicornsEduEng`, `/root/UnicornsEduJP` — xem `deploy/instances.json`); CI không ghi file này. Instance nào cũng phải có đủ 4 biến ở mục *Cấu hình*.
- Thiếu `UNIVIDEO_EDGE_URL`/`UNIVIDEO_TOKEN_SECRET` mà có `UNIOJ_API_KEY` → đồng bộ vẫn chạy (`protected_videos` lên `ready`) nhưng playback trả `unavailable`, học sinh thấy «Video không khả dụng»; healthcheck vẫn xanh. Dấu hiệu: log api có `UNIVIDEO_EDGE_URL / UNIVIDEO_TOKEN_SECRET chưa cấu hình`.
- Sửa `.env` xong phải tạo lại container (`docker compose -f docker-compose.prod.yml -p unicorns-<id> up -d --no-deps --force-recreate api`, export `COMPOSE_PROJECT_NAME`/`NGINX_PUBLISH` như `scripts/gha-deploy-instance-remote.sh`); `restart` không nạp lại `env_file`.
- Sự cố 16/11/2026: cả 3 instance thiếu `UNIVIDEO_*` từ lúc lên tính năng (#236) → đã bổ sung, backup `.env.bak-20261116-133210`.
