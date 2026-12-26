import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StaffRole, StaffStatus, UniojMentorLinkStatus } from 'generated/enums';
import { getUserFullNameFromParts } from 'src/common/user-name.util';
import { LmsProfileService } from 'src/lms-profile/lms-profile.service';
import {
  computeNextAttemptAt,
  generateUlid,
} from 'src/partner-sync/partner-sync.util';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  UniojMentorData,
  UniojStudentSyncClient,
  UniojStudentSyncError,
} from 'src/unioj-student-sync/unioj-student-sync.client';
import { uniojUnavailableException } from 'src/unioj-student-sync/unioj-student-sync.service';
import {
  isUniojMentorRoleWanted,
  isUniojMentorSyncSwitchOn,
  UNIOJ_MENTOR_EXTERNAL_ID_PATTERN,
  UNIOJ_MENTOR_USERNAME_PATTERN,
} from './unioj-mentor-sync.events';

/** Trạng thái liên kết mentor OJ của một nhân sự (response `GET` / `POST …/link`). */
export interface UniojMentorLinkView {
  /** false = instance không phải IT hoặc công tắc `UNIOJ_MENTOR_SYNC_ENABLED` tắt. */
  enabled: boolean;
  staffId: string;
  /** Đang hoạt động và có role Gia sư — mới được gửi liên kết. */
  eligible: boolean;
  link: {
    username: string;
    status: UniojMentorLinkStatus;
    roleActive: boolean | null;
    organizationIds: number[];
    requestedAt: string | null;
    decidedAt: string | null;
    checkedAt: string;
  } | null;
  /** true = không đọc được UNIOJ lần này, `link` là bản lưu lần trước. */
  stale: boolean;
  /**
   * Trang xác nhận trên OJ (`confirm_url` UNIOJ trả lần đọc này). null khi chưa gửi liên kết
   * hoặc không đọc được UNIOJ. Là trang của OJ — web mở nguyên, không ghép domain LMS.
   */
  confirmUrl: string | null;
}

const TICK_BATCH_SIZE = 50;

const LINK_STATUSES: ReadonlySet<string> = new Set(
  Object.values(UniojMentorLinkStatus),
);

const staffSelect = {
  id: true,
  status: true,
  roles: true,
  user: { select: { first_name: true, last_name: true, email: true } },
  uniojMentorLink: true,
} as const;

/**
 * Liên kết mentor LMS → UNIOJ (`/api/partner-mentors/`, chỉ instance IT).
 * - Liên kết: gọi đồng bộ, UNIOJ gửi thông báo cho chủ tài khoản OJ xác nhận.
 * - Trạng thái: UNIOJ không gọi ngược, LMS đọc `GET` khi mở trang.
 * - Gỡ/bật role: outbox `unioj_mentor_sync_events` + cron `syncTick`.
 */
@Injectable()
export class UniojMentorSyncService {
  private readonly logger = new Logger(UniojMentorSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: UniojStudentSyncClient,
    private readonly lmsProfile: LmsProfileService,
    private readonly config: ConfigService,
  ) {}

  get enabled(): boolean {
    return this.lmsProfile.isIt && isUniojMentorSyncSwitchOn(this.config);
  }

