# ADR: Hợp quyền role nhân sự + hai luật cứng chỉ Admin được miễn

> **Ghi chú đổi tên (#268):** role `assistant` (Trợ lí) nay là `sale_customer_care_head` — **Trưởng phòng Sale & CSKH**; `RegulationAudience.staff_assistant` → `staff_sale_customer_care_head`. Đổi tên tại chỗ bằng `ALTER TYPE … RENAME VALUE`, quyền không đổi. Nội dung bên dưới giữ nguyên tên cũ như bối cảnh lúc ra quyết định.

## Context

Biên bản họp 12/11/2026 (`docs/meetings/2026-11-12-bien-ban.md`) chốt mô hình role theo công ty: một người có thể kiêm nhiều role (vd Trưởng phòng Sale & CSKH kiêm gia sư). Trước ticket #265:

- Mỗi module tự viết `hasAnyRole` / `hasAnyStaffRole` riêng.
- Trưởng phòng Sale & CSKH (role `assistant`, vào được route admin nhờ `AllowAssistantOnAdminRoutes`) **giao được role Admin/trưởng** cho người khác và **tự thêm role cho chính mình** qua `POST/PATCH /staff`, `POST/PATCH /users`.
- Người có quyền ghi lương/thưởng/trợ cấp/trạng thái thanh toán (trưởng phòng, kế toán chi…) **tự sửa được khoản của chính mình**.

## Decision

Một module chung `apps/api/src/common/staff-role-policy.ts`:

- **Hợp quyền:** `hasAnyStaffRole(roles, allowed)` là predicate chung; người kiêm nhiều role được hợp quyền, mỗi việc áp quyền của role cao nhất liên quan.
- **Luật 1 — không tự sửa lương của mình** (`assertNotEditingOwnCompensation` / `assertActorNotEditingOwnCompensation`): áp ở service, không ở controller, để mọi đường gọi đều bị chặn. Phạm vi: thưởng, trợ cấp thêm (kể cả bulk trạng thái), payable lương cứng, mức đè lương cứng, pay-all / pay-selected / pay-deposit, % khấu trừ vận hành theo lớp, lương/% gia sư của lớp (`PATCH /class/:id/teachers` chỉ chặn khi dòng của chính mình đổi hoặc tự thêm mình; `teacher-compensation`, thêm gia sư), bulk trạng thái thanh toán buổi dạy / output giáo án / hoa hồng CSKH / hoa hồng trợ lí / Trưởng ban Đào tạo, % lợi nhuận CSKH.
- **Luật 2 — role trưởng/Admin chỉ Admin quản lý** (`assertStaffRoleChangeAllowed`, `assertUserRoleTypeChangeAllowed`): không tự thêm role cho mình (tự bỏ bớt role thường vẫn được); thêm **hoặc thu hồi** `PRIVILEGED_STAFF_ROLES` = Admin, Trưởng phòng Sale & CSKH, Trưởng ban Đào tạo, Trưởng ban Giáo án chỉ Admin làm; đổi loại tài khoản sang/khỏi `admin` chỉ Admin làm. Gắn hồ sơ nhân sự sang user khác tính như giao toàn bộ role của hồ sơ.
- **Admin** = `users.role_type = admin` hoặc staff mang role `admin`. Gọi nội bộ không có `userId` (job, script) không bị chặn.
- **Ngoại lệ có chủ đích:** luồng tự khai `/users/me/staff-bonuses` và `/users/me/staff-extra-allowances` (ép trạng thái chờ thanh toán, chỉ sửa khi chưa trả) truyền `allowSelf: true`. Cùng khuôn: **tự khai chi phí giáo án** — người nhận thanh toán output tự chọn bậc độ khó / level / hạng mục khi output chưa thanh toán (chốt trong buổi grill sau #279, thay cho chặn 403 của #279).

## Consequences

- Một nơi quyết định; thêm role trưởng mới chỉ sửa `PRIVILEGED_STAFF_ROLES`.
- Mỗi lệnh ghi lương thêm một truy vấn tra actor (`users` + `staff_info`) — rẻ, chấp nhận.
- Thứ tự ưu tiên access mode ở trang lớp (`resolveClassViewAccessMode`: admin → teacher → customer_care → training_manager) **chưa** là hợp quyền; để #275–#277 xử lý cùng logic sửa buổi.
  - **Cập nhật #275:** quyền thao tác trên lớp nay là hợp quyền. `resolveClassAccess` trả thêm cờ `isAdmin` / `isClassTeacher` / `isClassManager`, `resolveClassWorkAccess` dùng cho mọi đường ghi (buổi, lịch, buổi bù, khảo sát lớp). `mode` giữ thứ tự cũ nhưng chỉ chọn cách redact dữ liệu xem (người kiêm gia sư + Quản lý lớp thấy buổi của gia sư khác theo góc nhìn Quản lý lớp, buổi của mình đủ trường). Luật 1 vẫn áp: `lockedTeacherId` khoá dòng lương gia sư của chính Quản lý lớp, và `PUT /sessions/:id` gọi `assertActorNotEditingOwnCompensation` khi đổi trường lương.
  - **Cập nhật #276:** «lương của chính mình» với Quản lý lớp kiêm gia sư gồm cả mức mặc định của lớp mà dòng của mình đang kế thừa (trợ cấp / HS, scale) và trần trợ cấp — `assertTeacherPayUpdateExcludesOwnPay` chặn ở `PATCH /staff-ops/classes/:id/teacher-pay`. % trợ cấp quản lý lớp chỉ Admin (`class-manager-allowance-policy.ts`).
  - **Cập nhật 13/12/2026 — bỏ khoá #276/#277 ở `teacher-pay`:** Quản lý lớp / Trưởng ban Đào tạo sửa được dòng lương của chính mình và mức mặc định lớp mình đang kế thừa qua `PATCH /staff-ops/classes/:id/teacher-pay` (xoá `class-teacher-pay-policy.ts`). Lý do: Quản lý lớp kiêm gia sư phải nhờ Admin mỗi lần đổi mức lớp, vướng vận hành. Vẫn không tự thêm / cho nghỉ chính mình (`lockedTeacherId`); Luật 1 giữ nguyên ở các đường khác (thưởng, trợ cấp, buổi, `teacher-compensation`, …).
  - **Cập nhật #277:** thêm access mode `training_head` (cuối thứ tự, chỉ khi không khớp nhánh nào) để Trưởng ban Đào tạo **xem** mọi lớp — mode riêng thay vì dùng lại `training_manager` để chấm bài / in đề (chỉ nhận admin/teacher/training_manager) không tự mở. Cờ `isTrainingHead` hợp với `isClassManager` qua `seesClassAsTrainingManager` cho phần redact. Quyền ghi mở qua predicate: `canManageClassTeachersAndPay` (thêm Trưởng ban, vẫn `lockedTeacherId` = chính mình) và `canAssignClassManager` (Admin + Trưởng ban). `resolveClassWorkAccess` **không** đổi — Trưởng ban chỉ làm việc gia sư trên lớp mình quản lý.
  - **Cập nhật 19/12/2026 — ngoại lệ % Quản lý lớp mức lớp:** Trưởng ban Đào tạo và Trưởng phòng Sale & CSKH được gán chính mình làm Quản lý lớp và tự nhập % trợ cấp quản lý mức lớp (`POST /class`, `PATCH /class/:id/training-manager`). Lý do: trưởng tự tạo lớp mình quản lý nhưng phải nhờ Admin đặt %, vướng vận hành. `canAssignClassManager` thêm Trưởng phòng; Trưởng phòng được giao Quản lý lớp thì tự cấp role `training` (kể cả tự gán — chấp nhận lệch Luật 2 vì workspace Quản lý lớp đòi quyền Đào tạo). % **từng buổi** của chính mình vẫn bị chặn.
  - **Cập nhật 24/12/2026 — thưởng tự khai:** `PATCH`/`DELETE /users/me/staff-bonuses` chỉ áp cho khoản **Chờ thanh toán** của chính mình (`assertSelfServiceBonusMutable` trong `user-profile.controller.ts`); khoản đã thanh toán → `403`. Trước đó self-service sửa / xoá được cả khoản đã chi, trái Luật 1.
  - **Cập nhật 24/12/2026 — hợp quyền xem ≠ hợp quyền sửa:** role chỉ **xem** mọi học sinh (Kế toán thu) không được nâng phạm vi **sửa** của role khác người đó kiêm (CSKH chỉ sửa học sinh mình chăm sóc). Staff mang role `admin` là Admin đầy đủ ở các màn học sinh / CSKH / `/training/tutors` / trang trợ cấp `*-detail`.
  - **Cập nhật 24/12/2026 — buổi grill phân quyền (31 câu, glossary `CONTEXT.md`):**
    - **Hợp quyền theo chức năng, không theo trang.** Người kiêm nhiều role thấy trên **cùng một trang** mọi chức năng mà một trong các role cho phép. Không chọn «bản trang» theo role ưu tiên (`if (isAdmin || isAccountantExpense) return <Admin…/>`), không dùng bộ chọn một chế độ kiểu if/else (`resolveCalendarActor`) — các mẫu đó làm mất quyền của role còn lại. Lý do: mỗi trang chọn một role là cách rẻ nhất nhưng sinh lỗi «kiêm thêm role thì mất chức năng».
    - **Ngoài phạm vi xem = không tìm thấy (404); trong phạm vi xem mà thiếu quyền = thiếu quyền (403) kèm lý do.** Không lộ sự tồn tại của bản ghi ngoài phạm vi; người trong phạm vi biết vì sao bị chặn. Đánh đổi: debug khó hơn khi 404 che lỗi phân quyền — chấp nhận, vì lộ tồn tại (ID học sinh, lớp) tệ hơn.
    - **Quyền xem phải bao trùm quyền sửa**, và che dữ liệu xét **theo bộ trường** (một tổng có thể suy ra từng phần — che phần thì che cả tổng).
    - **Trang quản trị (`/admin`) chỉ dành cho Admin.** Mọi role khác dùng Trang nhân sự (`/staff`); mở `/admin/x` thì chuyển sang trang `/staff` tương ứng. Mỗi role một phiên bản mỗi trang. Lý do: hai shell cho cùng một việc làm quyền UI lệch nhau giữa hai nơi (allowlist route admin cho Trưởng phòng / kế toán / Trưởng ban Chuyên môn). Khó đảo ngược vì mọi link, sidebar và redirect đi theo quyết định này.
    - **Nhân sự ngừng hoạt động** mất mọi quyền theo role nhưng còn xem phần của riêng mình (thu nhập, khoản chưa nhận, lịch sử thanh toán); **Khoá tài khoản** mới là cắt đăng nhập.
- Service mới ghi lương phải gọi `assertActorNotEditingOwnCompensation`; review code cần kiểm tra.
