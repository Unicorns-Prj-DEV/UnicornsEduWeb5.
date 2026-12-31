jest.mock('src/prisma/prisma.service', () => ({
  PrismaService: class PrismaServiceMock {},
}));

import {
  BadRequestException,
  ConflictException,
  HttpException,
} from '@nestjs/common';
import { StaffRole, StaffStatus } from 'generated/enums';
import { UniojStudentSyncError } from 'src/unioj-student-sync/unioj-student-sync.client';
import {
  enqueueUniojMentorAccessChange,
  hasRequiredUniojMentorLink,
  isUniojMentorLinkRequiredSwitchOn,
  isUniojMentorRoleWanted,
  UNIOJ_MENTOR_EXTERNAL_ID_PATTERN,
} from './unioj-mentor-sync.events';
import { UniojMentorSyncService } from './unioj-mentor-sync.service';

const STAFF_ID = 'UNISTAFF-0123456789';
const activeTeacher = {
  status: StaffStatus.active,
  roles: [StaffRole.teacher],
};

describe('unioj-mentor-sync events', () => {
  const tx = {
    uniojMentorLink: { findUnique: jest.fn(), update: jest.fn() },
    uniojMentorSyncEvent: { create: jest.fn() },
  };
  const createdEvents = () =>
    tx.uniojMentorSyncEvent.create.mock.calls.map(
      ([arg]: [{ data: { action: string; reason: string } }]) => arg.data,
    );
  beforeEach(() => jest.clearAllMocks());

  it('mã UNISTAFF thoả luật external_id của UNIOJ', () => {
    expect(UNIOJ_MENTOR_EXTERNAL_ID_PATTERN.test(STAFF_ID)).toBe(true);
  });

  it('chỉ gia sư đang hoạt động mới cần role mentor', () => {
    expect(isUniojMentorRoleWanted(activeTeacher)).toBe(true);
    expect(
      isUniojMentorRoleWanted({
        ...activeTeacher,
        status: StaffStatus.inactive,
      }),
    ).toBe(false);
    expect(
      isUniojMentorRoleWanted({ ...activeTeacher, roles: [StaffRole.sale] }),
    ).toBe(false);
    expect(isUniojMentorRoleWanted(null)).toBe(false);
  });

  it('trường bắt buộc: gia sư cần linked khi bật; tắt / không phải gia sư → đủ', () => {
    const teacher = [StaffRole.teacher];
    expect(hasRequiredUniojMentorLink(true, teacher, 'linked')).toBe(true);
    for (const status of ['pending', 'declined', 'cancelled', null] as const) {
      expect(hasRequiredUniojMentorLink(true, teacher, status)).toBe(false);
    }
    expect(hasRequiredUniojMentorLink(false, teacher, null)).toBe(true);
    expect(hasRequiredUniojMentorLink(true, [StaffRole.sale], null)).toBe(true);
  });

  it('công tắc bắt buộc tách khỏi đồng bộ: cần cả hai bật', () => {
    const cfg = (env: Record<string, string>) => ({
      get: (key: string) => env[key],
    });
    expect(isUniojMentorLinkRequiredSwitchOn(cfg({}))).toBe(false);
    expect(
      isUniojMentorLinkRequiredSwitchOn(
        cfg({ UNIOJ_MENTOR_SYNC_ENABLED: 'true' }),
      ),
    ).toBe(false);
    expect(
      isUniojMentorLinkRequiredSwitchOn(
        cfg({ UNIOJ_MENTOR_LINK_REQUIRED: 'true' }),
      ),
    ).toBe(false);
    expect(
      isUniojMentorLinkRequiredSwitchOn(
        cfg({
          UNIOJ_MENTOR_SYNC_ENABLED: 'true',
          UNIOJ_MENTOR_LINK_REQUIRED: ' TRUE ',
        }),
      ),
    ).toBe(true);
  });

  it('quyền mong muốn không đổi → không đọc liên kết, không ghi gì', async () => {
    await enqueueUniojMentorAccessChange(tx as never, {
      staffId: STAFF_ID,
      previous: activeTeacher,
      next: { ...activeTeacher, roles: [StaffRole.teacher, StaffRole.sale] },
    });
    expect(tx.uniojMentorLink.findUnique).not.toHaveBeenCalled();
    expect(tx.uniojMentorSyncEvent.create).not.toHaveBeenCalled();
  });

  it('chưa gửi liên kết hoặc liên kết bị từ chối → không ghi lệnh', async () => {
    tx.uniojMentorLink.findUnique.mockResolvedValueOnce(null);
    tx.uniojMentorLink.findUnique.mockResolvedValueOnce({ status: 'declined' });
    for (let i = 0; i < 2; i += 1) {
      await enqueueUniojMentorAccessChange(tx as never, {
        staffId: STAFF_ID,
        previous: activeTeacher,
        next: { ...activeTeacher, status: StaffStatus.inactive },
      });
    }
    expect(tx.uniojMentorSyncEvent.create).not.toHaveBeenCalled();
  });

  it('nghỉ / gỡ role gia sư / xoá → deactivate; hoạt động lại → activate', async () => {
    tx.uniojMentorLink.findUnique.mockResolvedValue({ status: 'linked' });
    await enqueueUniojMentorAccessChange(tx as never, {
      staffId: STAFF_ID,
      previous: activeTeacher,
      next: { ...activeTeacher, status: StaffStatus.inactive },
    });
    await enqueueUniojMentorAccessChange(tx as never, {
      staffId: STAFF_ID,
      previous: activeTeacher,
      next: { ...activeTeacher, roles: [StaffRole.training] },
    });
    await enqueueUniojMentorAccessChange(tx as never, {
      staffId: STAFF_ID,
      previous: activeTeacher,
      next: null,
    });
    await enqueueUniojMentorAccessChange(tx as never, {
      staffId: STAFF_ID,
      previous: { ...activeTeacher, status: StaffStatus.inactive },
      next: activeTeacher,
    });
    expect(createdEvents()).toEqual([
      expect.objectContaining({
        externalId: STAFF_ID,
        action: 'deactivate',
        reason: 'mentor_inactive',
      }),
      expect.objectContaining({
        action: 'deactivate',
        reason: 'mentor_inactive',
      }),
      expect.objectContaining({
        action: 'deactivate',
        reason: 'mentor_deleted',
      }),
      expect.objectContaining({
        action: 'activate',
        reason: 'mentor_reactivated',
      }),
    ]);
    expect(tx.uniojMentorLink.update).not.toHaveBeenCalled();
  });

  it('gỡ role khi liên kết còn chờ → ghi deactivate và đánh dấu huỷ', async () => {
    tx.uniojMentorLink.findUnique.mockResolvedValue({ status: 'pending' });
    await enqueueUniojMentorAccessChange(tx as never, {
      staffId: STAFF_ID,
      previous: activeTeacher,
      next: { ...activeTeacher, status: StaffStatus.inactive },
    });
    expect(createdEvents()).toHaveLength(1);
    expect(tx.uniojMentorLink.update).toHaveBeenCalledWith({
      where: { staffId: STAFF_ID },
      data: { status: 'cancelled' },
    });
  });
});

