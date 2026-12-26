import type { Prisma } from 'generated/client';
import { StaffRole, StaffStatus, UniojMentorLinkStatus } from 'generated/enums';
import { generateUlid } from 'src/partner-sync/partner-sync.util';

/**
 * Công tắc liên kết mentor UNIOJ: chỉ bật khi `UNIOJ_MENTOR_SYNC_ENABLED=true`
 * (UNIOJ mới có `/api/partner-mentors/` trên staging, chưa lên production — 13/12/2026).
 */
export function isUniojMentorSyncSwitchOn(config: {
  get(key: string): string | undefined;
}): boolean {
  return (
    (config.get('UNIOJ_MENTOR_SYNC_ENABLED') ?? '').trim().toLowerCase() ===
    'true'
  );
}

/**
 * Công tắc thứ hai, tách khỏi đồng bộ: `UNIOJ_MENTOR_LINK_REQUIRED=true` mới biến liên kết
 * thành trường bắt buộc của gia sư (mục 2a doc luồng). Chỉ có tác dụng khi đồng bộ đang bật.
 * Tách ra để rollout theo bước: bật đồng bộ (tuỳ chọn) → UNIOJ gỡ role unimentor cũ →
 * bật bắt buộc — đổi env + restart, không cần deploy lại.
 */
export function isUniojMentorLinkRequiredSwitchOn(config: {
  get(key: string): string | undefined;
}): boolean {
  return (
    isUniojMentorSyncSwitchOn(config) &&
    (config.get('UNIOJ_MENTOR_LINK_REQUIRED') ?? '').trim().toLowerCase() ===
      'true'
  );
}

/**
 * Username mentor trên OJ không theo quy luật (tài khoản cũ tự đăng ký), nên LMS chỉ chặn
 * rỗng / khoảng trắng / ký tự phá path; UNIOJ trả `USER_NOT_FOUND` nếu không có.
 */
export const UNIOJ_MENTOR_USERNAME_PATTERN = /^[^\s/\\?#]{1,150}$/;

/** `external_id` bên UNIOJ: 1–64 ký tự chữ, số, `. _ : -` (mã `UNISTAFF-…` thoả). */
export const UNIOJ_MENTOR_EXTERNAL_ID_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/;

export type UniojMentorRoleReason =
  | 'mentor_inactive'
  | 'mentor_deleted'
  | 'mentor_reactivated';

export interface UniojMentorStaffState {
  status: StaffStatus;
  roles: readonly StaffRole[];
}

/** Nhân sự LMS nên có role mentor trên OJ: đang hoạt động và có role Gia sư (`teacher`). */
export function isUniojMentorRoleWanted(
  staff: UniojMentorStaffState | null,
): boolean {
  return (
    staff !== null &&
    staff.status === StaffStatus.active &&
    staff.roles.includes(StaffRole.teacher)
  );
}

/**
 * Trường bắt buộc «Liên kết mentor OJ» (CONTEXT.md § Liên kết mentor UNIOJ): khi bật đồng bộ
 * mentor (`enabled` = instance IT + công tắc), nhân sự có role Gia sư phải có liên kết `linked`.
 * Chờ / từ chối / huỷ / chưa gửi đều tính là thiếu. Chỉ đọc DB — gate không gọi UNIOJ.
 */
export function hasRequiredUniojMentorLink(
  enabled: boolean,
  roles: readonly StaffRole[],
  linkStatus: UniojMentorLinkStatus | null | undefined,
): boolean {
  if (!enabled || !roles.includes(StaffRole.teacher)) return true;
  return linkStatus === UniojMentorLinkStatus.linked;
}

/**
 * Liên kết còn hiệu lực bên OJ để gửi lệnh: `linked`, hoặc `pending` (gỡ role khi còn chờ thì
 * UNIOJ huỷ yêu cầu — chặn việc xác nhận muộn trao role cho người đã nghỉ). `declined` /
 * `cancelled` không còn gì bên OJ để gỡ hay bật.
 */
export function isUniojMentorLinkSyncable(
  status: UniojMentorLinkStatus | null | undefined,
): boolean {
  return (
    status === UniojMentorLinkStatus.linked ||
    status === UniojMentorLinkStatus.pending
  );
}

type MentorSyncTx = Pick<
  Prisma.TransactionClient,
  'uniojMentorLink' | 'uniojMentorSyncEvent'
>;

/**
 * Ghi lệnh gỡ/bật role mentor UNIOJ vào outbox khi quyền mentor mong muốn đổi, trong
 * transaction của caller. Gọi ở mọi chỗ đổi `staff_info.status` / `roles` hoặc xoá nhân sự
 * (`next = null`, gọi **trước** khi xoá vì liên kết bị xoá cascade).
 * Nhân sự chưa từng gửi liên kết → không có gì để gửi (mentor OJ cũ chưa liên kết thì UNIOJ
 * không biết `external_id`).
 */
export async function enqueueUniojMentorAccessChange(
  tx: MentorSyncTx,
  input: {
    staffId: string;
    previous: UniojMentorStaffState;
    next: UniojMentorStaffState | null;
  },
  occurredAt: Date = new Date(),
): Promise<void> {
  const before = isUniojMentorRoleWanted(input.previous);
  const after = isUniojMentorRoleWanted(input.next);
  if (before === after) return;

  const link = await tx.uniojMentorLink.findUnique({
    where: { staffId: input.staffId },
    select: { status: true },
  });
  if (!link || !isUniojMentorLinkSyncable(link.status)) return;

  const reason: UniojMentorRoleReason = after
    ? 'mentor_reactivated'
    : input.next === null
      ? 'mentor_deleted'
      : 'mentor_inactive';

  await tx.uniojMentorSyncEvent.create({
    data: {
      id: generateUlid(occurredAt.getTime()),
      externalId: input.staffId,
      action: after ? 'activate' : 'deactivate',
      reason,
      occurredAt,
    },
  });

  // UNIOJ huỷ yêu cầu đang chờ khi nhận deactivate — phản ánh ngay để UI không báo «chờ xác nhận».
  if (!after && input.next !== null && link.status === 'pending') {
    await tx.uniojMentorLink.update({
      where: { staffId: input.staffId },
      data: { status: UniojMentorLinkStatus.cancelled },
    });
  }
}
