import { AttendanceStatus } from '../../generated/enums';

/**
 * Trạng thái điểm danh bị trừ học phí và tính vào sĩ số trợ cấp gia sư,
 * doanh thu, hoa hồng. Từ 26/12: Học, Phép và Vắng đều tính tiền như nhau;
 * chỉ `trial` (Học thử) miễn phí.
 *
 * Raw SQL dùng literal tương ứng `IN ('present', 'excused', 'absent')`.
 */
export const CHARGEABLE_ATTENDANCE_STATUSES: AttendanceStatus[] = [
  AttendanceStatus.present,
  AttendanceStatus.excused,
  AttendanceStatus.absent,
];

export function isChargeableAttendanceStatus(
  status: AttendanceStatus | null | undefined,
): boolean {
  return status != null && CHARGEABLE_ATTENDANCE_STATUSES.includes(status);
}
