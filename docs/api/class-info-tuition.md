# Lớp: Thông tin lớp / Học phí lớp (#272, #274)

Lớp chia thành hai phần sửa riêng:

- **Thông tin lớp**: tên, khoá, trạng thái, sĩ số tối đa, không điểm danh, hạn truy cập nội dung, lương gia sư mặc định của lớp.
**24/12/2026 — «Không cần điểm danh» + Cách thu học phí cho hai role trưởng:** dialog tạo lớp (`AddClassPopup`) và «Thông tin lớp» (`EditClassBasicInfoPopup`) hiện toggle **Không cần điểm danh** (component chung `ClassNoAttendanceField`) và **Chế độ tính tiền** (`ClassPricingModeField`) cho Admin, Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH (`ClassWriteAccess.canEditClassSetup`). Dialog tạo lớp cũng hiện mục **Lịch** cho hai role trưởng (block 30 phút cần lịch cố định để suy số block). Đổi cách thu khi lớp đã có buổi vẫn qua confirm như Admin. Trước đó hai mục này bị `canEditAdminOnlyFields` ẩn và backend trả `403` (báo lỗi từ instance Tin học).

- **Học phí lớp**: tổng gói (`tuition_package_total`), số buổi (`tuition_package_session`), học phí / buổi (`student_tuition_per_session`), học phí / 30 phút (`student_tuition_per_block`, lớp theo block).

