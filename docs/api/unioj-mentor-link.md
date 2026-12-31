# Liên kết nhân sự Gia sư ↔ tài khoản OJ mentor (UNIOJ partner-mentors)

- **Trạng thái:** đã implement phía LMS (17/12/2026), chỉ instance IT. Kiểm tra 18/12: API có trên staging `https://dev.uniedu.vn` **và đã có route trên production** `oj.uniedu.vn` (trả `403 FORBIDDEN` «This API key lacks the "Manage partner mentors" permission» với key hiện tại).
- **Tài liệu gốc phía UNIOJ:** `partner-mentors-design.md` (đội kỹ thuật UNIOJ gửi đội LMS).
- **Liên quan:** đồng bộ học sinh [`unioj-student-sync-request.md`](./unioj-student-sync-request.md) (dùng chung client, key, outbox pattern).

## 1. Mục tiêu

Gia sư (staff có role `teacher`) cần role **unimentor** trên OJ. Username OJ của mentor không theo quy luật nào nên LMS không tự đoán được: mentor (hoặc admin nhập hộ) gõ username OJ, LMS gửi yêu cầu liên kết, mentor xác nhận trên OJ (chuông thông báo). Từ đó LMS điều khiển role mentor theo trạng thái nhân sự.

| Khái niệm | Giá trị |
|---|---|
| Mentor | `staff_info` có role `teacher` |
| `external_id` gửi UNIOJ | `staff_info.id` (`UNISTAFF-` + 10 hex, khớp luật `[A-Za-z0-9._:-]{1,64}`) |
| Cần role mentor khi | `staff_info.status = active` **và** `roles` chứa `teacher` |

## 2. Cấu hình

- Công tắc đồng bộ: `LMS_PROFILE=it` **và** `UNIOJ_MENTOR_SYNC_ENABLED="true"` (mặc định `false`). Tắt → card ẩn, API link trả `400`, không ghi outbox, cron không gửi, **không áp trường bắt buộc** (mục 2a).
- Công tắc bắt buộc (26/12/2026): `UNIOJ_MENTOR_LINK_REQUIRED="true"` (mặc định `false`), **chỉ có tác dụng khi công tắc đồng bộ đang bật**. Đồng bộ bật + bắt buộc tắt → liên kết là tuỳ chọn (card ở `/staff/profile`, `/admin/staffs/[id]`), gate hồ sơ không xét. Tách ra để rollout theo bước (mục 7).

### 2a. Trường bắt buộc «Liên kết mentor OJ» (24/12/2026)

Bật **cả hai** công tắc `UNIOJ_MENTOR_SYNC_ENABLED` + `UNIOJ_MENTOR_LINK_REQUIRED` (instance IT) → gia sư (staff có role `teacher`) phải có liên kết **`linked`** thì hồ sơ mới đủ (`staffProfileComplete`). `pending` / `declined` / `cancelled` / chưa gửi đều tính là thiếu → gate chặn workspace staff và đẩy về `/user-profile?profile_required=1`.

- API: `hasRequiredUniojMentorLink(enabled, roles, status)` (`unioj-mentor-sync.events.ts`), gọi trong `AuthAccessService.resolveForIdentity` (đọc `unioj_mentor_links.status` từ DB, **không gọi UNIOJ** mỗi request). `enabled` = `AuthAccessService.uniojMentorLinkRequired` (IT + `isUniojMentorLinkRequiredSwitchOn`: đồng bộ **và** bắt buộc).
- `GET /users/me/full-profile` → `staffInfo.uniojMentorLinkRequired` (áp cho hồ sơ này) + `staffInfo.uniojMentorLinked` (bản lưu đang `linked`).
- Web: `lib/staff-unioj-mentor-requirement.ts` (`isMissingRequiredUniojMentorLink`), dùng ở `profile-form.ts` (khoá `uniojMentorLink`, DOM id `profile-staff-unioj-mentor`), `user-profile-completion.ts`, `staff-shell-access.ts` (fallback).
- JP / ENG, hoặc một trong hai công tắc tắt → không chặn.
- Mở khoá: bản lưu DB chỉ đổi sang `linked` khi LMS dò `GET` (mục 3). Card trên `/user-profile` dò khi mở trang; thấy `linked` → tải lại session + hồ sơ (gate mở ngay, không cần F5 lần nữa) + toast.
- `UNIOJ_API_KEY` phải có quyền **Manage partner mentors** trên UNIOJ (thiếu quyền → UNIOJ trả 401/403, LMS trả `503 UNIOJ_UNAVAILABLE` và log gợi ý kiểm tra quyền key).
- `UNIOJ_BASE_URL`: staging `https://dev.uniedu.vn` để thử; production chỉ đổi khi UNIOJ đã deploy API.