describe('UniojMentorSyncService', () => {
  const staffRow = {
    id: STAFF_ID,
    status: StaffStatus.active,
    roles: [StaffRole.teacher],
    user: { first_name: 'Nam', last_name: 'Nguyễn Văn', email: 'nam@x.vn' },
    uniojMentorLink: null as null | Record<string, unknown>,
  };

  function setup(overrides: { isIt?: boolean; switchOn?: boolean } = {}) {
    const prisma = {
      staffInfo: { findUnique: jest.fn().mockResolvedValue(staffRow) },
      uniojMentorLink: {
        deleteMany: jest.fn(),
        upsert: jest
          .fn()
          .mockImplementation(
            ({ create }: { create: Record<string, unknown> }) => create,
          ),
      },
      uniojMentorSyncEvent: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
      },
    };
    const client = {
      isConfigured: true,
      linkMentor: jest.fn(),
      getMentor: jest.fn(),
      setMentorRole: jest.fn(),
    };
    const lmsProfile = { isIt: overrides.isIt ?? true };
    const config = {
      get: (key: string) =>
        key === 'UNIOJ_MENTOR_SYNC_ENABLED'
          ? overrides.switchOn === false
            ? 'false'
            : 'true'
          : undefined,
    };
    const service = new UniojMentorSyncService(
      prisma as never,
      client as never,
      lmsProfile as never,
      config as never,
    );
    return { service, prisma, client };
  }

  it('công tắc tắt → không gọi UNIOJ khi liên kết', async () => {
    const { service, client } = setup({ switchOn: false });
    await expect(
      service.requestLink(STAFF_ID, 'thay.nam'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(client.linkMentor).not.toHaveBeenCalled();
  });

  it('nhân sự không phải gia sư đang hoạt động → 400, không gọi UNIOJ', async () => {
    const { service, prisma, client } = setup();
    prisma.staffInfo.findUnique.mockResolvedValue({
      ...staffRow,
      status: StaffStatus.inactive,
    });
    await expect(
      service.requestLink(STAFF_ID, 'thay.nam'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(client.linkMentor).not.toHaveBeenCalled();
  });

  it('gửi liên kết → lưu trạng thái pending, gửi họ tên + email', async () => {
    const { service, prisma, client } = setup();
    client.linkMentor.mockResolvedValue({ status: 'pending' });
    const view = await service.requestLink(STAFF_ID, '  Thay.Nam ');
    expect(client.linkMentor).toHaveBeenCalledWith(STAFF_ID, {
      username: 'Thay.Nam',
      full_name: expect.stringContaining('Nam') as unknown,
      email: 'nam@x.vn',
    });
    expect(prisma.uniojMentorLink.upsert).toHaveBeenCalled();
    expect(view.link).toEqual(
      expect.objectContaining({ username: 'Thay.Nam', status: 'pending' }),
    );
    expect(view.eligible).toBe(true);
  });

  it.each([
    ['USER_NOT_FOUND', 404, BadRequestException],
    ['USERNAME_LINKED', 409, ConflictException],
    ['EXTERNAL_ID_LINKED', 409, ConflictException],
    ['ACCOUNT_NOT_ALLOWED', 409, ConflictException],
  ])('lỗi %s → lỗi người dùng, không ghi DB', async (code, status, type) => {
    const { service, prisma, client } = setup();
    client.linkMentor.mockRejectedValue(
      new UniojStudentSyncError('x', status, code),
    );
    await expect(
      service.requestLink(STAFF_ID, 'thay.nam'),
    ).rejects.toBeInstanceOf(type);
    expect(prisma.uniojMentorLink.upsert).not.toHaveBeenCalled();
  });

  it('UNIOJ sập → 503 UNIOJ_UNAVAILABLE', async () => {
    const { service, client } = setup();
    client.linkMentor.mockRejectedValue(
      new UniojStudentSyncError('down', 502, null),
    );
    const error = await service
      .requestLink(STAFF_ID, 'thay.nam')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(503);
  });

  it('GET lỗi → trả bản lưu kèm stale', async () => {
    const { service, prisma, client } = setup();
    prisma.staffInfo.findUnique.mockResolvedValue({
      ...staffRow,
      uniojMentorLink: {
        username: 'thay.nam',
        status: 'pending',
        roleActive: null,
        organizationIds: [],
        requestedAt: null,
        decidedAt: null,
        checkedAt: new Date('2026-12-17T00:00:00Z'),
      },
    });
    client.getMentor.mockRejectedValue(
      new UniojStudentSyncError('x', null, null),
    );
    const view = await service.getLink(STAFF_ID);
    expect(view.stale).toBe(true);
    expect(view.link?.status).toBe('pending');
  });

  it('GET gặp MENTOR_NOT_FOUND → xoá bản lưu, coi như chưa liên kết', async () => {
    const { service, prisma, client } = setup();
    prisma.staffInfo.findUnique.mockResolvedValue({
      ...staffRow,
      uniojMentorLink: {
        username: 'thay.nam',
        status: 'pending',
        roleActive: null,
        organizationIds: [],
        requestedAt: null,
        decidedAt: null,
        checkedAt: new Date('2026-12-17T00:00:00Z'),
      },
    });
    client.getMentor.mockRejectedValue(
      new UniojStudentSyncError('nf', 404, 'MENTOR_NOT_FOUND'),
    );
    const view = await service.getLink(STAFF_ID);
    expect(view).toEqual(expect.objectContaining({ link: null, stale: false }));
    expect(prisma.uniojMentorLink.deleteMany).toHaveBeenCalledWith({
      where: { staffId: STAFF_ID },
    });
  });

  const savedLink = {
    username: 'thay.nam',
    status: 'pending',
    roleActive: null,
    organizationIds: [],
    requestedAt: null,
    decidedAt: null,
    checkedAt: new Date('2026-12-17T00:00:00Z'),
  };

  it('GET → trả confirmUrl UNIOJ gửi; URL không phải https bị bỏ', async () => {
    const { service, prisma, client } = setup();
    prisma.staffInfo.findUnique.mockResolvedValue({
      ...staffRow,
      uniojMentorLink: savedLink,
    });
    client.getMentor.mockResolvedValueOnce({
      status: 'pending',
      confirm_url: 'https://oj.uniedu.vn/accounts/lms-mentor-link/',
    });
    expect((await service.getLink(STAFF_ID)).confirmUrl).toBe(
      'https://oj.uniedu.vn/accounts/lms-mentor-link/',
    );
    client.getMentor.mockResolvedValueOnce({
      status: 'pending',
      confirm_url: 'javascript:alert(1)',
    });
    expect((await service.getLink(STAFF_ID)).confirmUrl).toBeNull();
  });

  it('lưới an toàn: linked + còn role nhưng đã nghỉ → ghi deactivate một lần', async () => {
    const { service, prisma, client } = setup();
    prisma.staffInfo.findUnique.mockResolvedValue({
      ...staffRow,
      status: StaffStatus.inactive,
      uniojMentorLink: savedLink,
    });
    client.getMentor.mockResolvedValue({ status: 'linked', role_active: true });
    await service.getLink(STAFF_ID);
    expect(prisma.uniojMentorSyncEvent.create).toHaveBeenCalledTimes(1);
    expect(prisma.uniojMentorSyncEvent.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        externalId: STAFF_ID,
        action: 'deactivate',
        reason: 'mentor_inactive',
      }),
    );

    // Đã có lệnh gỡ đang chờ → không ghi thêm.
    prisma.uniojMentorSyncEvent.findFirst.mockResolvedValue({ id: 'e1' });
    await service.getLink(STAFF_ID);
    expect(prisma.uniojMentorSyncEvent.create).toHaveBeenCalledTimes(1);
  });

  it('lưới an toàn: UNIOJ đã gỡ role hoặc gia sư còn hoạt động → không ghi lệnh', async () => {
    const { service, prisma, client } = setup();
    prisma.staffInfo.findUnique.mockResolvedValueOnce({
      ...staffRow,
      status: StaffStatus.inactive,
      uniojMentorLink: savedLink,
    });
    client.getMentor.mockResolvedValueOnce({
      status: 'linked',
      role_active: false,
    });
    await service.getLink(STAFF_ID);
    prisma.staffInfo.findUnique.mockResolvedValueOnce({
      ...staffRow,
      uniojMentorLink: savedLink,
    });
    client.getMentor.mockResolvedValueOnce({
      status: 'linked',
      role_active: true,
    });
    await service.getLink(STAFF_ID);
    expect(prisma.uniojMentorSyncEvent.create).not.toHaveBeenCalled();
  });

  it('cron: MENTOR_NOT_FOUND (deactivate) → done, không tính lỗi', async () => {
    const { service, prisma, client } = setup();
    prisma.uniojMentorSyncEvent.findMany.mockResolvedValue([
      {
        id: 'D',
        action: 'deactivate',
        externalId: STAFF_ID,
        reason: 'mentor_deleted',
        occurredAt: new Date('2026-12-17T00:00:00Z'),
        attempts: 0,
      },
    ]);
    client.setMentorRole.mockRejectedValue(
      new UniojStudentSyncError('nf', 404, 'MENTOR_NOT_FOUND'),
    );
    await expect(
      service.syncTick(new Date('2026-12-17T01:00:00Z')),
    ).resolves.toEqual({ sent: 1, failed: 0 });
    expect(prisma.uniojMentorSyncEvent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'done' }) as unknown,
      }),
    );
  });

  it('cron: activate gặp MENTOR_NOT_LINKED → done, 4xx khác → failed, 5xx → retry', async () => {
    const { service, prisma, client } = setup();
    const base = {
      externalId: STAFF_ID,
      reason: 'x',
      occurredAt: new Date('2026-12-17T00:00:00Z'),
      attempts: 0,
    };
    prisma.uniojMentorSyncEvent.findMany.mockResolvedValue([
      { ...base, id: 'A', action: 'activate' },
      { ...base, id: 'B', action: 'deactivate' },
      { ...base, id: 'C', action: 'deactivate' },
    ]);
    client.setMentorRole
      .mockRejectedValueOnce(
        new UniojStudentSyncError('nl', 409, 'MENTOR_NOT_LINKED'),
      )
      .mockRejectedValueOnce(
        new UniojStudentSyncError('na', 409, 'ACCOUNT_NOT_ALLOWED'),
      )
      .mockRejectedValueOnce(new UniojStudentSyncError('down', 503, null));

    const result = await service.syncTick(new Date('2026-12-17T01:00:00Z'));
    expect(result).toEqual({ sent: 1, failed: 1 });
    const updates = prisma.uniojMentorSyncEvent.update.mock.calls.map(
      ([arg]: [{ where: { id: string }; data: Record<string, unknown> }]) => [
        arg.where.id,
        arg.data.status,
      ],
    );
    expect(updates).toEqual([
      ['A', 'done'],
      ['B', 'failed'],
      ['C', undefined],
    ]);
  });
});