  async staffIdForUser(userId: string): Promise<string> {
    const staff = await this.prisma.staffInfo.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!staff) {
      throw new BadRequestException('Tài khoản chưa có hồ sơ nhân sự.');
    }
    return staff.id;
  }

  /** Trạng thái liên kết; công tắc bật và đã gửi liên kết thì đọc lại từ UNIOJ. */
  async getLink(staffId: string): Promise<UniojMentorLinkView> {
    const staff = await this.loadStaff(staffId);
    let link = staff.uniojMentorLink;
    let stale = false;
    let confirmUrl: string | null = null;
    if (this.enabled && link && this.client.isConfigured) {
      try {
        const remote = await this.client.getMentor(staffId);
        link = await this.saveRemote(staffId, link.username, remote);
        confirmUrl = parseConfirmUrl(remote.confirm_url);
        await this.ensureRoleRemovedIfUnwanted(staff, link);
      } catch (error) {
        // UNIOJ không còn yêu cầu nào cho mã này (vd dữ liệu staging bị dọn): bỏ bản lưu để
        // mentor gửi lại, thay vì báo «không đọc được OJ» mãi.
        if (
          error instanceof UniojStudentSyncError &&
          error.code === 'MENTOR_NOT_FOUND'
        ) {
          await this.prisma.uniojMentorLink.deleteMany({ where: { staffId } });
          return this.toView(staff, null, false, null);
        }
        stale = true;
        this.logger.warn(
          `UNIOJ GET mentor ${staffId}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    } else if (this.enabled && link) {
      stale = true;
    }
    return this.toView(staff, link, stale, confirmUrl);
  }

  /**
   * Gửi yêu cầu liên kết `staffId` với tài khoản OJ `rawUsername`. Chủ tài khoản phải bấm
   * Xác nhận trên OJ mới có hiệu lực (role mentor + tổ chức UniEdu).
   */
  async requestLink(
    staffId: string,
    rawUsername: string,
  ): Promise<UniojMentorLinkView> {
    if (!this.enabled) {
      throw new BadRequestException('Liên kết mentor OJ chưa được bật.');
    }
    const username = (rawUsername ?? '').trim();
    if (!UNIOJ_MENTOR_USERNAME_PATTERN.test(username)) {
      throw new BadRequestException(
        'Tên đăng nhập OJ không hợp lệ (1–150 ký tự, không có khoảng trắng).',
      );
    }
    if (!UNIOJ_MENTOR_EXTERNAL_ID_PATTERN.test(staffId)) {
      throw new BadRequestException('Mã nhân sự không hợp lệ.');
    }
    const staff = await this.loadStaff(staffId);
    if (!isUniojMentorRoleWanted(staff)) {
      throw new BadRequestException(
        'Chỉ nhân sự đang hoạt động và có role Gia sư mới liên kết được tài khoản mentor OJ.',
      );
    }
    if (!this.client.isConfigured) {
      this.logger.error('Chưa cấu hình UNIOJ_API_KEY trên instance IT.');
      throw uniojUnavailableException(
        'Hệ thống OJ đang lỗi (chưa cấu hình kết nối UNIOJ).',
      );
    }

    let remote: UniojMentorData;
    try {
      remote = await this.client.linkMentor(staffId, {
        username,
        full_name: getUserFullNameFromParts(staff.user) || staffId,
        email: staff.user?.email ?? null,
      });
    } catch (error) {
      throw this.toLinkHttpError(error, username);
    }
    const link = await this.saveRemote(staffId, username, remote, new Date());
    return this.toView(staff, link, false, parseConfirmUrl(remote.confirm_url));
  }

  /** Gửi các lệnh gỡ/bật role đang chờ trong outbox (cron mỗi phút). */
  async syncTick(now = new Date()): Promise<{ sent: number; failed: number }> {
    if (!this.enabled || !this.client.isConfigured) {
      return { sent: 0, failed: 0 };
    }
    const events = await this.prisma.uniojMentorSyncEvent.findMany({
      where: { status: 'pending', nextAttemptAt: { lte: now } },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      take: TICK_BATCH_SIZE,
    });
    let sent = 0;
    let failed = 0;
    for (const event of events) {
      const attempts = event.attempts + 1;
      try {
        // `ignored: true` (lệnh lặp / cũ hơn lệnh UNIOJ đã áp) vẫn là đã nhận.
        await this.client.setMentorRole(event.externalId, event.action, {
          reason: event.reason,
          event_id: event.id,
          occurred_at: event.occurredAt.toISOString(),
        });
        await this.prisma.uniojMentorSyncEvent.update({
          where: { id: event.id },
          data: { status: 'done', attempts, sentAt: now, lastError: null },
        });
        sent += 1;
      } catch (error) {
        const syncError =
          error instanceof UniojStudentSyncError
            ? error
            : new UniojStudentSyncError(String(error), null, null);
        // Không có gì để áp, không phải lỗi cần admin xử lý:
        // - `MENTOR_NOT_FOUND`: UNIOJ không có yêu cầu liên kết nào cho mã này;
        // - `activate` + `MENTOR_NOT_LINKED`: liên kết còn chờ / bị huỷ, mentor phải gửi lại.
        if (
          syncError.code === 'MENTOR_NOT_FOUND' ||
          (event.action === 'activate' &&
            syncError.code === 'MENTOR_NOT_LINKED')
        ) {
          await this.prisma.uniojMentorSyncEvent.update({
            where: { id: event.id },
            data: {
              status: 'done',
              attempts,
              sentAt: now,
              lastError: syncError.message.slice(0, 500),
            },
          });
          sent += 1;
          continue;
        }
        const permanent = !syncError.isTransient;
        await this.prisma.uniojMentorSyncEvent.update({
          where: { id: event.id },
          data: {
            attempts,
            lastError: syncError.message.slice(0, 500),
            ...(permanent
              ? { status: 'failed' }
              : {
                  nextAttemptAt: computeNextAttemptAt(
                    attempts,
                    now,
                    syncError.retryAfterSeconds,
                  ),
                }),
          },
        });
        if (permanent) {
          failed += 1;
          this.logger.error(
            `UNIOJ mentor ${event.action} ${event.externalId} (event ${event.id}) bị từ chối, cần admin xử lý: ${syncError.message}`,
          );
        }
        // 401/403: mọi lệnh sau cũng sẽ lỗi — dừng lượt này.
        if (syncError.httpStatus === 401 || syncError.httpStatus === 403) {
          break;
        }
      }
    }
    return { sent, failed };
  }

  /**
   * Lưới an toàn: `GET` thấy `linked` + role còn bật trong khi gia sư không còn cần role (nghỉ /
   * mất role Gia sư) — vd chủ tài khoản xác nhận muộn sau lệnh huỷ, hoặc đổi trạng thái lọt
   * outbox. Chưa có lệnh gỡ đang chờ thì ghi `deactivate` để cron gửi. `roleActive === false`
   * (UNIOJ đã gỡ) hoặc đã có lệnh chờ → không ghi, tránh lặp mỗi lần mở trang.
   */
  private async ensureRoleRemovedIfUnwanted(
    staff: { id: string; status: StaffStatus; roles: StaffRole[] },
    link: { status: UniojMentorLinkStatus; roleActive: boolean | null },
  ): Promise<void> {
    if (
      link.status !== UniojMentorLinkStatus.linked ||
      link.roleActive === false ||
      isUniojMentorRoleWanted(staff)
    ) {
      return;
    }
    const pending = await this.prisma.uniojMentorSyncEvent.findFirst({
      where: { externalId: staff.id, action: 'deactivate', status: 'pending' },
      select: { id: true },
    });
    if (pending) return;
    const occurredAt = new Date();
    await this.prisma.uniojMentorSyncEvent.create({
      data: {
        id: generateUlid(occurredAt.getTime()),
        externalId: staff.id,
        action: 'deactivate',
        reason: 'mentor_inactive',
        occurredAt,
      },
    });
    this.logger.warn(
      `UNIOJ mentor ${staff.id} đang linked + còn role nhưng nhân sự không còn là gia sư hoạt động — đã ghi lệnh gỡ role.`,
    );
  }

  private async loadStaff(staffId: string) {
    const staff = await this.prisma.staffInfo.findUnique({
      where: { id: staffId },
      select: staffSelect,
    });
    if (!staff) throw new NotFoundException('Staff not found');
    return staff;
  }

  /** Ghi bản sao trạng thái UNIOJ. `requestedAt` = lúc LMS gửi link khi UNIOJ không trả. */
  private saveRemote(
    staffId: string,
    fallbackUsername: string,
    remote: UniojMentorData,
    requestedAt?: Date,
  ) {
    const status = LINK_STATUSES.has(remote.status)
      ? (remote.status as UniojMentorLinkStatus)
      : UniojMentorLinkStatus.pending;
    const data = {
      username: remote.username || fallbackUsername,
      status,
      roleActive:
        typeof remote.role_active === 'boolean' ? remote.role_active : null,
      organizationIds: Array.isArray(remote.organization_ids)
        ? remote.organization_ids.filter((id) => Number.isSafeInteger(id))
        : [],
      decidedAt: parseDate(remote.decided_at),
      checkedAt: new Date(),
    };
    const remoteRequestedAt = parseDate(remote.requested_at);
    return this.prisma.uniojMentorLink.upsert({
      where: { staffId },
      create: {
        staffId,
        ...data,
        requestedAt: remoteRequestedAt ?? requestedAt ?? null,
      },
      update: {
        ...data,
        ...(remoteRequestedAt || requestedAt
          ? { requestedAt: remoteRequestedAt ?? requestedAt }
          : {}),
      },
    });
  }

  private toView(
    staff: { id: string; status: StaffStatus; roles: StaffRole[] },
    link: {
      username: string;
      status: UniojMentorLinkStatus;
      roleActive: boolean | null;
      organizationIds: number[];
      requestedAt: Date | null;
      decidedAt: Date | null;
      checkedAt: Date;
    } | null,
    stale: boolean,
    confirmUrl: string | null,
  ): UniojMentorLinkView {
    return {
      enabled: this.enabled,
      staffId: staff.id,
      eligible: isUniojMentorRoleWanted(staff),
      link: link
        ? {
            username: link.username,
            status: link.status,
            roleActive: link.roleActive,
            organizationIds: link.organizationIds,
            requestedAt: link.requestedAt?.toISOString() ?? null,
            decidedAt: link.decidedAt?.toISOString() ?? null,
            checkedAt: link.checkedAt.toISOString(),
          }
        : null,
      stale,
      confirmUrl: link ? confirmUrl : null,
    };
  }

  /** Lỗi UNIOJ khi `link` → lỗi HTTP cho người dùng. Lỗi hệ thống → 503 `UNIOJ_UNAVAILABLE`. */
  private toLinkHttpError(error: unknown, username: string): HttpException {
    if (!(error instanceof UniojStudentSyncError)) {
      this.logger.error('UNIOJ link mentor lỗi', error as Error);
      return uniojUnavailableException(
        'Hệ thống OJ đang lỗi, chưa gửi được yêu cầu liên kết.',
      );
    }
    this.logger.warn(`UNIOJ link mentor: ${error.message}`);
    switch (error.code) {
      case 'USER_NOT_FOUND':
        return new BadRequestException(
          `Không có tài khoản OJ «${username}». Kiểm tra lại tên đăng nhập; chưa có tài khoản thì đăng ký trên OJ trước.`,
        );
      case 'EXTERNAL_ID_LINKED':
        return new ConflictException(
          'Nhân sự này đã liên kết với một tài khoản OJ khác, không đổi được.',
        );
      case 'USERNAME_LINKED':
        return new ConflictException(
          `Tài khoản OJ «${username}» đã liên kết với một nhân sự khác.`,
        );
      case 'ACCOUNT_NOT_ALLOWED':
        return new ConflictException(
          `Tài khoản OJ «${username}» không liên kết được (tài khoản quản trị hoặc đang bị khoá).`,
        );
      case 'INVALID_FIELD':
        return new BadRequestException(
          `UNIOJ từ chối dữ liệu: ${error.message}`,
        );
      default:
        break;
    }
    if (error.httpStatus === 401 || error.httpStatus === 403) {
      this.logger.error(
        `UNIOJ từ chối key (HTTP ${error.httpStatus}) — kiểm tra UNIOJ_API_KEY / quyền Manage partner mentors.`,
      );
    } else {
      this.logger.error(`UNIOJ link mentor lỗi: ${error.message}`);
    }
    return uniojUnavailableException(
      'Hệ thống OJ đang lỗi, chưa gửi được yêu cầu liên kết.',
    );
  }
}

/** Chỉ nhận URL `https:` (link mở thẳng trong tab mới — chặn `javascript:` …). */
function parseConfirmUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