## 3. API phía LMS (`UniojMentorSyncController`, prefix `/unioj-mentor-sync`)

| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/unioj-mentor-sync/me` | staff, admin | Trạng thái liên kết của chính mình (đọc lại từ UNIOJ). |
| `POST` | `/unioj-mentor-sync/me/link` | staff, admin | Body `{ "username": "..." }` — gửi yêu cầu liên kết cho chính mình. |
| `GET` | `/unioj-mentor-sync/staff/:staffId` | admin | Như trên, cho nhân sự bất kỳ. |
| `POST` | `/unioj-mentor-sync/staff/:staffId/link` | admin | Admin nhập hộ username. |

Response (`UniojMentorLinkView`, cả GET lẫn POST):

```json
{
  "enabled": true,
  "staffId": "UNISTAFF-0123456789",
  "eligible": true,
  "link": {
    "username": "thay.nam",
    "status": "pending",
    "roleActive": null,
    "organizationIds": [],
    "requestedAt": "2026-12-17T03:00:00.000Z",
    "decidedAt": null,
    "checkedAt": "2026-12-17T03:00:00.000Z"
  },
  "stale": false,
  "confirmUrl": "https://oj.uniedu.vn/accounts/lms-mentor-link/"
}
```

- `eligible`: nhân sự đang hoạt động và có role Gia sư (chỉ khi đó mới được gửi liên kết).
- `link = null`: chưa gửi yêu cầu nào.
- `stale = true`: lần GET này không đọc được UNIOJ, `link` là bản lưu ở `checkedAt`.
- `confirmUrl`: `confirm_url` UNIOJ trả trong lần đọc này (trang xác nhận trên OJ, vd `https://oj.uniedu.vn/accounts/lms-mentor-link/`). Chỉ nhận `https:`; null khi chưa gửi liên kết hoặc không đọc được UNIOJ. Không lưu DB.
- **Làm mới trạng thái:** UNIOJ v1.7 không gửi webhook («Response là kết quả cuối»), chỉ kết quả xác nhận liên kết phải dò. Mỗi `GET` LMS gọi `GET /api/partner-mentors/<staffId>/` rồi lưu lại. Web dò khi tải / mở lại trang (mount, `staleTime: 0`), **không** dò khi quay lại tab (`refetchOnWindowFocus: false`), không cron polling; người dùng bấm **Làm mới** sau khi xác nhận trên OJ.
- **Lưới an toàn:** `GET` thấy `linked` + `role_active` khác `false` trong khi nhân sự không còn cần role (nghỉ / mất role `teacher`) và chưa có lệnh `deactivate` `pending` → ghi `deactivate` (`reason: mentor_inactive`) vào outbox + log warn. Gặp khi chủ tài khoản xác nhận muộn sau lệnh huỷ, hoặc đổi trạng thái lọt outbox. `role_active = false` / đã có lệnh chờ → không ghi (tránh lặp mỗi lần mở trang).
- UNIOJ trả `404 MENTOR_NOT_FOUND` (mã không có trong design doc, thấy khi test staging) → LMS xoá bản lưu `unioj_mentor_links`, trả `link = null` để mentor gửi lại.

