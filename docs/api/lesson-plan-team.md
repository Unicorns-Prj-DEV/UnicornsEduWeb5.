# Lesson plan team API (Trưởng ban Chuyên môn xem cấp dưới, bật/tắt role Ban Chuyên môn)

12/2026 (hàng đợi quản lý nhân sự, mục 26); bật/tắt role từ 25/12/2026. Module: `apps/api/src/lesson/lesson-plan-team.*`, policy `apps/api/src/staff/lesson-plan-head-role-policy.ts` (diff role dùng chung `apps/api/src/staff/managed-role-change.ts` với Trưởng ban Đào tạo / Trưởng phòng Sale & CSKH). Web: khối «Đội Ban Chuyên môn» ở `/staff/staffs` và card Sản phẩm ở `/staff/staffs/:id` (xem `docs/pages/staff.md`).

## Cấp dưới của Trưởng ban Chuyên môn

`isLessonPlanHeadSubordinate` / `buildLessonPlanHeadSubordinateWhere`:

- mang role `lesson_plan` (kể cả kiêm role khác, vd. `teacher`);
- **không** phải chính người xem;
- **không** phải tài khoản `role_type = admin`;
- **không** mang role đặc quyền (`admin`, `sale_customer_care_head`, `training_head`, `lesson_plan_head`).

Một Trưởng ban Chuyên môn khác, Trưởng ban Đào tạo hay Trưởng phòng Sale & CSKH dù kiêm `lesson_plan` vẫn **không** phải cấp dưới (cùng luật «không với tới người mang role trưởng» như Trưởng phòng / Trưởng ban Đào tạo).

## `GET /lesson-plan-team/members`

Danh sách cấp dưới, gồm cả người đã nghỉ (lọc bằng `status`).

| Query | Kiểu | Ghi chú |
| --- | --- | --- |
| `page` | số ≥ 1 | mặc định 1 |
| `limit` | số | mặc định 20, tối đa 100 |
| `search` | chuỗi ≤ 120 | tìm theo họ / tên |
| `status` | `active` \| `inactive` | bỏ trống = mọi trạng thái |

Response `{ data: { id, fullName, status, outputCount, hasOtherRoles }[], meta: { total, page, limit } }`, sắp theo trạng thái rồi tên. `outputCount` = số sản phẩm (`lesson_outputs`) người đó là người nhận thanh toán. `hasOtherRoles` (25/12/2026) = còn role khác ngoài `lesson_plan` — chỉ một bit, **không** nêu role gì (như `management.hasOtherRoles` của Trưởng ban Đào tạo); `false` → tắt role sẽ bỏ role cuối (`400`), web khoá công tắc. **Không** trả email, SĐT, CCCD, ngân hàng, lương, tổng chi phí giáo án.

| Người gọi | Kết quả |
| --- | --- |
| Admin (`role_type = admin` hoặc staff mang role `admin`) | `200` — cùng định nghĩa cấp dưới (loại hồ sơ nhân sự của chính mình nếu có) |
| Trưởng ban Chuyên môn đang hoạt động (kể cả kiêm Kế toán chi / role khác) | `200` — chỉ cấp dưới |
| Ban Chuyên môn thường, Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH, Kế toán chi, Trưởng ban Chuyên môn đã nghỉ, tài khoản không có hồ sơ nhân sự | `403` «Chỉ Trưởng ban Chuyên môn đang hoạt động (hoặc Admin) được xem đội Ban Chuyên môn.» |

## `GET /lesson-plan-team/role-candidates` (25/12/2026)

Ứng viên để bật role Ban Chuyên môn: nhân sự **đang hoạt động**, chưa có `lesson_plan`, không phải chính người gọi, không tài khoản `role_type = admin`, không mang role đặc quyền. Query `page` (mặc định 1), `limit` (mặc định 20, tối đa 100), `search` (≤ 120, họ / tên). Response `{ data: { id, fullName }[], meta: { total, page, limit } }`, sắp theo tên — **không** role khác, thông tin cá nhân hay tiền.

## `PATCH /lesson-plan-team/members/:staffId/roles` (25/12/2026)

Trưởng ban Chuyên môn bật/tắt role Ban Chuyên môn (`lesson_plan`) của nhân sự khác — cùng khuôn `PATCH /staff/:id/training-roles` (Trưởng ban Đào tạo) và `PATCH /sale-cs-team/members/:staffId/roles` (Trưởng phòng Sale & CSKH). `lesson_plan` không thuộc `PRIVILEGED_STAFF_ROLES` (Luật 2).

