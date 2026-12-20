# Đồng bộ học sinh Moodle THPTQG (instance IT)

- Thuật ngữ: `CONTEXT.md` § «Đồng bộ học sinh Moodle THPTQG».
- Kiến trúc: `docs/adr/2026-12-13-moodle-student-sync-separate-outbox.md`.
- API phía Moodle: tài liệu «API Moodle THPTQG: Đồng bộ học sinh từ LMS» (13/12/2026) của đội Moodle. Cơ sở API `https://tinthpt.uniedu.vn/local/unipartner/api.php`, hợp đồng giống partner-students của UNIOJ (`docs/api/unioj-student-sync-request.md`), khác ở ảnh chụp quyền: `course_ids` + `leave_all_courses`.

## 1. Luật nghiệp vụ

| Việc | Luật |
|---|---|
| Liên kết Moodle | Trên **từng lớp** LMS (20/12/2026): `classes.moodle_course_urls` (link `…/course/view.php?id=N`). Mỗi lớp gắn khoá Moodle riêng — vd lớp A → `id=2` (cơ bản), lớp B → `id=3` (nâng cao), lớp C → `id=4` (luyện đề). Admin, Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH sửa ở card «Liên kết Moodle» trên trang lớp; sửa xong ghi lệnh cho học sinh của lớp. Trước 20/12 đặt ở khoá học (`courses.moodle_course_urls`, nay deprecated, migration chép sang các lớp của khoá) |
| Vào lớp / rời lớp / nghỉ học | Vào lớp → ghi danh khoá Moodle của lớp. Rời lớp → treo ghi danh khoá đó (trừ khi còn học lớp khác gắn cùng khoá). Nghỉ học → treo mọi ghi danh |
| Quyền Moodle | Hợp `course_ids` của Liên kết Moodle các lớp đang học (`student_class.status = active`), **không xét giai đoạn học** (từ 20/12/2026; Moodle THPTQG không có học sinh test / học thử). Nghỉ học / xoá hồ sơ: `[]` + `leave_all_courses: true` |
| Tạo tài khoản lúc tạo học sinh | Checkbox `create_moodle_account` (mặc định không chọn). Đã chọn mà Moodle từ chối / không trả lời → không tạo tài khoản LMS. Gọi Moodle **trước** UNIOJ. Lệnh tạo gửi kèm `course_ids` = khoá Moodle của các lớp xếp trong form (ghi danh ngay), sau đó vẫn ghi lệnh `PUT access` như cũ |
| Tài khoản OJ lúc tạo học sinh | Checkbox `create_unioj_account` (mặc định không chọn; trước 13/12/2026 luôn tạo khi bật đồng bộ UNIOJ) |
| Tạo sau | Trên hồ sơ, mật khẩu tạm do người tạo gõ (≥ 6 ký tự), username = account handle LMS. Áp cho cả UNIOJ và Moodle |
| Ghép | Gắn mã hồ sơ vào tài khoản Moodle tạo tay có sẵn (`POST …/link/`) |
| Quyền thao tác | Tạo sau / ghép (OJ và Moodle): Admin, Trưởng phòng Sale & CSKH mọi học sinh; CSKH chỉ học sinh mình chăm sóc |
| Phía học sinh | Không hiện gì về Moodle |
| Công tắc `MOODLE_STUDENT_SYNC_ENABLED` | Tắt (mặc định): không tạo tài khoản Moodle, ẩn Liên kết Moodle, không ghi lệnh. Ghép vẫn chạy. Bật: lúc khởi động, ghi lệnh cho mọi học sinh có `moodle_username` mà chưa từng có lệnh |

## 2. Cấu hình

```
MOODLE_API_BASE="https://tinthpt.uniedu.vn/local/unipartner/api.php"
MOODLE_API_KEY=""                  # unip_… do đội Moodle cấp, khác UNIOJ_API_KEY
MOODLE_STUDENT_SYNC_ENABLED="false"
```

Chỉ có tác dụng khi `LMS_PROFILE=it`. Client không theo redirect (`3xx` = sai base URL).

## 3. Endpoint LMS

### 3.1 `GET /moodle-student-sync/status`

