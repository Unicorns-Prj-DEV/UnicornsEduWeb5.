# Self-service thưởng nhân sự (`/users/me/staff-bonuses`)

Module: `apps/api/src/user/user-profile.controller.ts` (gọi `BonusService` với `allowSelf: true`, bỏ qua Luật 1 `assertNotEditingOwnCompensation`). Web: `/staff/profile` → thẻ **Thưởng**.

| Method | Path | Ràng buộc |
|---|---|---|
| `GET` | `/users/me/staff-bonuses` | Chỉ khoản của staff gắn với user hiện tại. |
| `POST` | `/users/me/staff-bonuses` | Luôn tạo với `status = pending` (body không đặt được trạng thái). |
| `PATCH` | `/users/me/staff-bonuses` | Chỉ sửa `workType`, `month`, `amount`, `note`. Khoản không thuộc mình → `404`; khoản đã `paid` → `403` «Khoản thưởng đã thanh toán — chỉ Admin hoặc Kế toán chi được sửa / xoá.» |
| `DELETE` | `/users/me/staff-bonuses/:id` | Như `PATCH`: khác chủ → `404`, đã `paid` → `403`. |

Kiểm tra nằm ở `assertSelfServiceBonusMutable` (controller), dựa trên `BonusService.getBonusOwnershipById` (select `staffId`, `status`). Trước bản sửa 24/12/2026, self-service sửa/xoá được cả khoản đã thanh toán — trái ADR «chỉ sửa khi chưa trả» (cùng quy tắc với trợ cấp tự quản `getOwnUnpaidSelfManagedAllowance`).

Web (`/staff/profile`): dòng đã thanh toán không có nút xoá (`isRowDeletable`), bấm dòng đó hiện toast Sonner thay vì mở form sửa.

Sửa/xoá khoản đã thanh toán của nhân sự khác: route admin `/bonus` (`@AllowStaffRolesOnAdminRoutes(admin, accountant_expense)`), vẫn chịu Luật 1 — Kế toán chi không tự sửa khoản của chính mình.