- `staffId` dạng `UNISTAFF-…` (sai định dạng → `400`).
- Body `{ "roles": ["lesson_plan"] }` = bật, `{ "roles": [] }` = tắt (trạng thái đích; role khác của nhân sự giữ nguyên). Phần tử không phải `StaffRole` → `400`.
- Response `{ id, roles }`, `roles` ⊆ `["lesson_plan"]` — không lộ role khác. Gửi trạng thái đang có → trả ngay, không ghi gì.
- **Tắt role:** cùng transaction ghi `staff_info.roles`, `action_history` («Trưởng ban Chuyên môn chỉnh role nhân sự», before/after `roles`) và xoá mức đè lương cứng / % vận hành riêng của role `lesson_plan` (`FixedSalarySettingsService.syncStaffRoleOverridesInTx`, có audit). Khoản đã chốt / đã trả giữ nguyên. **Không cascade:** công việc giáo án (`lesson_tasks`) và sản phẩm (`lesson_outputs`) của người đó giữ nguyên. Người bị tắt rời danh sách `members`.
- **Bật role:** ghi role + `action_history`, không chạm mức đè. Sau mọi lần đổi role, cache danh tính của target bị làm mới.
- Nhân sự **ngừng hoạt động** vẫn chỉnh được (như Trưởng ban Đào tạo); danh sách ứng viên chỉ gồm người đang hoạt động.

| Trường hợp | Kết quả |
| --- | --- |
| Người gọi không phải staff đang hoạt động mang `lesson_plan_head` (gồm Admin không có role này, Ban Chuyên môn thường, Trưởng ban Đào tạo, Trưởng phòng, Trưởng ban Chuyên môn đã nghỉ) | `403` «Chỉ Trưởng ban Chuyên môn đang hoạt động được bật/tắt role Ban Chuyên môn.» (Admin chỉnh role ở form nhân sự Admin; tài khoản Admin không hồ sơ nhân sự bị `RolesGuard` chặn) |
| Không có nhân sự với `staffId` | `404` «Không tìm thấy nhân sự.» |
| Target là chính mình | `403` «Không thể tự chỉnh role của chính mình.» |
| Target là Admin (role `admin` hoặc `role_type = admin`) hoặc mang role trưởng (`sale_customer_care_head`, `training_head`, `lesson_plan_head`) | `403` «Không được chỉnh role của Admin hoặc nhân sự mang role trưởng.» |
| Body có role khác `lesson_plan` | `403` «Trưởng ban Chuyên môn chỉ được bật/tắt role Ban Chuyên môn.» |
| Target chưa có `lesson_plan` mà body không bật | `403` «Nhân sự chưa thuộc Ban Chuyên môn — chỉ được bật role cho họ.» |
| Tắt `lesson_plan` khi đó là role duy nhất | `400` «Nhân sự phải còn ít nhất một role.» |

## `GET /lesson-output-stats/staff/:staffId` — phạm vi Trưởng ban Chuyên môn

Endpoint có sẵn (`LessonService.getOutputStatsByStaff`, xem `docs/pages/admin.md`). Từ 12/2026 `assertLessonPlanHeadStatsScope` thu hẹp với người xem **chỉ** có quyền quản lý giáo án qua Trưởng ban Chuyên môn:

| Người xem | Target | Kết quả |
| --- | --- | --- |
| Trưởng ban Chuyên môn | chính mình | `200` (có `unpaidCostTotal`) |
| Trưởng ban Chuyên môn | cấp dưới | `200`, `unpaidCostTotal: null` (không lộ thu nhập) |
| Trưởng ban Chuyên môn | người khác (không `lesson_plan`, Trưởng ban khác, Trưởng ban Đào tạo, Trưởng phòng, người mang `admin`, tài khoản Admin, id không tồn tại) | `404` «Staff not found» |
| Trưởng ban Chuyên môn kiêm Kế toán chi | bất kỳ | `200` (phạm vi Kế toán chi, có `unpaidCostTotal`) |
| Admin | bất kỳ | `200` |

Web không hiện tổng chưa thanh toán hay doanh thu cho Trưởng ban Chuyên môn (`LessonPlanHeadOutputsCard`).
