# Phạm vi xem / sửa học sinh và màn CSKH (24/12/2026)

Nguồn: `apps/api/src/common/student-account-scope.ts`, `StudentService.assertCanAccessStudentDetail` / `assertCanMutateStudentProfile`, `CustomerCareService.resolveAccessibleStaffId`. Web: `resolveStudentAdminCapabilities`, `canViewCustomerCareStudentData` trong `apps/web/lib/admin-shell-access.ts`.

"Staff-admin" là tài khoản `role_type=staff` có `StaffRole.admin`. Theo ADR staff-role-union, tài khoản này có quyền như Admin đầy đủ.

## Hồ sơ học sinh

Bốn helper dùng chung một lõi `assertStudentInStaffScope`. Thứ tự kiểm tra của lõi:

1. `role_type=admin`: cho qua.
2. Không phải staff hoặc chưa có `staff_info`: `403`.
3. Nhân sự **Ngừng hoạt động** (`staff_info.status = inactive`): `403` (mất mọi quyền theo role).
4. Staff có role trong danh sách "mọi học sinh" của helper: cho qua.
5. Staff `customer_care` phụ trách học sinh (`customer_care_service.staff_id` khớp): cho qua.
6. **Trong phạm vi xem nhưng thiếu quyền thao tác** (24/12/2026, chỉ helper có `viewOnlyDeniedMessages`): người gọi có role xem mọi học sinh (`accountant_income`) → học sinh tồn tại thì `403` kèm lý do, id không tồn tại vẫn `404`. Lý do: Kế toán thu thuần «Kế toán thu chỉ được xem hồ sơ học sinh, không được sửa.»; kiêm CSKH «Bạn chỉ xem được học sinh này; chỉ sửa được học sinh bạn đang chăm sóc.»; Bảng điểm có câu riêng.
7. Staff `customer_care` không phụ trách học sinh (và không có phạm vi xem rộng hơn): `404 Student not found` — **ngoài phạm vi xem**, không lộ việc học sinh có tồn tại.
8. Role khác: `403`.

| Helper | Được thao tác mọi học sinh | Dùng cho |
|---|---|---|
| `assertCanViewStudentDetail` | Admin, staff-admin, `sale_customer_care_head`, `accountant_income` | `GET /student/:id`, `/wallet-history`, `/exam-schedules` (GET), `GET /student/:id/achievements`, `GET /student/:id/gallery` |
| `assertCanMutateStudentProfileScope` | Admin, staff-admin, `sale_customer_care_head` | `PATCH /student/:id`, `/status`, `/email-verified`, `PUT /exam-schedules`, ghép / tạo / đổi tài khoản UNIOJ & Moodle, `POST/DELETE /student/:id/avatar` |
| `assertCanManageStudentAccount` | Admin, staff-admin, `sale_customer_care_head` | `/device/*`, `POST /auth/admin/students/:id/force-logout`, sửa thành tích / gallery |
| `assertCanViewStudentGradebook` | Admin, staff-admin, `sale_customer_care_head` | `GET /student/:id/gradebook` (Bảng điểm) |

Bảng trên chỉ là phạm vi học sinh. Mỗi route còn có rule riêng:

- Ở cả ba helper, `customer_care` chỉ được thao tác học sinh mình phụ trách.
- **Kế toán thu chỉ được xem.** Từ 24/12, người kiêm `customer_care` + `accountant_income` xem được mọi học sinh nhưng chỉ sửa được học sinh mình phụ trách. Trước đây quyền sửa ăn theo quyền xem, nên người này sửa được mọi học sinh. Sửa học sinh không chăm sóc → `403` kèm lý do (không còn `404`, vì người này xem được học sinh đó).
- **Avatar:** route avatar kiểm tra phạm vi trước khi đọc file hay storage. Response trả lại hồ sơ qua `getStudentById(id, access)`, cùng phạm vi với `GET /student/:id`.

## Bảng điểm học sinh (`GET /student/:id/gradebook`)

`StudentGradebookController` (`@Roles(admin)` + `@AllowStaffRolesOnAdminRoutes(sale_customer_care_head, customer_care, accountant_income)`, phạm vi học sinh qua `assertCanViewStudentGradebook`). Chỉ đọc, theo từng bài tập (tiết thực hành) của các lớp học sinh đang học + bài đã từng làm ở lớp đã rời:

- Điểm = lượt đã chấm xong **mới nhất theo thời điểm nộp** (`scoredAt`); lượt mới nhất còn câu tự luận chờ chấm → trạng thái «chờ chấm».
- Response `{ studentId, studentName, rows[] }`; mỗi dòng: `classId`, `className`, `assignmentId` (lần giao), `title`, `openAt`, `closeAt`, `inClass`, `scoring` (thang), `score`, `scoreMax`, `scoredAt`, `attemptCount` (số lượt đã nộp), `status` (`PracticeStatsStudentStatus`, có `pending_essay` = «chờ chấm», `in_progress`, `not_started`). Lớp đã rời chỉ hiện lần giao đã làm. Sắp xếp lớp đang học trước, rồi theo thứ tự tiết.
- Không trả link Bài làm; CSKH không mở được Bài làm.

| Người gọi | Kết quả |
|---|---|
| Admin, staff-admin, Trưởng phòng Sale & CSKH | Mọi học sinh |
| CSKH đang chăm sóc học sinh | Được xem (cả lịch sử trước khi nhận); CSKH cũ mất quyền ngay khi chuyển |
| Kế toán thu (kể cả kiêm CSKH, học sinh không chăm sóc) | `403` «Bảng điểm học sinh chỉ mở cho Admin, Trưởng phòng Sale & CSKH và CSKH đang chăm sóc học sinh này.» |
| CSKH thuần, học sinh không chăm sóc | `404` |

Web: `StudentGradebookCard` (card thu gọn «Bảng điểm» trên `/admin/students/:id` và `/staff/students/:id`), hiện khi `resolveStudentAdminCapabilities(...).canViewStudentGradebook` (Admin, Trưởng phòng, hoặc CSKH có `customerCareStaffId` của học sinh = staff id của mình).

## Màn CSKH (`/customer-care/staff/:staffId/...`)

| Endpoint | Người xem được mọi CSKH | CSKH | Kế toán chi | Kế toán thu |
|---|---|---|---|---|
| `students`, `summary`, `topup-history` | Admin, staff-admin, Trưởng phòng | Chỉ chính mình | `403` | `403` |
| `commissions`, `students/:studentId/session-commissions` | Như trên | Chỉ chính mình | Được xem | `403` |

Chốt 24/12/2026: **Kế toán thu không xem màn CSKH** (đối soát theo học sinh/ví) — `403` «Kế toán thu đối soát theo học sinh/ví, không xem màn CSKH của nhân sự.». Kế toán thu vẫn xem hồ sơ + lịch sử ví học sinh ở màn học sinh. Người kiêm Kế toán thu + CSKH vẫn xem màn CSKH của chính mình.

Số tiền hoa hồng (#270) chỉ trả cho Admin, Kế toán chi và chính CSKH đó. Người khác nhận `commission: null`. Từ 24/12 quy tắc này áp dụng cả khi gọi `session-commissions?month=YYYY-MM`; trước đây nhánh `month` trả số tiền thô. `tuitionFee` của từng buổi vẫn trả cho mọi người xem.

Web (`CustomerCareDetailPanels`) dùng `canViewCustomerCareStudentData(profile, staffId)`:

- Hàm trả `false` (Kế toán chi xem CSKH khác; từ 24/12 Kế toán thu không còn nằm trong nhóm xem mọi CSKH): ẩn tab Học sinh và Thanh toán, mở thẳng tab Hoa hồng, tắt query `students`, `summary`, `topup-history`.
- Trong lúc đang tải hồ sơ: panel coi như đang tải danh sách, không hiện trạng thái rỗng.

## Nút trên trang chi tiết học sinh (`/staff/students/:id`)

Theo `resolveStudentAdminCapabilities` với `routeBase="/staff"`, CSKH thấy thêm các nút sau. Backend chặn học sinh ngoài phạm vi bằng `404`.

- `canManageStudentDevices`: nút **Buộc đăng xuất** và **Quản trị thiết bị**.
- `canViewWalletHistory`: icon lịch sử ví.
- `canManagePartnerAccounts`: chip username UNIOJ và Moodle (instance IT).

Đặt mật khẩu và đổi tên đăng nhập vẫn chỉ dành cho `canManageStudent` (Admin, Trưởng phòng).

**Người kiêm CSKH + Kế toán thu (24/12/2026):** `resolveStudentAdminCapabilities(profile, routeBase, { customerCareStaffId })` chỉ bật nút sửa (hồ sơ, trạng thái, thiết bị, tài khoản đối tác, thành tích...) khi `customerCareStaffId` của học sinh là staff id của người xem; học sinh không chăm sóc chỉ xem. Danh sách `/staff/students` chưa có id CSKH trong DTO nên nút QR trên danh sách giữ nguyên.

`isCustomerCareReadOnlyView` là `false` khi người xem là Admin, kể cả staff-admin kiêm `customer_care`.