Hai route API vẫn tách (quyền khác nhau), nhưng **web** (13/11) sửa cả hai trong **một dialog «Thông tin lớp»** (`EditClassBasicInfoPopup`): người được sửa Học phí lớp (Admin, Trưởng phòng Sale & CSKH) thấy thêm mục **Học phí lớp** cuối dialog; lưu gọi `PATCH /class/:id/basic-info` khi Thông tin lớp đổi rồi `PATCH /class/:id/tuition` khi học phí đổi. Trang chi tiết lớp **không còn** card Học phí lớp. Popup riêng `EditClassTuitionPopup` chỉ còn cho luồng bắt buộc điền trước học sinh đầu tiên (#273). Form học phí dùng chung `components/admin/class/ClassTuitionFields.tsx` (`useClassTuitionForm`).

**Trưởng ban Đào tạo sửa trợ cấp mặc định của lớp trong dialog «Thông tin lớp» (13/11):** dialog hiện thêm **Trợ cấp / HV / buổi**, **Trợ cấp tối đa / buổi**, **Scales**. `PATCH /class/:id/basic-info` vẫn chỉ nhận tên / khoá / sĩ số / không điểm danh với role trưởng, nên web gửi phần tiền sang `PATCH /staff-ops/classes/:id/teacher-pay` — **chỉ ô đã đổi** (vd `{ "allowance_per_session_per_student": 45000 }`), áp dụng cho buổi tạo sau. Không có thay đổi backend. (13/12/2026: bỏ khoá ô chạm lương của chính mình — xoá `lib/class-teacher-own-pay.ts`; Trưởng ban đang dạy lớp vẫn sửa được cả 3 ô.)

## Quyền theo route

| Route | Admin | Trưởng ban Đào tạo | Trưởng phòng Sale & CSKH | Kế toán thu | Kế toán chi |
|---|---|---|---|---|---|
| `GET /class`, `GET /class/:id`, `GET /class/:id/students`, `GET /class/:id/makeup-events` | đọc | đọc (#274) | đọc | đọc | đọc |
| `POST /class` (tạo lớp, #274) | mọi trường | theo phần (xem dưới) | theo phần (xem dưới) | 403 | 403 |
| `PATCH /class/:id/basic-info` (Thông tin lớp) | sửa | tên, khoá, sĩ số (#274), không điểm danh (24/12/2026), trạng thái để mở lại lớp | tên, khoá, sĩ số (#274), không điểm danh (24/12/2026), trạng thái để mở lại lớp | 403 | 403 |
| `PATCH /class` (cập nhật tổng quát) | sửa | 403 | 403 | 403 | 403 |
| `PATCH /class/:id/tuition` (Học phí lớp) | sửa | 403 | sửa | 403 | 403 |
| `PATCH /class/:id/student-tuition` (học phí riêng học sinh) | sửa | 403 | sửa | sửa | 403 |
| `PATCH /class/:id/students` (thêm/bớt học sinh, #273; 24/12/2026 response lọc theo người xem) | sửa | 403 | sửa | 403 | 403 |
| `PATCH /class/:id/pricing-mode` | sửa | sửa (24/12/2026) | sửa (24/12/2026) | 403 | 403 |
| `GET /class/missing-standard-blocks` | ✓ | 403 | 403 | 403 (24/12/2026; trước đó thừa hưởng allowlist Kế toán) | 403 (24/12/2026) |
| Lịch lớp: `PATCH /class/:id/schedule`, `POST /class/:id/schedule/google-calendar/resync`, `POST/PATCH/DELETE /class/:id/makeup-events…`, `POST /class/:id/makeup-events/:eventId/google-calendar/resync` | sửa | sửa (mọi lớp) | sửa (mọi lớp) | 403 | 403 |
| `PATCH /class/:id/teacher-compensation` (lương gia sư theo lớp, follow-up 13/11) | sửa | 403 ở route admin (dùng `PATCH /staff-ops/classes/:id/teacher-pay`) | 403 | 403 | 403 (chỉ xem; kiêm Trưởng ban Đào tạo / Quản lý lớp của lớp → sửa) |
| `POST /class/:id/end` (kết thúc lớp) | ✓ | ✓ (mọi lớp đang chạy) | ✓ (mọi lớp đang chạy) | 403 | 403 |
| `DELETE /class/:id` (xoá lớp), `POST /class/:id/teachers/:teacherId/stop-teaching` | ✓ | 403 | 403 | 403 | 403 |
| `GET /staff/options` (tìm gia sư khi tạo lớp) | ✓ | ✓ (#274) | 403 | 403 | ✓ |

## Tạo lớp và sửa Thông tin lớp theo role (#274)

Policy: `apps/api/src/class/class-write-field-policy.ts` (`assertCreateClassAllowed`, `assertUpdateClassBasicInfoAllowed`), gọi trong `ClassService.createClass` / `updateClassBasicInfo` — áp cả đường staff-ops `POST /staff-ops/classes`.

| Phần form | Trường | Admin | Trưởng ban Đào tạo | Trưởng phòng |
|---|---|---|---|---|
| Thông tin lớp | `name`, `course_id` (môn/loại lớp), `max_students` | ✓ | ✓ | ✓ |
| Gia sư + lương gia sư | `teacher_ids`, `teachers[]` (trợ cấp riêng, scale riêng, % vận hành), `allowance_per_session_per_student`, `max_allowance_per_session`, `scale_amount` | ✓ | ✓ | 403 |
| Quản lý lớp | `training_manager_staff_id`, `training_manager_rate_percent` | ✓ | ✓ | ✓ (19/12/2026) |
| Học phí + học sinh | `student_tuition_per_session`, `student_tuition_per_block`, `tuition_package_total`, `tuition_package_session`, `student_ids` | ✓ | 403 | ✓ |
| Thiết lập lớp (24/12/2026) | `schedule`, `pricing_mode`, `no_attendance` | ✓ | ✓ | ✓ |
| Chỉ Admin | `status` khác `running` | ✓ | 403 | 403 |

- Người mang cả hai role trưởng được **hợp** hai tập trường.
- **`PATCH /class/:id/schedule` — ai gắn gia sư vào khung giờ (25/12/2026):** Trưởng phòng Sale & CSKH (không kiêm Trưởng ban Đào tạo, không phải Quản lý lớp của lớp) sửa ngày giờ slot (giữ nguyên gia sư), thêm slot «Chưa có gia sư», xoá slot (`removedEntryIds`) được; **gắn / đổi / gỡ** gia sư của slot (kể cả slot mới có `teacherId`) → `403` «Bạn không có quyền gán gia sư cho khung giờ — để «Chưa có gia sư», Trưởng ban Đào tạo gắn sau.», xét trước kiểm `400` gia sư không thuộc lớp / đã nghỉ dạy. Admin, Trưởng ban Đào tạo, Quản lý lớp của lớp không bị chặn. Route `PATCH /staff-ops/classes/:id/schedule` giữ mô hình quyền riêng (gia sư chỉ slot của mình, Quản lý lớp mọi slot).
- **`schedule` khi tạo lớp (25/12/2026 — thay luật 24/12):** gắn gia sư vào khung giờ là việc của role có quyền gia sư (Admin, Trưởng ban Đào tạo). **Trưởng phòng Sale & CSKH** (không kiêm Trưởng ban) gửi slot có `teacherId` → `403` «Bạn không có quyền gán gia sư cho khung giờ — để «Chưa có gia sư», Trưởng ban Đào tạo gắn sau.» (thiếu quyền, xét trước dữ liệu). Admin / Trưởng ban gắn gia sư **không có** trong `teachers[]` / `teacher_ids` của cùng payload → `400` «Gia sư phụ trách khung giờ phải là gia sư của lớp trong cùng form tạo lớp — chọn gia sư đã thêm vào lớp hoặc «Chưa có gia sư».» như nhau (dữ liệu sai là `400` với mọi role; trước đây Trưởng ban nhận `403`). Slot `teacherId: null` / bỏ trống = **«Chưa có gia sư»**, hợp lệ với mọi role được gửi `schedule`. `effectiveFrom` (backdate) chỉ giữ cho Admin + Trưởng ban Đào tạo; Trưởng phòng gửi lên bị **bỏ qua** (slot tính từ hôm nay), không `403`. `schedule` của `POST /class` giờ validate theo `ScheduleSlotDto` (`dayOfWeek` 0–6, `from`/`to`, `teacherId` dạng `UNISTAFF-…`, `effectiveFrom` `YYYY-MM-DD`) — sai định dạng → `400`.
- **24/12/2026 — sửa lỗi:** `POST /class` trước đó **bỏ qua** `no_attendance` (lớp tạo ra luôn `noAttendance=false` kể cả Admin bật); nay ghi đúng giá trị gửi lên.
- Gửi trường ngoài quyền → `403` liệt kê tên tiếng Việt, vd «Bạn không có quyền tạo lớp với các trường: Học phí, Học sinh.». `undefined`, `null`, mảng rỗng và `no_attendance: false` coi như không gửi.
- Role khác (Đào tạo/Quản lý lớp, Kế toán, CSKH, gia sư) → `403` «Chỉ Admin, Trưởng ban Đào tạo hoặc Trưởng phòng Sale & CSKH được tạo lớp.».
- Luật #265: Trưởng ban không tự gán mình làm gia sư (`teacher_ids` / `teachers[].teacher_id`) → `403`. **19/12/2026 — ngoại lệ Quản lý lớp:** Trưởng ban Đào tạo và Trưởng phòng Sale & CSKH được gửi `training_manager_staff_id` = chính mình kèm `training_manager_rate_percent` tự nhập (trước đó `403`, phải nhờ Admin). `assertCreateClassAllowed` chỉ còn chặn tự gán làm gia sư.
- `training_manager_staff_id` (mới, chỉ `POST /class`): nhân sự Đào tạo/Trưởng ban/gia sư/**Trưởng phòng Sale & CSKH** (19/12/2026) đang hoạt động (`404` không tồn tại, `400` «Quản lý lớp phải là nhân sự Đào Tạo, gia sư hoặc Trưởng phòng Sale & CSKH đang hoạt động.»); người được gán chưa có quyền Đào tạo (gia sư, Trưởng phòng Sale & CSKH) thì tự cấp role `training` như `PATCH /training-manager/classes/:id` — cần để `isManagerOfClass` / workspace Quản lý lớp nhận họ. Gửi trường này: Admin, Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH (19/12/2026 thêm Trưởng phòng, `HEAD_CLASS_MANAGER_FIELDS` trong `class-write-field-policy.ts`).
- `training_manager_rate_percent` (05/12, chỉ `POST /class`; **09/12: Admin + Trưởng ban Đào tạo**, trước đó chỉ Admin — #276): % trợ cấp quản lý lớp 0–100, tối đa 2 chữ số thập phân, ghi thẳng `classes.training_manager_rate_percent`. **09/12: bắt buộc > 0 khi gửi `training_manager_staff_id`** — thiếu / `0` → `400` «Phải nhập % trợ cấp quản lý lớp (lớn hơn 0) khi giao Quản lý lớp.» (`assertTrainingManagerRateRequired`). Lý do: lớp có Quản lý lớp mà % trống thì mọi buổi tạo trong lúc đó có snapshot QLL rỗng, quản lý không nhận trợ cấp (VIP24 JP, BASIC 25 IT) và đặt % sau **không** tính lại buổi cũ. 19/12/2026: Trưởng phòng Sale & CSKH cũng gửi được (trước đó `403`). Web (`AddClassPopup`): section **Quản lý lớp** riêng (`ClassWriteAccess.canAssignClassManager` = Admin ∪ Trưởng ban ∪ Trưởng phòng), ô % chỉ khoá khi chưa chọn Quản lý lớp (bỏ khoá khi chọn chính mình), thiếu % → toast.
- `PATCH /class/:id/basic-info` cho role trưởng: chỉ `name`, `course_id`, `max_students`, `no_attendance` (24/12/2026), `status`; gửi trợ cấp/scale, `content_access_expires_at` → `403`. `status` dùng để **Mở lại lớp** (`ended → running`); `running → ended` qua route này vẫn `400` (phải dùng `POST /class/:id/end`). Mở lại không khôi phục roster/gia sư/lịch đã đóng. Cách thu học phí: `PATCH /class/:id/pricing-mode`, Admin + hai role trưởng (24/12/2026, `assertUpdateClassPricingModeAllowed`; response lọc theo người xem). Meet: chỉ Admin. Lịch lớp: route riêng, Admin + hai role trưởng.
- `POST /class/:id/end`, `PATCH /class/:id/schedule`, `PATCH /class/:id/pricing-mode`, `PATCH /class/:id/students` (24/12/2026 — trước đó trả nguyên snapshot, lộ trợ cấp riêng / % vận hành / % Quản lý lớp cho Trưởng phòng): response lọc học phí/lương gia sư/số dư ví theo người xem như các route đọc.
- Response tạo lớp / basic-info lọc theo người xem như các route đọc.
- Hạn chế: Trưởng ban Đào tạo không tạo được lớp thuộc khoá trọn gói (`one_time`) vì khoá đó bắt buộc học phí, mà học phí ngoài quyền.

`basic-info` bỏ qua các trường học phí; `tuition` bỏ qua mọi trường khác học phí (ValidationPipe `whitelist` + lọc ở service). Lịch sử thay đổi ghi riêng: `Cập nhật thông tin cơ bản lớp học` / `Cập nhật học phí lớp`.

**Lớp test đầu vào (24/12/2026, chỉ ENG):** `PATCH /class/:id/basic-info` nhận thêm `is_entrance_test: boolean` — chỉ Admin (role trưởng gửi → `403`, nhãn «Lớp test đầu vào»). Hồ sơ khác ENG gửi `true` → `400`; đã có lớp khác đánh dấu → `400` (tối đa một lớp mỗi instance). Response chi tiết lớp (admin + staff) trả `isEntranceTest`. Web: công tắc «Lớp test đầu vào» trong dialog «Thông tin lớp», chỉ hiện cho Admin trên ENG. Xem `docs/api/courses.md` mục Hồ sơ môn ENG.

## Lọc response (`resolveAdminClassFinanceView`)

Áp cho mọi route trên (cả response của route sửa):

| Người xem | Góc nhìn | Bị ẩn |
|---|---|---|
| Admin | `full` | — |
| Trưởng phòng Sale & CSKH | `income` | lương gia sư: `allowancePerSessionPerStudent`, `allowancePerBlockPerStudent`, `maxAllowancePerSession`, `maxAllowancePerBlock`, `scaleAmount`, `teachers[].customAllowance*`, `customScaleAmount`, `operatingDeductionRatePercent`, `taxRatePercent`. **Giữ** `trainingManagerRatePercent` (% trợ cấp quản lý mức lớp, 24/12/2026 — đọc phủ ghi: Trưởng phòng giao Quản lý lớp và nhập % mức lớp; `resolveAdminClassRedactionOptions` → `keepTrainingManagerRate`) |
| Kế toán thu | `income` | như dòng trên **và** `trainingManagerRatePercent` |
| Kế toán chi | `expense` | học phí lớp + học phí riêng học sinh |
| Trưởng phòng kiêm Kế toán chi | `full` | — (hợp quyền) |
| Trưởng ban Đào tạo (#274) | `expense` | học phí lớp + học phí riêng học sinh + số dư ví học sinh (follow-up 13/11 bỏ quyền xem ví #277) |
| Trưởng ban Đào tạo kiêm Trưởng phòng / Kế toán thu | `full` | — (hợp quyền) |

**Liên hệ / hồ sơ học sinh (quyết định 13/11).** Ngoài bảng trên, Trưởng ban Đào tạo thuần (không kiêm Admin / Trưởng phòng / Kế toán thu/chi — `canSeeClassStudentContactsOnAdminRoutes`) nhận `students[]` chỉ gồm `id`, `fullName`, `status`, `customerCareStaff`, `totalAttendedSession` (whitelist `redactClassStudentContacts`: không email, SĐT, phụ huynh, trường, tỉnh, năm sinh, giới tính, mục tiêu, nguồn khách, lý do nghỉ, `userId`). Áp `GET /class/:id` và response các route ghi `/class`; `GET /class/:id/students` thì `student` lồng chỉ còn `id`, `fullName`, `status`. Route staff-ops áp cùng whitelist cho Trưởng ban Đào tạo, Quản lý lớp, gia sư.

Route staff-ops (gia sư / quản lý lớp) vẫn dùng `resolveAccountantFinanceView`. Riêng `GET /staff-ops/classes/:id` (#276): **Quản lý lớp** của lớp — thuần hoặc kiêm gia sư lớp — không nhận học phí lớp (`studentTuitionPerSession`, `studentTuitionPerBlock`, `tuitionPackageTotal`, `tuitionPackageSession`, `sessionTuitionTotal`) và học phí riêng / số dư của học sinh (`redactClassForTrainingManagerView`). Gia sư thuần, CSKH, Admin, Kế toán giữ nguyên.

#277 — **Trưởng ban Đào tạo** xem **mọi lớp** qua staff-ops: `GET /staff-ops/classes` không lọc (`scope=managed` → lớp mình quản lý; 25/12/2026: luật này áp cho mọi ai giữ `training`/`training_head`, kể cả khi kiêm Kế toán thu/chi hoặc staff role `admin`; Admin `roleType=admin` bỏ qua `scope`), `GET /staff-ops/classes/:id` trả access mode `training_head` ở lớp không dạy / không quản lý (redact như Quản lý lớp: không học phí, không số dư; thấy lương mọi gia sư). `GET /staff-ops/classes/:id/sessions` ở mode này ẩn thêm trợ cấp quản lý lớp từng buổi (`trainingManagerAllowanceAmount`, `trainingManagerPaymentStatus`, `trainingManagerRatePercent`, `trainingManagerTaxDeductionRatePercent`). Kiêm gia sư lớp: buổi của gia sư khác hiện theo góc nhìn trên. Thao tác buổi / lịch / chấm bài vẫn qua `resolveClassWorkAccess` (chỉ lớp mình dạy / quản lý → ngoài ra `403`).

**Gia sư đã nghỉ dạy lớp — chỉ xem (24/12/2026, mục 15).** «Gia sư đang dạy» = row `class_teachers` có `status` null hoặc `active` (hằng `ACTIVE_CLASS_TEACHER_ASSIGNMENT` / helper `resolveClassTeacherStanding` trong `apps/api/src/class/standing-teacher-filter.ts`). Gia sư có row khác active (nghỉ dạy theo lớp, lớp đã kết thúc, staff bị ngừng) **hoặc** không còn row nhưng có buổi `teacherId` = mình trong lớp (bị gỡ bằng thay toàn bộ danh sách gia sư) là **gia sư đã nghỉ dạy**. `resolveClassAccess` trả mode `former_teacher` **sau** mọi mode khác (Admin, gia sư đang dạy, CSKH, Quản lý lớp / Ban Đào Tạo, Trưởng ban) — hợp quyền: kiêm role khác thì giữ quyền role đó. Chưa từng dạy → `404` như cũ.

| Route (staff-ops / nội dung lớp) | Gia sư đã nghỉ dạy (không kiêm role khác) |
|---|---|
| `GET /staff-ops/classes/:id` | ✓ chỉ xem: không học phí, không lương gia sư khác, `students: []`, cờ `viewerIsFormerTeacher: true` |
| `GET /staff-ops/classes/:id/sessions` | ✓ chỉ buổi `teacherId` = mình (lọc ở DB, `ordinal` vẫn tính trên toàn lớp), redact như gia sư |
| `GET /class/:id/cover` | ✓ |
| `GET /staff-ops/classes/:id/sessions/next-ordinal`, `…/surveys`, `…/survey-deadline-extensions*` (xem), `…/makeup-events`, `…/missed-teaching-alerts`, timeline staff | `403` |
| Mọi route ghi (`resolveClassWorkAccess` / `assertClassTeachingAccess`: tạo / sửa buổi, điểm danh, lịch, dạy bù, khảo sát, lưu video buổi) | `403` |
| Nội dung lớp xem / quản lý / chấm / in đề (`assertClassContentView` / `assertClassContentManage`) | `403` |

Thông báo `403` chung: «Bạn đã nghỉ dạy lớp này nên chỉ xem được thông tin lớp và các buổi mình đã dạy.» (`FormerClassTeacherForbiddenException`). `GET /class/:id/content/access` và video bảo vệ (`/protected-videos/status`, `/retry` với tiết lớp hoặc tiết khoá chỉ thấy qua lớp đã nghỉ dạy) cũng `403` cùng thông báo, không phải `404` (25/12/2026 — lớp vẫn trong phạm vi xem); FE ẩn tab nội dung nên không gọi. Admin / Quản lý lớp vẫn ghi được buổi / khảo sát **thay** gia sư đã nghỉ (kiểm row bất kỳ — `resolveStaffSessionTeacherId`, `assertTeacherAssignedToClass`). Dashboard gia sư (`GET /dashboard/staff`, `teacher.assignedClasses[]`) gắn `isFormerTeacher` cho lớp đang chạy mà mình đã nghỉ dạy, xếp sau lớp đang dạy và không tính vào `missingScheduleOrSurvey`.

**Tiền Quản lý lớp — ai thấy (25/12/2026):** % mức lớp (`trainingManagerRatePercent` trên lớp): Admin, Kế toán chi, Trưởng phòng Sale & CSKH (route admin, `keepTrainingManagerRate`), Trưởng ban Đào tạo, chính QLL; gia sư (kể cả lớp mình dạy, bỏ luật 08/12), CSKH, Kế toán thu bị bỏ (`redactClassTrainingManagerRate` / `redactClassListItemForCustomerCareView`). Tiền QLL **từng buổi** (`trainingManagerRatePercent`, `trainingManagerAllowanceAmount`, `trainingManagerPaymentStatus`, `trainingManagerTaxDeductionRatePercent` trên session): chỉ Admin, Kế toán chi, chính QLL của lớp — áp ở `GET /staff-ops/classes/:id/sessions` (mọi nhánh, kể cả buổi gia sư tự dạy), `GET /users/me/staff-sessions` (luôn bỏ), `GET /class/:id/timeline` staff (`null`). Helper: `redactSessionTrainingManagerAllowance`, `seesAllTrainingManagerAllowance` (`common/accountant-finance-redaction.util.ts`).

## % trợ cấp quản lý lớp và lương gia sư theo lớp (#276)

| Route | Admin | Quản lý lớp (lớp mình) | Trưởng ban Đào tạo | Trưởng phòng | Kế toán thu/chi |
|---|---|---|---|---|---|
| `PATCH /class/:id/training-manager` — đổi `%` | sửa | 403 | sửa (09/12); **19/12/2026** cả lớp mình là Quản lý lớp | sửa (19/12/2026), kể cả lớp mình | 403 |
| `PATCH /class/:id/training-manager` — giao / gỡ Quản lý lớp + % mức lớp | sửa | 403 | sửa, **mọi lớp** (#277), kể cả gán chính mình + tự nhập % (19/12/2026) | sửa, **mọi lớp**, người được giao là bất kỳ ai hợp lệ, kể cả chính mình (19/12/2026) | 403 |
| `PATCH /training-manager/staff/:staffId/sessions/:sessionId/rate` | sửa | 403 | **403 từ 24/12/2026** (09/12–24/12 từng được sửa) | 403 | 403 |
| `GET /training-manager/options` (danh sách chọn Quản lý lớp; 12/2026, mục 36) | ✓ | 403 | ✓ | ✓ | 403 |
| `PATCH /staff-ops/classes/:id/teacher-pay`, thêm / cho nghỉ gia sư | sửa | sửa, trừ phần của mình | sửa, **mọi lớp**, trừ phần của mình (#277) | 403 | 403 |

- Gửi lại `%` hiện tại (không đổi) không bị chặn — kiểm theo giá trị thật sự đổi.
- `GET /training-manager/options?search=&limit=` (12/2026, mục 36): danh sách nhân sự **đang hoạt động** gán được làm Quản lý lớp (Ban Đào Tạo `training` / `training_head` + Trưởng phòng Sale & CSKH), tìm theo họ/tên, `limit` mặc định 20, tối đa 50. Chỉ người được giao / gỡ Quản lý lớp gọi được (`canAssignClassManager` = Admin ∪ Trưởng ban Đào tạo ∪ Trưởng phòng Sale & CSKH); role khác (Ban Đào Tạo thường, gia sư, Kế toán, Trưởng ban Chuyên môn, Sale / CSKH…) → `403` «Chỉ Admin, Trưởng ban Đào tạo hoặc Trưởng phòng Sale & CSKH được xem danh sách chọn Quản lý lớp.». Response chỉ `{ id, fullName }[]` (trước 12/2026 còn trả `roles` / `status` và mọi staff gọi được).
- «Phần của mình» với Quản lý lớp kiêm gia sư đang dạy lớp: dòng `teachers[]` của mình; `allowance_per_session_per_student` khi không có trợ cấp riêng; `scale_amount` khi không có scale riêng; `max_allowance_per_session` luôn → `403`.
- #277: `canManageClassTeachersAndPay` (`staff-ops/staff-operations-access.service.ts`) = Admin ∪ Quản lý lớp của lớp ∪ Trưởng ban Đào tạo; `canAssignClassManager` (`training-manager/class-manager-allowance-policy.ts`) = Admin ∪ Trưởng ban Đào tạo ∪ Trưởng phòng Sale & CSKH (19/12/2026 thêm Trưởng phòng). **% mức lớp (19/12/2026):** `PATCH /class/:id/training-manager` chỉ còn `assertClassTrainingManagerUpdateAllowed(actor)` = `canAssignClassManager` — hai role trưởng được gán chính mình và tự đặt % mức lớp (ngoại lệ có chủ đích của Luật 1, theo yêu cầu vận hành: trưởng tự tạo lớp mà không sửa được % của mình). % **từng buổi** theo `canEditClassManagerAllowanceRate` = **chỉ Admin** (24/12/2026, thu lại quyền mở cho Trưởng ban Đào tạo ngày 09/12: % từng buổi là thu nhập cá nhân của Quản lý lớp, Trưởng ban không xem học phí cơ sở nên không sửa); non-Admin → `403` «Chỉ Admin được sửa % trợ cấp quản lý lớp trên từng buổi.». `GET /training-manager/options` trả thêm Trưởng phòng Sale & CSKH (`TRAINING_ACCESS_ROLES` ∪ `sale_customer_care_head`); `MANAGER_ELIGIBLE_EXTRA_ROLES` (`training-manager-assignment.ts`) = gia sư ∪ Trưởng phòng — người được giao chưa có quyền Đào tạo thì tự cấp role `training`. **Có Quản lý lớp thì % phải > 0** (`assertTrainingManagerRateRequired`, tính trên giá trị cuối sau khi áp body + giá trị hiện tại): giao quản lý với % trống/0, giao vào lớp đang % trống mà không gửi %, hay xoá % khi lớp còn quản lý → `400`. Gỡ quản lý (`null`) không cần %. Web: `ClassTrainingManagerAssignDialog` / `EditClassTeachersPopup` (variant `trainingHead`) bỏ khoá ô % khi chọn chính mình; Trưởng phòng Sale & CSKH có nút **Quản lý lớp** trên card Gia sư ở trang lớp admin-like (`canAssignManagerOnly`). Tự thêm mình làm gia sư / tự cho mình nghỉ / sửa lương của mình → `403`.
- Thông báo `403`: «Chỉ Admin, Trưởng ban Đào tạo hoặc Trưởng phòng Sale & CSKH được giao / gỡ Quản lý lớp.», «Chỉ Admin, Trưởng ban Đào tạo hoặc Quản lý lớp (Đào Tạo) mới được chỉnh gia sư và lương gia sư của lớp này.». (Thông báo «Không được tự chỉnh lương của chính mình: …» của `teacher-pay` đã bỏ từ 13/12/2026.)

## Thêm/bớt học sinh (#273)

Chỉ **Admin** và **Trưởng phòng Sale & CSKH** thêm hoặc bớt học sinh trong lớp (kể cả khi tạo lớp, #274). Quản lý lớp, Trưởng ban Đào tạo, Kế toán thu/chi, CSKH, gia sư: `403` (route admin đóng mặc định, không có route staff-ops nào ghi roster).

| Đường ghi roster | Admin | Trưởng phòng | Role khác |
|---|---|---|---|
| `PATCH /class/:id/students` | ✓ | ✓ | 403 |
| `PATCH /student/:id/classes` | ✓ | ✓ | 403 |
| `POST /class` (`student_ids`, tạo lớp) | ✓ | ✓ (#274) | 403 |
| `PATCH /class` (`student_ids`) | ✓ | 403 | 403 |
| `POST /users/student` (`class_ids`) | ✓ | ✓ | CSKH vào được route nhưng không được xếp lớp (403) |

Kết thúc lớp (`POST /class/:id/end`) và chuyển học sinh sang nghỉ là vòng đời, không phải thao tác roster, không đổi.

### Học phí lớp trước học sinh đầu tiên

Lớp **chưa có học sinh đang học** (`student_classes.status` = `active` hoặc `null`) nhận học sinh đầu tiên khi đã có **Học phí lớp** theo cách thu đang chọn; ngược lại `400`:

> Lớp chưa có học phí. Hãy điền Học phí lớp trước khi thêm học sinh đầu tiên.

(Thêm nhiều lớp cùng lúc qua `PATCH /student/:id/classes` / `POST /users/student`: `Lớp «A», «B» chưa có học phí. …`)

| Cách thu (`pricing_mode`) | Tính là đã có học phí |
|---|---|
| Theo buổi (`per_session`, mặc định) | `student_tuition_per_session` có số, hoặc gói suy ra được học phí / buổi (`tuition_package_total` + `tuition_package_session > 0`, hoặc gói `0đ`) |
| Theo gói buổi | như theo buổi (gói lớp là nguồn của học phí / buổi) |
| Theo 30 phút (`per_block`) | `student_tuition_per_block` có số, hoặc chuỗi theo buổi ở trên (charge fallback) |
| Trọn gói (`one_time`) | `tuition_package_total` có số |

- `0đ` = đã điền (lớp miễn phí); `null`/trống = chưa điền.
- Học phí riêng của học sinh (`custom_*`) **không** thay Học phí lớp — vẫn `400`.
- Lớp đã có học sinh đang học: không áp. Bớt học sinh: không áp.
- Kiểm ở service (`apps/api/src/common/class-first-student-tuition.ts`), áp cho `updateClassStudents`, `updateClass`, `createClass`, `StudentService.updateStudentClasses` (thêm mới + kích hoạt lại), `UserService.createStudentUser`. Với `POST /class` / `PATCH /class`, kiểm **sau** khi ghi dòng lớp trong cùng transaction nên học phí gửi cùng payload được tính.
- Web `/admin/classes/:id`: bấm **Chỉnh sửa** danh sách học sinh khi lớp trống chưa có học phí → toast + mở popup **Học phí lớp** (nút «Lưu và thêm học sinh», lưu khi chưa điền gì → toast lỗi); lưu xong mới mở popup thêm học sinh. Các màn khác (sửa lớp của học sinh, thêm lớp, tạo học sinh) hiện lỗi `400` qua toast Sonner.

## Follow-up grill 13/11 (Nhóm 1)

**Tổng gói lớp bán một lần.** `assertOneTimePackageTotal({ isOneTime, tuitionPackageTotal, hasActiveStudents })`:

| Tình huống | Gói trống | Gói `0đ` / âm | Gói > 0 |
|---|---|---|---|
| Tạo lớp (`POST /class`, `/staff-ops/classes`) không kèm học sinh | được | `400` | được |
| Sửa lớp / Học phí lớp / đổi khoá, lớp chưa có học sinh học | được | `400` | được |
| Sửa lớp / Học phí lớp / đổi khoá, lớp đang có học sinh học | `400` | `400` | được |
| Nhận học sinh đầu tiên (`class-first-student-tuition`) | `400` | `400` | được |
| Bật `is_one_time` cho khoá (`PATCH /courses/:id`) | lớp trống được; lớp có học sinh → `400` | `400` | được |

## Chốt gói lớp bán một lần (16/11)

Bất biến: ở lớp `one_time`, mọi học sinh đang học có `student_classes.custom_tuition_package_total` khác `null`. Gói lớp lúc học sinh vào lớp trở thành gói riêng; sửa **Học phí lớp** về sau (`PATCH /class/:id/tuition`, `PATCH /class/:id`) **không** đổi gói đã chốt — gói mới chỉ áp cho học sinh vào sau.

Helper `apps/api/src/common/one-time-package-lock.ts`:

- `resolveOneTimePackageLock` — đã có gói riêng (kể cả `0đ` miễn phí, hoặc nhập tay cùng request) → giữ; đã bị thu trên lớp → chốt **đúng tổng số đã thu** (tổng các dòng `attendance` present/excused/absent `tuition_fee > 0` của lớp — gói + phần thiếu thu sau, 15/12), số buổi theo gói lớp; chưa thu → gói lớp hiện tại (gói trống / ≤ 0 → bỏ qua). Ghi kèm `custom_student_tuition_per_session` suy ra bằng `resolveDerivedTuitionPerSession` (gói ÷ số buổi, làm tròn; gói `0đ` → `0`; số buổi trống/≤ 0 → `null`), như mọi đường ghi gói riêng khác.
- `lockOneTimeStudentPackages(tx, [{ classId, studentId }])` — chỉ chạm lớp `one_time`, học sinh đang học, gói riêng `null`. Gọi trong cùng transaction sau khi ghi roster ở: `createClass`, `updateClass` (sau khi ghi lớp → dùng gói mới), `updateClassStudents`, `updateClassStudentTuition` (xoá gói riêng → chốt lại theo gói lớp), `StudentService.updateStudentClasses` (thêm + vào lại), `UserService.createStudentUser`.
- `lockOneTimePackagesForActiveStudents(tx, classIds)` — khi khoá bật bán một lần (`docs/api/courses.md`).

Vào lại lớp: các đường vào lại reset `custom_*` về `null` rồi chốt lại → học sinh đã từng bị thu giữ đúng tổng số đã thu (và không bị thu thêm: `findOneTimeChargedAmounts` trả số đã thu, buổi sau thu `gói − đã thu` = 0đ); chưa thu → giá lớp lúc vào lại.

**Fix kèm:** `PATCH /class/:id` với `student_ids` trước đây reset học phí riêng của cả học sinh **đang học**; giờ chỉ học sinh vào lại (đang `inactive`) bị reset, giống `StudentService`.

Backfill: migration dữ liệu `20261116090000_lock_one_time_student_packages` (gói + số buổi) và `20261116100000_derive_one_time_locked_per_session` (suy ra học phí riêng / buổi cho hàng đã chốt còn thiếu) — xem `docs/Database Schema.md`.

**Lương gia sư theo lớp.** Mọi đường ghi định mức lương gia sư theo lớp (trợ cấp/HS, scale, % vận hành, trần, mức riêng gia sư) chỉ cho Admin, Trưởng ban Đào tạo, Quản lý lớp của lớp: `PATCH /class/:id/teacher-compensation` (`resolveClassTeacherManagerScope`), `PATCH /staff/:id/class-teachers/:classId/operating-deduction` (`assertCanSetClassTeacherPay`), `/staff-ops/classes/:id/teacher-pay`. Kế toán chi giữ trên allowlist route để người kiêm role vào được, nhưng thuần Kế toán chi → `403` «Chỉ Admin, Trưởng ban Đào tạo hoặc Quản lý lớp của lớp này mới được sửa lương gia sư theo lớp. Kế toán chi chỉ xem.». Không tự sửa lương của chính mình (`assertActorNotEditingOwnCompensation`) giữ nguyên ở `teacher-compensation` / `operating-deduction`; riêng `/staff-ops/classes/:id/teacher-pay` **không** chặn từ 13/12/2026 (Quản lý lớp / Trưởng ban sửa được dòng của mình).

**Số dư ví học sinh.** Trên route `/class`, `accountBalance` của học sinh (cấp dòng và `student.accountBalance`) chỉ trả cho Admin, Trưởng phòng Sale & CSKH, Kế toán thu, Kế toán chi (hợp quyền). Trưởng ban Đào tạo / Ban Đào tạo không nhận — áp `GET /class/:id`, `GET /class/:id/students` và response của các route ghi lớp. Route staff-ops giữ luật cũ (teacher / training_manager / training_head bỏ ví).

**Giải trình vắng (staff-ops).** Tạo/sửa giải trình dùng `resolveClassWorkAccess` như xếp lịch bù; Quản lý lớp và Admin giải trình cho mọi gia sư của lớp, gia sư chỉ cho buổi của mình; còn lại `403`.

**Giải trình vắng (route admin, 24/12/2026).** `POST /sessions/class/:classId/missed-teaching-explanations`, `PATCH /sessions/missed-teaching-explanations/:id`: `@Roles(admin)` + `@AllowStaffRolesOnAdminRoutes(training_head, sale_customer_care_head)` — Admin (`role_type` hoặc staff role `admin`), Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH; mọi staff khác (gia sư, Ban Đào tạo, Kế toán, CSKH, Sale) và học sinh → `403`. Trước đó hai route không có `@Roles` nên mọi user đăng nhập (kể cả học sinh) gọi được. Web: card «Cảnh báo vắng» ở trang lớp admin luôn gọi route này; danh sách cảnh báo lấy từ `/sessions/...` cho Admin/Kế toán chi, từ staff-ops cho Trưởng ban Đào tạo, ẩn với role khác.