Admin, Trưởng phòng Sale & CSKH, CSKH. Trả `{ enabled: boolean, linkAvailable: boolean }`.
- `enabled`: instance IT **và** công tắc bật. Web dùng để bật được công tắc «Tạo tài khoản Moodle» trong form tạo học sinh, nút «Tạo tài khoản Moodle» trên hồ sơ và card Liên kết Moodle của lớp. Quyền gọi: Admin, Trưởng phòng Sale & CSKH, CSKH, Trưởng ban Đào tạo.
- `linkAvailable`: instance IT (không phụ thuộc công tắc). Web dùng để hiện nút «Ghép Moodle», và để **hiện** công tắc «Tạo tài khoản Moodle» trong form tạo học sinh: `linkAvailable && !enabled` → công tắc hiện nhưng khoá, kèm dòng «Đồng bộ Moodle đang tắt trên server» (backend sẽ trả 400 nếu vẫn gửi `create_moodle_account`).

### 3.2 `GET /moodle-student-sync/username-check?username=`

Cùng quyền như 3.1. Trả `{ enabled, username, available, reason: null | 'INVALID_FORMAT' | 'TAKEN', message }`, giống `GET /unioj-student-sync/username-check`. `503 { code: 'MOODLE_UNAVAILABLE' }` khi Moodle không phản hồi.

### 3.3 `POST /users/student`, `POST /users` (role student)

Thêm vào body:

| Trường | Kiểu | Mô tả |
|---|---|---|
| `create_unioj_account` | boolean, tuỳ chọn | Tạo tài khoản UNIOJ cùng lúc. Chỉ nhận khi đồng bộ UNIOJ bật, ngược lại `400` |
| `create_moodle_account` | boolean, tuỳ chọn | Tạo Tài khoản Moodle cùng lúc. Chỉ nhận khi đồng bộ Moodle bật, ngược lại `400` |

Role khác student mà gửi một trong hai cờ → `400`. Username hai bên = `account_handle` LMS.

Thứ tự khi chọn cả hai:
1. Kiểm tra công tắc + luật username, và handle/email chưa có trên LMS.
2. Hỏi UNIOJ username còn trống (`username-check`); đã có → `400`, chưa tạo gì.
3. Tạo Moodle (`POST /partner-students/`, `external_id` = mã hồ sơ sẽ tạo, `course_ids` = hợp Liên kết Moodle của các lớp trong `class_ids`, tính bởi `MoodleStudentSyncService.courseIdsForClasses`; `POST /users` không có `class_ids` → `[]`). Link khoá sai (khoá không tồn tại / tắt ghi danh thủ công) → Moodle `400 INVALID_FIELD` (`field: "course_ids"`) → LMS `400`, **không tạo học sinh**; sửa Liên kết Moodle của lớp rồi tạo lại.
4. Tạo UNIOJ (cùng `external_id`). Lỗi ở đây → `400/503`, **tài khoản Moodle vừa tạo bị mồ côi**: LMS log `error` kèm mã hồ sơ + username để đối soát (tạo lại đúng username sẽ được Moodle upsert theo `external_id` chỉ khi mã hồ sơ trùng; hồ sơ mới sinh mã khác → Moodle báo `USERNAME_TAKEN`, phải ghép `moodle-link` sau).
5. Ghi tài khoản LMS + `moodle_username` (chữ thường) + `unioj_username`, ghi lệnh quyền cùng transaction.

Lỗi Moodle: `400` (username sai luật / đã có tài khoản Moodle), `503 { code: 'MOODLE_UNAVAILABLE' }`. Lỗi UNIOJ giữ như cũ (`503 UNIOJ_UNAVAILABLE`).

### 3.4 `POST /student/:id/moodle-link`

Body `{ username }`. Chạy được cả khi công tắc tắt (chỉ cần instance IT). Trả `{ studentId, moodleUsername, created, accessSyncQueued }`; `moodleUsername` là username Moodle báo về (Moodle lưu chữ thường), `accessSyncQueued = false` khi công tắc tắt (lệnh sẽ được backfill lúc bật). Lỗi: `400` (không có username / tài khoản giáo viên-admin), `409` (hồ sơ đã có Tài khoản Moodle / username đã gắn học sinh khác / mã hồ sơ đã gắn tài khoản khác), `503 MOODLE_UNAVAILABLE`.

### 3.5 `POST /student/:id/moodle-account` và `POST /student/:id/unioj-account`

Tạo tài khoản sau. Body `{ password }` (≥ 6 ký tự, không lưu trên LMS). Username = account handle LMS của học sinh. Moodle: lệnh tạo gửi kèm `course_ids` = Quyền Moodle hiện tại của hồ sơ (`courseIdsForStudent`). Trả `{ studentId, moodleUsername }` / `{ studentId, uniojUsername }`. Lỗi: `400` (hồ sơ chưa có tài khoản LMS, công tắc tắt, username trùng / sai luật), `409` (hồ sơ đã có tài khoản đó / đang có lệnh tạo khác cho cùng học sinh chưa xong), `503`.

