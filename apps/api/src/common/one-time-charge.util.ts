import { AttendanceStatus, Prisma } from '../../generated/client';

type AttendanceReader = Pick<Prisma.TransactionClient, 'attendance'>;

/**
 * Số tiền học phí đã thu của từng học sinh trên lớp `one_time`: tổng học phí
 * các dòng điểm danh có mặt/nghỉ phép (> 0đ) ở các buổi khác của lớp.
 *
 * Học sinh vắng mặt trong Map = chưa bị thu. Dùng số tiền (không chỉ cờ "đã thu")
 * để khi gói của học sinh tăng sau buổi thu (vd sửa gói 1.600.000đ → 1.999.000đ),
 * buổi có mặt/nghỉ phép kế tiếp thu nốt phần thiếu (15/12).
 *
 * Chỉ đếm dòng thực sự mang tiền và loại trừ buổi đang sửa, nên sửa lại chính
 * buổi đã thu không bị coi là "đã thu ở buổi khác" (tránh hoàn cả gói), và khi
 * buổi đã thu bị xoá/chuyển vắng thì buổi kế tiếp được thu lại.
 */
export async function findOneTimeChargedAmounts(
  db: AttendanceReader,
  params: {
    classId: string;
    studentIds?: string[];
    excludeSessionId?: string;
  },
): Promise<Map<string, number>> {
  if (params.studentIds && params.studentIds.length === 0) {
    return new Map();
  }

  const rows = await db.attendance.findMany({
    where: {
      ...(params.studentIds ? { studentId: { in: params.studentIds } } : {}),
      status: {
        in: [
          AttendanceStatus.present,
          AttendanceStatus.excused,
          AttendanceStatus.absent,
        ],
      },
      tuitionFee: { gt: 0 },
      session: {
        classId: params.classId,
        ...(params.excludeSessionId
          ? { id: { not: params.excludeSessionId } }
          : {}),
      },
    },
    select: { studentId: true, tuitionFee: true },
  });

  const chargedByStudentId = new Map<string, number>();
  for (const row of rows) {
    const fee = Number(row.tuitionFee ?? 0);
    if (!Number.isFinite(fee) || fee <= 0) {
      continue;
    }
    chargedByStudentId.set(
      row.studentId,
      (chargedByStudentId.get(row.studentId) ?? 0) + fee,
    );
  }
  return chargedByStudentId;
}

/**
 * Học phí còn phải thu trên lớp `one_time` khi học sinh **đã bị thu** ít nhất
 * một lần: phần gói còn thiếu (`gói − đã thu`), không âm. Thu thừa (gói bị
 * giảm sau buổi thu) không tự hoàn — xử lý bằng rút tiền thủ công.
 *
 * Gói không hợp lệ (trống/≤ 0) → 0đ, giữ hành vi cũ "đã thu thì các buổi sau 0đ".
 */
export function resolveOneTimeShortfall(
  packageTotal: number | null | undefined,
  chargedAmount: number,
): number {
  const total = Number(packageTotal ?? 0);
  if (!Number.isFinite(total) || total <= 0) {
    return 0;
  }
  return Math.max(0, Math.round(total - chargedAmount));
}

/**
 * Khoá theo lớp trong transaction, để hai lần tạo/sửa buổi đồng thời của cùng
 * lớp `one_time` không cùng thấy "chưa thu" rồi thu gói hai lần.
 */
export async function lockOneTimeClassCharges(
  tx: Pick<Prisma.TransactionClient, '$executeRaw'>,
  classId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`one_time_charge:${classId}`}))`;
}
