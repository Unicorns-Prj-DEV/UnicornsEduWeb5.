import StaffDetailBackLink from "@/components/staff/detail/StaffDetailBackLink";

/**
 * Trạng thái «không được xem» của trang trợ cấp theo role khi URL có `staffId`
 * của nhân sự khác mà người xem không đủ quyền (xem `resolveStaffRoleDetailView`).
 * Thay cho việc âm thầm hiển thị trợ cấp của chính người xem.
 */
export default function StaffRoleDetailForbidden() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 bg-bg-primary p-4 pb-8 sm:p-6">
      <StaffDetailBackLink href="/staff/profile" label="Về hồ sơ của tôi" />
      <div
        className="rounded-lg border border-error/30 bg-error/10 px-4 py-6 text-error"
        role="alert"
      >
        <p>
          Bạn không có quyền xem trợ cấp của nhân sự này. Chỉ Admin và Kế toán
          chi được xem trợ cấp của nhân sự khác.
        </p>
      </div>
    </div>
  );
}