Lỗi của `POST …/link`:

| Tình huống | HTTP LMS |
|---|---|
| Tích hợp tắt / nhân sự không phải Gia sư đang hoạt động / username sai dạng | `400` |
| UNIOJ `404 USER_NOT_FOUND` | `400` «Không có tài khoản OJ «x»…» |
| UNIOJ `409 EXTERNAL_ID_LINKED` (nhân sự đã nối tài khoản khác) | `409` |
| UNIOJ `409 USERNAME_LINKED` (tài khoản OJ đã nối nhân sự khác) | `409` |
| UNIOJ `409 ACCOUNT_NOT_ALLOWED` (tài khoản staff/admin OJ) | `409` |
| UNIOJ `400 INVALID_FIELD` | `400` |
| UNIOJ sập / timeout / 401 / 403 / chưa cấu hình key | `503 { code: "UNIOJ_UNAVAILABLE" }` |

Username: 1–150 ký tự, không khoảng trắng, `/`, `\`, `?`, `#` (trim trước khi gửi). LMS gửi kèm `full_name` (họ tên user, fallback mã nhân sự) và `email` (nếu có).

## 4. Đồng bộ role mentor (outbox `unioj_mentor_sync_events`)

Helper `enqueueUniojMentorAccessChange` (`src/unioj-mentor-sync/unioj-mentor-sync.events.ts`) chạy **trong cùng transaction** với thay đổi nhân sự. Chỉ ghi lệnh khi giá trị «cần role mentor» đổi **và** nhân sự đã có liên kết `pending`/`linked`.

| Thay đổi trên LMS | Chỗ gọi | Lệnh UNIOJ | `reason` |
|---|---|---|---|
| Nhân sự chuyển **Ngừng hoạt động** | `StaffService.updateStaffStatus`, `updateStaff` | `deactivate` | `mentor_inactive` |
| Gỡ role `teacher` | `StaffService.updateStaff`, gán role Ban Đào tạo, `UserService.updateUser` | `deactivate` | `mentor_inactive` |
| **Xoá** nhân sự | `StaffService.deleteStaff` (ghi trước khi xoá) | `deactivate` | `mentor_deleted` |
| Hoạt động lại / thêm lại role `teacher` | như trên | `activate` | `mentor_reactivated` |

- `deactivate` trên UNIOJ: gỡ role unimentor, rời mọi lớp, huỷ yêu cầu `pending`. LMS cũng đánh dấu liên kết `pending` thành `cancelled` ngay (nhân sự còn tồn tại).
- Xoá nhân sự: `unioj_mentor_links` xoá theo (FK cascade), lệnh `deactivate` vẫn nằm trong outbox và được gửi.
- Cron `UniojMentorSyncJob` mỗi phút gửi tối đa 50 lệnh `pending` (`POST /api/partner-mentors/<id>/<action>/` body `{reason, event_id (ULID), occurred_at}`), theo `occurred_at` tăng dần. UNIOJ bỏ qua lệnh cũ (`ignored: true`) → vẫn `done`.
- `404 MENTOR_NOT_FOUND` (UNIOJ không có yêu cầu nào cho mã) → `done` kèm `last_error`, mọi action.
- `activate` nhận `409 MENTOR_NOT_LINKED` (mentor chưa xác nhận) → `done` kèm `last_error` (không phải lỗi; khi mentor xác nhận, UNIOJ cấp role nếu đang hợp lệ).
- 429/5xx/timeout: backoff 1, 2, 4… phút (trần 60, tôn trọng `Retry-After`). 4xx khác → `failed`. 401/403 dừng lượt.

**Chưa bao phủ:** đổi `users.role_type` từ staff sang loại khác không đụng `staff_info.status/roles` nên không sinh lệnh.

## 5. Giao diện

`components/staff/UniojMentorLinkCard.tsx` (TanStack Query, toast Sonner), ẩn khi `enabled = false`:

- `/user-profile` (`UserProfileEditor`, mục nhân sự) — khi `staffInfo.uniojMentorLinkRequired` (`mode="self"`, `unlockWhenLinked` = chưa `linked` trong DB). Đây là trang gate đẩy gia sư thiếu liên kết về, nên gia sư tự mở khoá được ở đây.
- `/staff/profile` — chỉ hiện khi tài khoản có role `teacher` (`mode="self"`).
- `/admin/staffs/[id]` — chỉ Admin (`isAdmin`), nhân sự có role `teacher` (`mode="admin"`). Mirror `/staff/staffs/[id]` cho người không phải Admin không hiện.

Card hiện username + badge trạng thái (*Chờ xác nhận trên OJ / Đã liên kết / Bị từ chối / Đã huỷ*), thời điểm gửi/phản hồi, cảnh báo khi `stale`, hướng dẫn xác nhận qua chuông thông báo khi `pending` + nút **Mở trang xác nhận trên OJ** (`confirmUrl`, tab mới), ô nhập username + nút **Gửi yêu cầu liên kết** (ẩn khi đã `linked`; `pending` → **Gửi lại yêu cầu**), nút **Làm mới**. Chuyển sang `linked` trong phiên (hoặc mở trang khi DB còn chưa `linked`) → toast + (self) tải lại session/hồ sơ.

## 6. Trả lời câu hỏi của UNIOJ

1. `external_id` = mã nhân sự LMS `UNISTAFF-xxxxxxxxxx` (cố định, không đổi khi đổi tên/email).
2. LMS không dùng webhook (không cần URL nhận): kết quả lệnh lấy từ response; trạng thái xác nhận liên kết đọc qua `GET` khi người dùng mở trang.
3. LMS chỉ gửi `deactivate`/`activate` cho nhân sự đã có yêu cầu liên kết; nhân sự chưa từng gửi không sinh lệnh.

## 7. Ghi chú vận hành

- **Smoke test staging:** `apps/api/scripts/unioj-mentor-staging-smoke.ts` (gọi cứng `https://dev.uniedu.vn`, không đụng DB; key lấy từ `UNIOJ_STAGING_API_KEY` hoặc `~/.unioj-staging-key`). Phase `errors | request | status | roles | cancel`. Kết quả 18/12 phase `errors`: GET mã lạ → `404 MENTOR_NOT_FOUND`; link username lạ → `404 USER_NOT_FOUND`; `activate` mã lạ → `404 MENTOR_NOT_FOUND`; external_id có khoảng trắng → 404 route (LMS đã chặn trước bằng regex).
- Kết quả 18/12 với tài khoản có sẵn trên staging (mã thử `LMS-SMOKE-MENTOR-1`, `-1-B`, đã dọn về `cancelled`):
  - Tài khoản staff/admin OJ (chủ key, `admin`, `user1`) → `409 ACCOUNT_NOT_ALLOWED`, UNIOJ không lưu gì (GET sau đó `404 MENTOR_NOT_FOUND`).
  - Tài khoản thường (`demo`) → `pending`, `role_active: false`; gửi lại cùng username → vẫn `pending` (idempotent).
  - `activate` khi `pending` hoặc `cancelled` → `409 MENTOR_NOT_LINKED`.
  - Cùng một username có thể đang `pending` với **hai mã khác nhau** cùng lúc (`USERNAME_LINKED` chỉ chặn sau khi xác nhận).
  - `deactivate` khi `pending` → `cancelled`, có `decided_at`, `left_organization_ids: []`; gửi lặp → vẫn 2xx (`ignored: false`). `last_event_at` vẫn `null` khi liên kết chưa xác nhận.
  - Sau `cancelled`, `link` lại → `pending` mới (LMS cho gửi lại vì card chỉ khoá form khi `linked`).