### 3.6 Chi tiết học sinh (`GET /student/:id`)

Thêm:

```ts
moodleUsername: string | null;
moodleSync: {
  state: 'synced' | 'pending' | 'failed';
  /** `pending`: lệnh chờ quá 30 phút; `failed`: Moodle từ chối hẳn. */
  lastError: string | null;
  since: string; // ISO, thời điểm ghi lệnh mới nhất
} | null; // null = chưa có lệnh nào
```

Web hiện badge **Chưa đồng bộ Moodle** khi `pending`, **Lỗi đồng bộ Moodle** khi `failed`.

### 3.7 Liên kết Moodle của lớp (`PATCH /class/:id/moodle-link`)

Body `{ course_urls: string[] }` — danh sách đầy đủ (thay thế), `[]` = bỏ hết. Mỗi link `…/course/view.php?id=N`, `N ≥ 2`; API trim, bỏ dòng trống, gộp link trùng id (giữ link đầu); tối đa 20 khoá. Quyền: Admin, Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH. Response `{ id, moodleCourseUrls }`; chi tiết lớp (`GET /class/:id`) có `moodleCourseUrls: string[]`.

| Mã | Khi nào |
|---|---|
| `400` | Công tắc Moodle tắt; link sai dạng / `id ≤ 1`; quá 20 khoá |
| `403` | Role không được sửa lớp |
| `404` | Không có lớp |

Đổi giá trị → ghi lệnh quyền Moodle (chỉ Moodle, không UNIOJ) cho mọi học sinh từng có dòng `student_classes` của lớp + action history «Cập nhật liên kết Moodle của lớp». Không đổi → không ghi gì.

> **Bỏ (20/12/2026):** `PATCH /courses/:id` không còn nhận `moodle_course_urls` (web cũ còn gửi thì bị bỏ qua — ValidationPipe `whitelist`). Cột `courses.moodle_course_urls` deprecated, code không đọc/ghi.

## 4. Luồng gửi lệnh

> **`course_ids` trong lệnh tạo (20/12/2026).** Đội Moodle đề nghị (19/12) gửi luôn danh sách khoá trong `POST /partner-students/` — tài liệu Moodle 13/12 §4.3 ghi «chưa ghi danh khoá nào», cần đội Moodle cập nhật lại mục này. LMS gửi cả hai: `course_ids` lúc tạo (học sinh vào khoá ngay, không đợi cron) **và** lệnh `PUT access` cùng ảnh chụp sau khi lưu hồ sơ (nguồn chuẩn cho mọi thay đổi về sau, idempotent nên gửi lặp không sao).

Bảng `moodle_student_sync_events` (outbox), cron mỗi phút gửi 50 lệnh tới hạn, `PUT /partner-students/<id>/access/`. Lệnh mới thay lệnh pending cũ cùng học sinh. Retry `429`/`5xx`/timeout (gồm `503 BUSY`) với backoff 1, 2, 4… phút (trần 60), ưu tiên `Retry-After`. `401`/`403` (sai key) và `API_DISABLED`: lỗi cấu hình → hẹn lại (không `failed`) và dừng lượt, log `error`. `4xx` khác → `failed`, không retry.

Các điểm ghi lệnh đi qua `StudentAccessSyncService` (ghi cho UNIOJ và Moodle cùng transaction, mỗi đích tự kiểm tra công tắc): đổi trạng thái / giai đoạn học, xếp / bỏ lớp, chốt lớp học thử, lớp kết thúc, lớp đổi khoá, xoá hồ sơ, tạo / ghép tài khoản. Riêng đổi Liên kết OJ của lớp chỉ ghi UNIOJ, đổi Liên kết Moodle của lớp chỉ ghi Moodle.

## 5. Rollout

1. Deploy với công tắc tắt. Vận hành ghép 37 học sinh có tài khoản Moodle tạo tay (`moodle-link`).
2. Đội Moodle bật API, cấp key → đặt `MOODLE_API_KEY`, chạy kịch bản mục 9 của tài liệu Moodle trên một học sinh thử.
3. Bật `MOODLE_STUDENT_SYNC_ENABLED=true`, restart → LMS ghi lệnh cho học sinh đã ghép.
4. Dán Liên kết Moodle cho từng lớp THPTQG (card «Liên kết Moodle» trên trang lớp): mỗi lớp một khoá Moodle.