- Kết quả 18/12 luồng đầy đủ với tài khoản thường `lms_smoke_mentor` (tạo riêng trên staging qua form đăng ký, kích hoạt bằng admin), mã `LMS-SMOKE-MENTOR-1`:
  - `link` → `pending`; trang `/accounts/lms-mentor-link/` hiển thị đúng `full_name`, chuông có thông báo (1).
  - Xác nhận → `linked`, `role_active: true`, `organization_ids: [5]` (UNIOJ tự xếp vào lớp 5 khi xác nhận).
  - Phase `roles` PASS: `deactivate` → `role_active: false`, `left_organization_ids: [5]`, trạng thái vẫn `linked`; `activate` với `occurred_at` cũ hơn `last_event_at` → 2xx `ignored: true` (LMS coi là xong); `activate` → `role_active: true`, **`organization_ids` được trả lại `[5]`**.
  - Khi đã `linked`: gửi lại cùng username → 200 không đổi; đổi sang username khác → `409 EXTERNAL_ID_LINKED`; mã khác xin cùng username → `409 USERNAME_LINKED`; `deactivate` lặp → 2xx, `left_organization_ids: []`.
  - Trạng thái cuối: `LMS-SMOKE-MENTOR-1` `linked` + `role_active: false`; `-1-B` `cancelled`. Tài khoản `lms_smoke_mentor` giữ lại cho lần smoke sau.
  - **Bug phía UNIOJ (cần báo đội UNIOJ):** bấm nút «Xác nhận»/«Từ chối» trên Chrome → `400`. JS của trang đặt `disabled` cho nút ngay trong sự kiện `submit`, nên trình duyệt bỏ field `action` của nút khỏi form data (body chỉ còn `request=<id>`). Gửi tay `action=confirm` thì chạy đúng (`?done=linked`). Trước khi bật production cần UNIOJ sửa, nếu không mentor không xác nhận được.
  - Ghi chú: user tạo trực tiếp trong Django admin (`/admin/auth/user/add/`) không có `Profile` → mọi trang OJ 500; tài khoản test phải tạo qua form đăng ký.

- Đã chốt (24/12/2026): UNIOJ gỡ role unimentor toàn bộ mentor hiện có, sau đó mentor tự liên kết trên LMS. LMS không gỡ hàng loạt; trường bắt buộc (mục 2a) buộc gia sư IT tự liên kết.
- **Quy trình bật production (chốt 26/12/2026, để LMS và OJ đồng bộ):**
  1. Deploy bản này với `UNIOJ_MENTOR_SYNC_ENABLED="false"`, `UNIOJ_MENTOR_LINK_REQUIRED="false"` (mặc định): chạy migration `20261226090000_unioj_mentor_link`, cấp quyền key «Manage partner mentors». Card ẩn, không ai liên kết được, không ghi outbox, không ai bị chặn — LMS chưa đụng gì tới OJ.
  2. UNIOJ gỡ role unimentor toàn bộ mentor hiện có (phía OJ). LMS không gỡ hàng loạt. Chờ UNIOJ sửa bug nút «Xác nhận» trên Chrome (ở trên).
  3. Đặt **cả hai** `UNIOJ_MENTOR_SYNC_ENABLED="true"` + `UNIOJ_MENTOR_LINK_REQUIRED="true"`, restart API (không cần deploy lại). Từ đây mọi gia sư IT chưa `linked` bị chặn ở `/user-profile` tới khi liên kết xong — báo trước cho gia sư.
  - Vì sao bước 1 để đồng bộ **tắt**: nếu bật sớm, gia sư nào tự liên kết trước khi UNIOJ gỡ role hàng loạt có thể bị gỡ luôn role vừa được trao, khiến LMS ghi `linked` mà OJ không còn role. Tắt hẳn tới bước 3 thì mọi liên kết đều sinh ra sau đợt gỡ.
  - Công tắc bắt buộc vẫn tách riêng để sau này có thể bật đồng bộ mà chưa bắt buộc (vd instance mới) hoặc tạm gỡ bắt buộc mà không ngắt đồng bộ.
