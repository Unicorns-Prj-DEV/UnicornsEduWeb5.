jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaServiceMock {},
}));
jest.mock('./session-student-balance.service', () => ({
  SessionStudentBalanceService: class SessionStudentBalanceServiceMock {},
}));

import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  AttendanceStatus,
  SessionPaymentStatus,
  StaffRole,
  UserRole,
} from '../../generated/enums';
import { SessionValidationService } from './session-validation.service';
import { SessionUpdateService } from './session-update.service';

describe('SessionUpdateService', () => {
  const mockPrisma = {
    user: { findUnique: jest.fn().mockResolvedValue(null) },
    $transaction: jest.fn(),
    session: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    classTeacher: {
      findUnique: jest.fn(),
    },
    roleTaxDeductionRate: {
      findFirst: jest.fn(),
    },
    staffTaxDeductionOverride: {
      findFirst: jest.fn(),
    },
    studentInfo: {
      findMany: jest.fn(),
    },
    attendance: {
      findMany: jest.fn(),
    },
    staffInfo: {
      findMany: jest.fn(),
    },
    makeupScheduleEvent: {
      updateMany: jest.fn(),
    },
    classScheduleEntry: {
      findMany: jest.fn(),
    },
    classTimelineItem: {
      findMany: jest.fn(),
      update: jest.fn(),
    },
  };

  const accessService = {
    resolveClassWorkAccess: jest.fn(),
    resolveClassViewAccessMode: jest.fn().mockResolvedValue('teacher'),
  };
  const workAccess = (
    overrides: Partial<{
      staffId: string | null;
      isAdmin: boolean;
      isClassTeacher: boolean;
      isClassManager: boolean;
    }>,
  ) => ({
    staffId: 'teacher-1',
    isAdmin: false,
    isClassTeacher: false,
    isClassManager: false,
    ...overrides,
  });

  const rosterService = {
    assertAttendanceStudentsBelongToClass: jest.fn(),
  };

  const balanceService = {
    applyBalanceChanges: jest.fn(),
  };

  const ledgerService = {
    getAttendanceChargeAmount: jest.fn(),
    buildChargeNote: jest.fn(),
    buildRefundNote: jest.fn(),
  };

  const snapshotService = {
    getSessionAuditSnapshot: jest.fn(),
    getSessionAuditSnapshots: jest.fn(),
  };

  const actionHistoryService = {
    recordUpdate: jest.fn(),
  };

  let service: SessionUpdateService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (callback: (tx: typeof mockPrisma) => Promise<unknown>) =>
        callback(mockPrisma),
    );
    mockPrisma.session.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.session.update.mockResolvedValue({ id: 'session-1' });
    mockPrisma.classTeacher.findUnique.mockResolvedValue(null);
    mockPrisma.roleTaxDeductionRate.findFirst.mockResolvedValue(null);
    mockPrisma.staffTaxDeductionOverride.findFirst.mockResolvedValue(null);
    mockPrisma.studentInfo.findMany.mockResolvedValue([]);
    mockPrisma.attendance.findMany.mockResolvedValue([]);
    mockPrisma.staffInfo.findMany.mockResolvedValue([]);
    mockPrisma.makeupScheduleEvent.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.classScheduleEntry.findMany.mockResolvedValue([]);
    mockPrisma.classTimelineItem.findMany.mockResolvedValue([]);
    service = new SessionUpdateService(
      mockPrisma as never,
      accessService as never,
      rosterService as never,
      new SessionValidationService(),
      balanceService as never,
      ledgerService as never,
      snapshotService as never,
      actionHistoryService as never,
      {
        assertTrialAttendanceAllowed: jest.fn(),
        releaseBeforeDelete: jest.fn(),
        reconcile: jest.fn(),
      } as never,
    );
  });

  it('keeps existing tuition for current students and falls back to class tuition for new students', async () => {
    mockPrisma.session.findUnique.mockResolvedValue({
      id: 'session-1',
      classId: 'class-1',
      teacherId: 'teacher-1',
      attendance: [
        {
          studentId: 'student-1',
          tuitionFee: 250000,
        },
      ],
    });
    accessService.resolveClassWorkAccess.mockResolvedValue(
      workAccess({ isClassTeacher: true }),
    );
    rosterService.assertAttendanceStudentsBelongToClass.mockResolvedValue(
      new Map([
        ['student-1', 180000],
        ['student-2', 150000],
      ]),
    );

    const updateSessionSpy = jest
      .spyOn(service, 'updateSession')
      .mockResolvedValue({ id: 'session-1' } as never);

    await service.updateSessionForStaff('user-1', UserRole.staff, 'session-1', {
      coefficient: 0,
      attendance: [
        {
          studentId: 'student-1',
          status: AttendanceStatus.present,
        },
        {
          studentId: 'student-2',
          status: AttendanceStatus.present,
          notes: 'Đi học bù',
        },
      ],
    });

    expect(accessService.resolveClassWorkAccess).toHaveBeenCalledWith(
      'user-1',
      UserRole.staff,
      'class-1',
    );
    expect(updateSessionSpy).toHaveBeenCalledWith(
      {
        id: 'session-1',
        date: undefined,
        startTime: undefined,
        endTime: undefined,
        notes: undefined,
        coefficient: 0,
        attendance: [
          {
            studentId: 'student-1',
            status: AttendanceStatus.present,
            notes: null,
            tuitionFee: 250000,
          },
          {
            studentId: 'student-2',
            status: AttendanceStatus.present,
            notes: 'Đi học bù',
            tuitionFee: 150000,
          },
        ],
      },
      undefined,
    );
  });

  it('rejects a staff-ops Dạy thử change on a paid session', async () => {
    mockPrisma.session.findUnique.mockResolvedValue({
      id: 'session-1',
      classId: 'class-1',
      coefficient: 1,
      teacherPaymentStatus: 'paid',
      attendance: [],
    });
    accessService.resolveClassWorkAccess.mockResolvedValue(
      workAccess({ staffId: null, isAdmin: true }),
    );
    const updateSessionSpy = jest.spyOn(service, 'updateSession');

    await expect(
      service.updateSessionForStaff('user-1', UserRole.staff, 'session-1', {
        coefficient: 0,
      }),
    ).rejects.toThrow(
      'Không thể đổi Dạy thử của buổi đã thanh toán hoặc ghi cọc.',
    );
    expect(updateSessionSpy).not.toHaveBeenCalled();
  });

  it('accepts an unchanged Dạy thử coefficient on a deposit session', async () => {
    mockPrisma.session.findUnique.mockResolvedValue({
      id: 'session-1',
      classId: 'class-1',
      teacherId: 'teacher-1',
      coefficient: 0,
      teacherPaymentStatus: 'deposit',
      attendance: [],
    });
    accessService.resolveClassWorkAccess.mockResolvedValue(
      workAccess({ isClassTeacher: true }),
    );
    const updateSessionSpy = jest
      .spyOn(service, 'updateSession')
      .mockResolvedValue({ id: 'session-1' } as never);

    await service.updateSessionForStaff('user-1', UserRole.staff, 'session-1', {
      coefficient: 0,
    });

    expect(updateSessionSpy).toHaveBeenCalledWith(
      expect.objectContaining({ coefficient: 0 }),
      undefined,
    );
  });

  it('updates only sessions whose payment status actually changes', async () => {
    mockPrisma.session.findMany.mockResolvedValue([
      {
        id: 'session-1',
        classId: 'class-1',
        teacherId: 'teacher-1',
        teacherPaymentStatus: SessionPaymentStatus.unpaid,
      },
      {
        id: 'session-2',
        classId: 'class-1',
        teacherId: 'teacher-1',
        teacherPaymentStatus: SessionPaymentStatus.paid,
      },
    ]);
    mockPrisma.classTeacher.findUnique.mockResolvedValue({
      operatingDeductionRatePercent: 7,
    });
    mockPrisma.roleTaxDeductionRate.findFirst.mockResolvedValue({
      ratePercent: 12,
    });
    mockPrisma.session.updateMany.mockResolvedValue({ count: 1 });
    snapshotService.getSessionAuditSnapshots
      .mockResolvedValueOnce(
        new Map([
          [
            'session-1',
            {
              id: 'session-1',
              teacherPaymentStatus: 'unpaid',
            },
          ],
        ]),
      )
      .mockResolvedValueOnce(
        new Map([
          [
            'session-1',
            {
              id: 'session-1',
              teacherPaymentStatus: 'paid',
            },
          ],
        ]),
      );

    const result = await service.updateSessionPaymentStatuses(
      ['session-1', 'session-2'],
      SessionPaymentStatus.paid,
      {
        userId: 'admin-1',
        userEmail: 'admin@example.com',
        roleType: UserRole.admin,
      },
    );

    expect(mockPrisma.session.updateMany).toHaveBeenCalledWith({
      where: {
        id: {
          in: ['session-1'],
        },
      },
      data: {
        teacherPaymentStatus: SessionPaymentStatus.paid,
        teacherOperatingDeductionRatePercent: 7,
        teacherTaxDeductionRatePercent: 12,
      },
    });
    expect(actionHistoryService.recordUpdate).toHaveBeenCalledTimes(1);
    expect(actionHistoryService.recordUpdate).toHaveBeenCalledWith(
      mockPrisma,
      expect.objectContaining({
        entityType: 'session',
        entityId: 'session-1',
        description: 'Cập nhật trạng thái thanh toán buổi học',
      }),
    );
    expect(snapshotService.getSessionAuditSnapshots).toHaveBeenNthCalledWith(
      1,
      mockPrisma,
      ['session-1'],
    );
    expect(snapshotService.getSessionAuditSnapshots).toHaveBeenNthCalledWith(
      2,
      mockPrisma,
      ['session-1'],
    );
    expect(result).toEqual({
      requestedCount: 2,
      updatedCount: 1,
    });
  });

  it('snapshots zero deductions when bulk-paying deposit sessions', async () => {
    mockPrisma.session.findMany.mockResolvedValue([
      {
        id: 'session-1',
        classId: 'class-1',
        teacherId: 'teacher-1',
        teacherPaymentStatus: SessionPaymentStatus.deposit,
      },
    ]);
    mockPrisma.session.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.updateSessionPaymentStatuses(
      ['session-1'],
      SessionPaymentStatus.paid,
    );

    expect(mockPrisma.session.updateMany).toHaveBeenCalledWith({
      where: {
        id: {
          in: ['session-1'],
        },
      },
      data: {
        teacherPaymentStatus: SessionPaymentStatus.paid,
        teacherOperatingDeductionRatePercent: 0,
        teacherTaxDeductionRatePercent: 0,
      },
    });
    expect(result).toEqual({
      requestedCount: 1,
      updatedCount: 1,
    });
  });

  it('resets deduction snapshots when bulk-moving paid sessions back to unpaid', async () => {
    mockPrisma.session.findMany.mockResolvedValue([
      {
        id: 'session-1',
        classId: 'class-1',
        teacherId: 'teacher-1',
        teacherPaymentStatus: SessionPaymentStatus.paid,
      },
    ]);
    mockPrisma.session.updateMany.mockResolvedValue({ count: 1 });

    await service.updateSessionPaymentStatuses(
      ['session-1'],
      SessionPaymentStatus.unpaid,
    );

    expect(mockPrisma.session.updateMany).toHaveBeenCalledWith({
      where: {
        id: {
          in: ['session-1'],
        },
      },
      data: {
        teacherPaymentStatus: SessionPaymentStatus.unpaid,
        teacherOperatingDeductionRatePercent: 0,
        teacherTaxDeductionRatePercent: 0,
      },
    });
  });

  it('snapshots current deduction rates when updating a session payment status to paid', async () => {
    mockPrisma.session.findUnique
      .mockResolvedValueOnce({
        id: 'session-1',
        classId: 'class-1',
        teacherId: 'teacher-1',
        date: new Date('2026-03-15T00:00:00.000Z'),
        teacherPaymentStatus: SessionPaymentStatus.unpaid,
        class: {
          name: 'Toán 10A',
        },
        attendance: [],
      })
      .mockResolvedValueOnce({
        id: 'session-1',
        attendance: [],
      });
    mockPrisma.classTeacher.findUnique.mockResolvedValue({
      operatingDeductionRatePercent: 6,
    });
    mockPrisma.roleTaxDeductionRate.findFirst.mockResolvedValue({
      ratePercent: 11,
    });

    await service.updateSession({
      id: 'session-1',
      teacherPaymentStatus: SessionPaymentStatus.paid,
    });

    expect(mockPrisma.session.update).toHaveBeenCalledWith({
      where: { id: 'session-1' },
      data: expect.objectContaining({
        teacherPaymentStatus: SessionPaymentStatus.paid,
        teacherOperatingDeductionRatePercent: 6,
        teacherTaxDeductionRatePercent: 11,
      }),
    });
  });

  it('does not overwrite paid deduction snapshots when paid status is unchanged', async () => {
    mockPrisma.session.findUnique
      .mockResolvedValueOnce({
        id: 'session-1',
        classId: 'class-1',
        teacherId: 'teacher-1',
        date: new Date('2026-03-15T00:00:00.000Z'),
        teacherPaymentStatus: SessionPaymentStatus.paid,
        class: {
          name: 'Toán 10A',
        },
        attendance: [],
      })
      .mockResolvedValueOnce({
        id: 'session-1',
        attendance: [],
      });

    await service.updateSession({
      id: 'session-1',
      teacherPaymentStatus: SessionPaymentStatus.paid,
    });

    const updateArgs = mockPrisma.session.update.mock.calls[0][0];
    expect(updateArgs).toMatchObject({
      where: { id: 'session-1' },
      data: {
        teacherPaymentStatus: SessionPaymentStatus.paid,
      },
    });
    expect(updateArgs.data).not.toHaveProperty(
      'teacherOperatingDeductionRatePercent',
    );
    expect(updateArgs.data).not.toHaveProperty(
      'teacherTaxDeductionRatePercent',
    );
  });

  describe('24/12/2026 buổi ghi cọc khoá trợ cấp / % khấu trừ như đã thanh toán', () => {
    const sessionWith = (teacherPaymentStatus: SessionPaymentStatus) => ({
      id: 'session-1',
      classId: 'class-1',
      teacherId: 'teacher-1',
      date: new Date('2026-03-15T00:00:00.000Z'),
      teacherPaymentStatus,
      allowanceAmount: 300000,
      snapshotPerStudentAllowance: 100000,
      snapshotScaleAmount: 0,
      class: { name: 'Toán 10A' },
      attendance: [],
    });

    beforeEach(() => {
      Object.assign(mockPrisma, {
        attendance: {
          findMany: jest.fn().mockResolvedValue([]),
          upsert: jest.fn().mockResolvedValue({}),
          deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
        class: { findUnique: jest.fn().mockResolvedValue(null) },
        customerCareService: { findMany: jest.fn().mockResolvedValue([]) },
        studentClass: {
          findMany: jest.fn().mockResolvedValue([
            {
              studentId: 'student-1',
              customStudentTuitionPerSession: 200000,
              class: { pricingMode: null, studentTuitionPerSession: 200000 },
            },
          ]),
        },
        walletTransactionsHistory: {
          createMany: jest.fn().mockResolvedValue({ count: 0 }),
          createManyAndReturn: jest.fn().mockResolvedValue([]),
        },
      });
      mockPrisma.session.findMany.mockResolvedValue([]);
      ledgerService.getAttendanceChargeAmount.mockReturnValue(0);
      snapshotService.getSessionAuditSnapshot.mockResolvedValue(null);
      rosterService.assertAttendanceStudentsBelongToClass.mockResolvedValue(
        new Map([['student-1', 200000]]),
      );
      mockPrisma.classTeacher.findUnique.mockResolvedValue({
        customAllowance: null,
        customAllowancePerSession: null,
        customScaleAmount: null,
        operatingDeductionRatePercent: 10,
        class: {
          name: 'Toán 10A',
          pricingMode: 'per_session',
          allowancePerSessionPerStudent: 100000,
          allowancePerBlockPerStudent: null,
          scaleAmount: null,
        },
      });
    });

    const changeDate = async (status: SessionPaymentStatus) => {
      mockPrisma.session.findUnique.mockResolvedValue(sessionWith(status));
      await service.updateSession({ id: 'session-1', date: '2026-03-16' });
      return mockPrisma.session.update.mock.calls[0][0].data;
    };
    const markPresent = async (status: SessionPaymentStatus) => {
      mockPrisma.session.findUnique.mockResolvedValue(sessionWith(status));
      await service.updateSession(
        {
          id: 'session-1',
          attendance: [
            { studentId: 'student-1', status: AttendanceStatus.excused },
          ],
        },
        undefined,
        { skipRequired: true },
      );
      return mockPrisma.session.update.mock.calls[0][0].data;
    };

    it.each([SessionPaymentStatus.deposit, SessionPaymentStatus.paid])(
      'đổi ngày buổi %s không chụp lại % khấu trừ',
      async (status) => {
        const data = await changeDate(status);
        expect(data).not.toHaveProperty('teacherOperatingDeductionRatePercent');
        expect(data).not.toHaveProperty('teacherTaxDeductionRatePercent');
      },
    );

    it('đổi ngày buổi chưa thanh toán vẫn chụp lại % khấu trừ (đối chứng)', async () => {
      const data = await changeDate(SessionPaymentStatus.unpaid);
      expect(data).toMatchObject({ teacherOperatingDeductionRatePercent: 10 });
    });

    it.each([SessionPaymentStatus.deposit, SessionPaymentStatus.paid])(
      'sửa điểm danh buổi %s không tính lại trợ cấp',
      async (status) => {
        const data = await markPresent(status);
        expect(data).not.toHaveProperty('allowanceAmount');
      },
    );

    it('sửa điểm danh buổi chưa thanh toán tính lại trợ cấp (đối chứng)', async () => {
      const data = await markPresent(SessionPaymentStatus.unpaid);
      expect(data).toMatchObject({ allowanceAmount: 100000 });
    });
  });

  it('allows updating session with >= 2 students without recordingUrl (recording is optional)', async () => {
    mockPrisma.session.findUnique
      .mockResolvedValueOnce({
        id: 'session-1',
        classId: 'class-1',
        teacherId: 'teacher-1',
        date: new Date('2026-03-15T00:00:00.000Z'),
        teacherPaymentStatus: SessionPaymentStatus.unpaid,
        recordingUrl: null,
        class: { name: 'Toán 10A' },
        attendance: [
          { id: 'att-1', studentId: 'student-1' },
          { id: 'att-2', studentId: 'student-2' },
        ],
      })
      .mockResolvedValueOnce({
        id: 'session-1',
        attendance: [
          { id: 'att-1', studentId: 'student-1' },
          { id: 'att-2', studentId: 'student-2' },
        ],
      });

    await service.updateSession({
      id: 'session-1',
      recordingUrl: '',
    });

    const updateArgs = mockPrisma.session.update.mock.calls[0][0];
    expect(updateArgs).toMatchObject({
      where: { id: 'session-1' },
      data: { recordingUrl: null },
    });
  });

  it('đổi giờ buổi học → buổi bù link với buổi đổi giờ theo', async () => {
    mockPrisma.session.findUnique
      .mockResolvedValueOnce({
        id: 'session-1',
        classId: 'class-1',
        teacherId: 'teacher-1',
        date: new Date('2026-12-09T00:00:00.000Z'),
        startTime: new Date('1970-01-01T19:00:00.000Z'),
        endTime: new Date('1970-01-01T21:00:00.000Z'),
        teacherPaymentStatus: SessionPaymentStatus.unpaid,
        recordingUrl: null,
        class: { name: 'Toán 10A' },
        attendance: [],
      })
      .mockResolvedValueOnce({ id: 'session-1', attendance: [] });

    await service.updateSession({
      id: 'session-1',
      startTime: '20:00',
      endTime: '22:00',
    });

    expect(mockPrisma.makeupScheduleEvent.updateMany).toHaveBeenCalledWith({
      where: { linkedSessionId: 'session-1' },
      data: {
        startTime: expect.any(Date) as Date,
        endTime: expect.any(Date) as Date,
      },
    });
  });

  it('không đổi ngày/giờ → không đụng buổi bù', async () => {
    mockPrisma.session.findUnique
      .mockResolvedValueOnce({
        id: 'session-1',
        classId: 'class-1',
        teacherId: 'teacher-1',
        date: new Date('2026-12-09T00:00:00.000Z'),
        teacherPaymentStatus: SessionPaymentStatus.unpaid,
        recordingUrl: null,
        class: { name: 'Toán 10A' },
        attendance: [],
      })
      .mockResolvedValueOnce({ id: 'session-1', attendance: [] });

    await service.updateSession({ id: 'session-1', recordingUrl: '' });

    expect(mockPrisma.makeupScheduleEvent.updateMany).not.toHaveBeenCalled();
  });

  it('Admin không đổi được Dạy thử của buổi đã ghi cọc', async () => {
    mockPrisma.session.findUnique.mockResolvedValue({
      id: 'session-1',
      classId: 'class-1',
      teacherId: 'teacher-1',
      date: new Date('2026-12-09T00:00:00.000Z'),
      coefficient: 1,
      teacherPaymentStatus: SessionPaymentStatus.deposit,
      class: { name: 'Toán 10A' },
      attendance: [],
    });

    await expect(
      service.updateSession({ id: 'session-1', coefficient: 0 }),
    ).rejects.toThrow(
      new BadRequestException(
        'Không thể đổi Dạy thử của buổi đã thanh toán hoặc ghi cọc.',
      ),
    );
    expect(mockPrisma.session.update).not.toHaveBeenCalled();
  });

  it('Admin gửi lại nguyên hệ số trên buổi đã thanh toán vẫn lưu được', async () => {
    mockPrisma.session.findUnique
      .mockResolvedValueOnce({
        id: 'session-1',
        classId: 'class-1',
        teacherId: 'teacher-1',
        date: new Date('2026-12-09T00:00:00.000Z'),
        coefficient: '1.5',
        teacherPaymentStatus: SessionPaymentStatus.paid,
        recordingUrl: null,
        class: { name: 'Toán 10A' },
        attendance: [],
      })
      .mockResolvedValueOnce({ id: 'session-1', attendance: [] });

    await service.updateSession({
      id: 'session-1',
      coefficient: 1.5,
      recordingUrl: '',
    });

    expect(mockPrisma.session.update).toHaveBeenCalled();
  });

  it('rejects update when payload has startTime but endTime is missing on the session', async () => {
    mockPrisma.session.findUnique.mockResolvedValue({
      id: 'session-1',
      classId: 'class-1',
      teacherId: 'teacher-1',
      date: new Date('2026-03-15T00:00:00.000Z'),
      startTime: null,
      endTime: null,
      teacherPaymentStatus: SessionPaymentStatus.unpaid,
      class: { name: 'Toán 10A' },
      attendance: [],
    });

    await expect(
      service.updateSession({
        id: 'session-1',
        startTime: '19:00:00',
      }),
    ).rejects.toThrow(new BadRequestException('Giờ kết thúc là bắt buộc.'));
  });

  it('rejects update when endTime is not after startTime', async () => {
    mockPrisma.session.findUnique.mockResolvedValue({
      id: 'session-1',
      classId: 'class-1',
      teacherId: 'teacher-1',
      date: new Date('2026-03-15T00:00:00.000Z'),
      startTime: new Date('1970-01-01T19:00:00.000Z'),
      endTime: new Date('1970-01-01T20:30:00.000Z'),
      teacherPaymentStatus: SessionPaymentStatus.unpaid,
      class: { name: 'Toán 10A' },
      attendance: [],
    });

    await expect(
      service.updateSession({
        id: 'session-1',
        startTime: '19:00:00',
        endTime: '18:00:00',
      }),
    ).rejects.toThrow(
      new BadRequestException('Giờ kết thúc phải sau giờ bắt đầu.'),
    );
  });

  it('rejects changing times on a paid session', async () => {
    mockPrisma.session.findUnique.mockResolvedValue({
      id: 'session-1',
      classId: 'class-1',
      teacherId: 'teacher-1',
      date: new Date('2026-03-15T00:00:00.000Z'),
      startTime: new Date('1970-01-01T19:00:00.000Z'),
      endTime: new Date('1970-01-01T20:30:00.000Z'),
      teacherPaymentStatus: SessionPaymentStatus.paid,
      class: { name: 'Toán 10A' },
      attendance: [],
    });

    await expect(
      service.updateSession({
        id: 'session-1',
        startTime: '18:00:00',
        endTime: '19:30:00',
      }),
    ).rejects.toThrow(
      new BadRequestException(
        'Không thể sửa giờ buổi đã thanh toán hoặc ghi cọc.',
      ),
    );
  });

  it('rejects changing times on a deposit session', async () => {
    mockPrisma.session.findUnique.mockResolvedValue({
      id: 'session-1',
      classId: 'class-1',
      teacherId: 'teacher-1',
      date: new Date('2026-03-15T00:00:00.000Z'),
      startTime: new Date('1970-01-01T19:00:00.000Z'),
      endTime: new Date('1970-01-01T20:30:00.000Z'),
      teacherPaymentStatus: SessionPaymentStatus.deposit,
      class: { name: 'Toán 10A' },
      attendance: [],
    });

    await expect(
      service.updateSession({
        id: 'session-1',
        startTime: '18:00:00',
        endTime: '19:30:00',
      }),
    ).rejects.toThrow(
      new BadRequestException(
        'Không thể sửa giờ buổi đã thanh toán hoặc ghi cọc.',
      ),
    );
  });

  it('forbids a teacher from updating a session taught by another teacher', async () => {
    mockPrisma.session.findUnique.mockResolvedValue({
      id: 'session-2',
      classId: 'class-1',
      teacherId: 'teacher-other',
      attendance: [],
    });
    accessService.resolveClassWorkAccess.mockResolvedValue(
      workAccess({ isClassTeacher: true }),
    );
    const updateSessionSpy = jest.spyOn(service, 'updateSession');

    await expect(
      service.updateSessionForStaff('user-1', UserRole.staff, 'session-2', {
        lessonContent: 'Sửa trộm',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(updateSessionSpy).not.toHaveBeenCalled();
  });

  describe('#275 Quản lý lớp trên staff-ops', () => {
    const otherTeacherSession = {
      id: 'session-2',
      classId: 'class-1',
      teacherId: 'teacher-other',
      coefficient: 1,
      teacherPaymentStatus: 'unpaid',
      attendance: [],
    };

    it('lets Quản lý lớp edit content and attendance of another teacher session', async () => {
      mockPrisma.session.findUnique.mockResolvedValue(otherTeacherSession);
      accessService.resolveClassWorkAccess.mockResolvedValue(
        workAccess({ staffId: 'manager-1', isClassManager: true }),
      );
      rosterService.assertAttendanceStudentsBelongToClass.mockResolvedValue(
        new Map([['student-1', 150000]]),
      );
      const updateSessionSpy = jest
        .spyOn(service, 'updateSession')
        .mockResolvedValue({ id: 'session-2' } as never);

      await service.updateSessionForStaff(
        'user-9',
        UserRole.staff,
        'session-2',
        {
          lessonContent: '<p>Nội dung</p>',
          attendance: [
            { studentId: 'student-1', status: AttendanceStatus.present },
          ],
        },
      );

      expect(updateSessionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'session-2',
          lessonContent: '<p>Nội dung</p>',
        }),
        undefined,
      );
    });

    it('lets a teacher who is also Quản lý lớp edit another teacher session (hợp quyền)', async () => {
      mockPrisma.session.findUnique.mockResolvedValue(otherTeacherSession);
      accessService.resolveClassWorkAccess.mockResolvedValue(
        workAccess({ isClassTeacher: true, isClassManager: true }),
      );
      const updateSessionSpy = jest
        .spyOn(service, 'updateSession')
        .mockResolvedValue({ id: 'session-2' } as never);

      await service.updateSessionForStaff(
        'user-1',
        UserRole.staff,
        'session-2',
        { notes: 'Ghi chú' },
      );

      expect(updateSessionSpy).toHaveBeenCalled();
    });

    it.each([
      ['đánh dấu Dạy thử', 0, ForbiddenException],
      // Hệ số lẻ bị chặn 400 trước cả kiểm quyền (CONTEXT «Hệ số buổi» 24/12/2026).
      ['đổi hệ số lẻ', 0.5, BadRequestException],
    ])(
      'forbids Quản lý lớp to %s on another teacher session',
      async (_label, coefficient, expectedError) => {
        mockPrisma.session.findUnique.mockResolvedValue(otherTeacherSession);
        accessService.resolveClassWorkAccess.mockResolvedValue(
          workAccess({ staffId: 'manager-1', isClassManager: true }),
        );
        const updateSessionSpy = jest.spyOn(service, 'updateSession');

        await expect(
          service.updateSessionForStaff('user-9', UserRole.staff, 'session-2', {
            coefficient,
          }),
        ).rejects.toBeInstanceOf(expectedError);
        expect(updateSessionSpy).not.toHaveBeenCalled();
      },
    );

    it('accepts an unchanged coefficient sent back by Quản lý lớp', async () => {
      mockPrisma.session.findUnique.mockResolvedValue(otherTeacherSession);
      accessService.resolveClassWorkAccess.mockResolvedValue(
        workAccess({ staffId: 'manager-1', isClassManager: true }),
      );
      const updateSessionSpy = jest
        .spyOn(service, 'updateSession')
        .mockResolvedValue({ id: 'session-2' } as never);

      await service.updateSessionForStaff(
        'user-9',
        UserRole.staff,
        'session-2',
        { coefficient: 1, notes: 'x' },
      );

      expect(updateSessionSpy).toHaveBeenCalled();
    });

    it('rejects staff not assigned to the class (403 from resolveClassWorkAccess)', async () => {
      mockPrisma.session.findUnique.mockResolvedValue(otherTeacherSession);
      accessService.resolveClassWorkAccess.mockRejectedValue(
        new ForbiddenException(
          'Chỉ Admin, gia sư của lớp hoặc Quản lý lớp mới được thao tác trên lớp này.',
        ),
      );
      const updateSessionSpy = jest.spyOn(service, 'updateSession');

      await expect(
        service.updateSessionForStaff('user-9', UserRole.staff, 'session-2', {
          notes: 'x',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(updateSessionSpy).not.toHaveBeenCalled();
    });
  });

  describe('prepareAdminRouteUpdate (PUT /sessions/:id, Kế toán chi 24/12/2026)', () => {
    const storedSession = (
      overrides: Record<string, unknown> = {},
    ): Record<string, unknown> => ({
      classId: 'class-1',
      teacherId: 'teacher-1',
      allowanceAmount: 150_000,
      teacherOperatingDeductionRatePercent: 0,
      teacherPaymentStatus: SessionPaymentStatus.unpaid,
      coefficient: 1,
      date: new Date('2026-12-20T00:00:00.000Z'),
      startTime: new Date('1970-01-01T19:00:00.000Z'),
      endTime: new Date('1970-01-01T20:30:00.000Z'),
      notes: 'Ghi chú cũ',
      lessonContent: '<p>Bài 1</p>',
      homework: null,
      tutorial: null,
      recordingUrl: null,
      progressStatus: null,
      progressDone: null,
      progressRemaining: null,
      hasInClassTest: false,
      inClassTestContent: null,
      inClassTestTotal: null,
      homeworkDueAt: null,
      nextSessionPlan: null,
      hasRetest: false,
      retestContent: null,
      attendance: [
        {
          studentId: 'student-1',
          status: AttendanceStatus.present,
          notes: null,
          tuitionFee: 200_000,
          testCorrectCount: null,
          testComment: null,
          strengths: null,
          improvements: null,
          homeworkQuality: null,
          homeworkComment: null,
        },
      ],
      ...overrides,
    });
    const asStaff = (roles: StaffRole[], staffId = 'staff-acc') => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        roleType: UserRole.staff,
        staffInfo: { id: staffId, roles },
      });
    };
    const actor = { userId: 'user-acc', roleType: UserRole.staff } as never;

    it('Admin: payload đi nguyên, không tra buổi', async () => {
      const data = { id: 'session-1', allowanceAmount: 1, coefficient: 1 };
      await expect(
        service.prepareAdminRouteUpdate(
          data as never,
          {
            userId: 'user-admin',
            roleType: UserRole.admin,
          } as never,
        ),
      ).resolves.toEqual({ payload: data, isAdmin: true });
      expect(mockPrisma.session.findUnique).not.toHaveBeenCalled();
    });

    it('Kế toán chi đổi thanh toán + Dạy thử buổi gia sư khác → chỉ hai field đó đi tiếp', async () => {
      asStaff([StaffRole.accountant_expense]);
      mockPrisma.session.findUnique.mockResolvedValue(storedSession());

      await expect(
        service.prepareAdminRouteUpdate(
          {
            id: 'session-1',
            teacherPaymentStatus: SessionPaymentStatus.paid,
            coefficient: 0,
          } as never,
          actor,
        ),
      ).resolves.toEqual({
        payload: {
          id: 'session-1',
          teacherPaymentStatus: SessionPaymentStatus.paid,
          coefficient: 0,
        },
        isAdmin: false,
      });
      expect(accessService.resolveClassWorkAccess).not.toHaveBeenCalled();
    });

    it('Kế toán chi gửi lại nguyên form (field không đổi) vẫn lưu được, chỉ phần đổi đi tiếp', async () => {
      asStaff([StaffRole.accountant_expense]);
      mockPrisma.session.findUnique.mockResolvedValue(storedSession());

      await expect(
        service.prepareAdminRouteUpdate(
          {
            id: 'session-1',
            classId: 'class-1',
            teacherId: 'teacher-1',
            allowanceAmount: 150_000,
            includeTeacherOperatingDeduction: false,
            date: '2026-12-20',
            startTime: '19:00',
            endTime: '20:30:00',
            notes: 'Ghi chú cũ',
            lessonContent: '<p>Bài 1</p>',
            homework: '',
            coefficient: 1,
            teacherPaymentStatus: SessionPaymentStatus.deposit,
            attendance: [
              {
                studentId: 'student-1',
                status: AttendanceStatus.present,
                notes: null,
                tuitionFee: 200_000,
              },
            ],
          } as never,
          actor,
        ),
      ).resolves.toEqual({
        payload: {
          id: 'session-1',
          teacherPaymentStatus: SessionPaymentStatus.deposit,
        },
        isAdmin: false,
      });
    });

    it.each([
      ['trợ cấp buổi', { allowanceAmount: 90_000 }],
      ['gia sư', { teacherId: 'teacher-2' }],
      ['lớp', { classId: 'class-2' }],
      ['ngày học', { date: '2026-12-21' }],
      ['ghi chú', { notes: 'mới' }],
      ['khấu trừ vận hành', { includeTeacherOperatingDeduction: true }],
      [
        'điểm danh',
        {
          attendance: [
            { studentId: 'student-1', status: AttendanceStatus.absent },
          ],
        },
      ],
    ])('Kế toán chi thuần đổi %s → 403 kèm lý do', async (label, change) => {
      asStaff([StaffRole.accountant_expense]);
      mockPrisma.session.findUnique.mockResolvedValue(storedSession());
      accessService.resolveClassWorkAccess.mockRejectedValue(
        new ForbiddenException('not in class'),
      );

      const promise = service.prepareAdminRouteUpdate(
        { id: 'session-1', ...change } as never,
        actor,
      );
      await expect(promise).rejects.toBeInstanceOf(ForbiddenException);
      await expect(promise).rejects.toThrow(
        `Kế toán chi chỉ đổi được trạng thái thanh toán gia sư và Dạy thử của buổi học; không đổi được: ${label}.`,
      );
    });

    it.each([
      [
        'trạng thái thanh toán',
        { teacherPaymentStatus: SessionPaymentStatus.paid },
      ],
      ['Dạy thử', { coefficient: 0 }],
    ])(
      'Kế toán chi thuần đổi %s buổi do chính mình dạy → 403',
      async (_label, change) => {
        asStaff([StaffRole.accountant_expense], 'teacher-1');
        mockPrisma.session.findUnique.mockResolvedValue(storedSession());
        accessService.resolveClassWorkAccess.mockRejectedValue(
          new ForbiddenException('not in class'),
        );

        await expect(
          service.prepareAdminRouteUpdate(
            { id: 'session-1', ...change } as never,
            actor,
          ),
        ).rejects.toThrow(
          'Không được tự đổi trạng thái thanh toán hoặc Dạy thử của buổi do chính mình dạy.',
        );
      },
    );

    it('Kế toán chi kiêm gia sư buổi: tự bật Dạy thử buổi của mình được (#241), thanh toán thì không', async () => {
      mockPrisma.session.findUnique.mockResolvedValue(storedSession());
      accessService.resolveClassWorkAccess.mockResolvedValue(
        workAccess({ staffId: 'teacher-1', isClassTeacher: true }),
      );

      asStaff([StaffRole.accountant_expense, StaffRole.teacher], 'teacher-1');
      await expect(
        service.prepareAdminRouteUpdate(
          { id: 'session-1', coefficient: 0 } as never,
          actor,
        ),
      ).resolves.toEqual({
        payload: { id: 'session-1', coefficient: 0 },
        isAdmin: false,
      });

      asStaff([StaffRole.accountant_expense, StaffRole.teacher], 'teacher-1');
      await expect(
        service.prepareAdminRouteUpdate(
          {
            id: 'session-1',
            teacherPaymentStatus: SessionPaymentStatus.paid,
          } as never,
          actor,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('Kế toán chi kiêm Quản lý lớp: sửa nội dung + điểm danh được (hợp quyền), học phí điểm danh giữ số đã ghi', async () => {
      asStaff([StaffRole.accountant_expense, StaffRole.training], 'staff-acc');
      mockPrisma.session.findUnique.mockResolvedValue(storedSession());
      accessService.resolveClassWorkAccess.mockResolvedValue(
        workAccess({ staffId: 'staff-acc', isClassManager: true }),
      );

      const result = await service.prepareAdminRouteUpdate(
        {
          id: 'session-1',
          notes: 'Ghi chú mới',
          attendance: [
            { studentId: 'student-1', status: AttendanceStatus.absent },
          ],
        } as never,
        actor,
      );
      expect(result.isAdmin).toBe(false);
      expect(result.payload).toMatchObject({
        id: 'session-1',
        notes: 'Ghi chú mới',
        attendance: [
          {
            studentId: 'student-1',
            status: AttendanceStatus.absent,
            tuitionFee: 200_000,
          },
        ],
      });
      expect(result.payload).not.toHaveProperty('allowanceAmount');
    });

    it('Kế toán chi kiêm Quản lý lớp vẫn không đổi trợ cấp buổi / học phí điểm danh (chỉ Admin)', async () => {
      mockPrisma.session.findUnique.mockResolvedValue(storedSession());
      accessService.resolveClassWorkAccess.mockResolvedValue(
        workAccess({ staffId: 'staff-acc', isClassManager: true }),
      );

      asStaff([StaffRole.accountant_expense, StaffRole.training]);
      await expect(
        service.prepareAdminRouteUpdate(
          { id: 'session-1', allowanceAmount: 1 } as never,
          actor,
        ),
      ).rejects.toThrow('không đổi được: trợ cấp buổi.');

      asStaff([StaffRole.accountant_expense, StaffRole.training]);
      await expect(
        service.prepareAdminRouteUpdate(
          {
            id: 'session-1',
            attendance: [
              {
                studentId: 'student-1',
                status: AttendanceStatus.present,
                tuitionFee: 1,
              },
            ],
          } as never,
          actor,
        ),
      ).rejects.toThrow('không đổi được: học phí điểm danh.');
    });

    it('Kế toán chi không đổi Dạy thử của buổi đã thanh toán / ghi cọc → 400', async () => {
      asStaff([StaffRole.accountant_expense]);
      mockPrisma.session.findUnique.mockResolvedValue(
        storedSession({ teacherPaymentStatus: SessionPaymentStatus.deposit }),
      );

      await expect(
        service.prepareAdminRouteUpdate(
          { id: 'session-1', coefficient: 0 } as never,
          actor,
        ),
      ).rejects.toThrow(
        new BadRequestException(
          'Không thể đổi Dạy thử của buổi đã thanh toán hoặc ghi cọc.',
        ),
      );
    });

    it('Hệ số lẻ cũ gửi lại nguyên giá trị không tính là đổi', async () => {
      asStaff([StaffRole.accountant_expense]);
      mockPrisma.session.findUnique.mockResolvedValue(
        storedSession({ coefficient: '1.5' }),
      );

      await expect(
        service.prepareAdminRouteUpdate(
          { id: 'session-1', coefficient: 1.5 } as never,
          actor,
        ),
      ).resolves.toEqual({ payload: { id: 'session-1' }, isAdmin: false });
    });
  });

  describe('snapshot người chăm sóc khi sửa điểm danh', () => {
    const extraTx = () => {
      const upsert = jest.fn().mockResolvedValue({});
      Object.assign(mockPrisma, {
        attendance: {
          findMany: jest.fn().mockResolvedValue([]),
          upsert,
          deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
        class: { findUnique: jest.fn().mockResolvedValue(null) },
        classScheduleEntry: { findMany: jest.fn().mockResolvedValue([]) },
        customerCareService: {
          findMany: jest.fn().mockResolvedValue([
            { studentId: 'student-1', profitPercent: 0.2, staffId: 'care-new' },
            { studentId: 'student-2', profitPercent: 0.3, staffId: 'care-new' },
          ]),
        },
        studentClass: {
          findMany: jest.fn(
            ({ where }: { where: { studentId: { in: string[] } } }) =>
              Promise.resolve(
                where.studentId.in.map((studentId) => ({
                  studentId,
                  customStudentTuitionPerSession: 200000,
                  class: {
                    pricingMode: null,
                    studentTuitionPerSession: 200000,
                  },
                })),
              ),
          ),
        },
        walletTransactionsHistory: {
          createMany: jest.fn().mockResolvedValue({ count: 0 }),
          createManyAndReturn: jest.fn().mockResolvedValue([]),
        },
      });
      mockPrisma.session.findMany.mockResolvedValue([]);
      ledgerService.getAttendanceChargeAmount.mockReturnValue(0);
      snapshotService.getSessionAuditSnapshot.mockResolvedValue(null);
      return upsert;
    };

    it('giữ CSKH đã chụp của dòng cũ, chỉ chụp CSKH hiện hành cho dòng mới', async () => {
      const upsert = extraTx();
      const existingSession = {
        id: 'session-1',
        classId: 'class-1',
        teacherId: 'teacher-1',
        date: new Date('2026-03-15T00:00:00.000Z'),
        teacherPaymentStatus: SessionPaymentStatus.unpaid,
        class: { name: 'Toán 10A' },
        attendance: [
          {
            id: 'att-1',
            studentId: 'student-1',
            status: AttendanceStatus.excused,
            tuitionFee: 200000,
            customerCareStaffId: 'care-old',
            customerCareCoef: 0.1,
            customerCarePaymentStatus: 'pending',
            saleCsHeadStaffId: null,
            saleCsHeadPaymentStatus: null,
            transactionId: null,
          },
        ],
      };
      mockPrisma.session.findUnique.mockResolvedValue(existingSession);
      rosterService.assertAttendanceStudentsBelongToClass.mockResolvedValue(
        new Map([
          ['student-1', 200000],
          ['student-2', 200000],
        ]),
      );

      await service.updateSession({
        id: 'session-1',
        attendance: [
          {
            studentId: 'student-1',
            status: AttendanceStatus.excused,
            notes: 'Ốm',
          },
          {
            studentId: 'student-2',
            status: AttendanceStatus.excused,
            notes: 'Ốm',
          },
        ],
      });

      const byStudent = new Map(
        upsert.mock.calls.map(([args]) => [args.create.studentId, args]),
      );
      const oldRow = byStudent.get('student-1');
      expect(oldRow.update.customerCareStaffId).toBeUndefined();
      expect(oldRow.update.customerCareCoef).toBeUndefined();
      expect(oldRow.update.customerCarePaymentStatus).toBeUndefined();
      const newRow = byStudent.get('student-2');
      expect(newRow.create.customerCareStaffId).toBe('care-new');
    });

    it('giữ học phí đã ghi của HS đã rời lớp khi payload bỏ tuitionFee', async () => {
      const upsert = extraTx();
      // student-2 đã rời lớp sau buổi: không còn student_class active.
      (
        mockPrisma as unknown as {
          studentClass: { findMany: jest.Mock };
        }
      ).studentClass.findMany.mockResolvedValue([
        {
          studentId: 'student-1',
          customStudentTuitionPerSession: 200000,
          class: { pricingMode: null, studentTuitionPerSession: 200000 },
        },
      ]);
      const row = (id: string, studentId: string, tuitionFee: number) => ({
        id,
        studentId,
        status: AttendanceStatus.excused,
        tuitionFee,
        customerCareStaffId: null,
        customerCareCoef: null,
        customerCarePaymentStatus: null,
        saleCsHeadStaffId: null,
        saleCsHeadPaymentStatus: null,
        transactionId: null,
      });
      mockPrisma.session.findUnique.mockResolvedValue({
        id: 'session-1',
        classId: 'class-1',
        teacherId: 'teacher-1',
        date: new Date('2026-12-01T00:00:00.000Z'),
        teacherPaymentStatus: SessionPaymentStatus.unpaid,
        class: { name: 'ADVANCED 14' },
        attendance: [
          row('att-1', 'student-1', 200000),
          row('att-2', 'student-2', 183750),
        ],
      });

      await service.updateSession({
        id: 'session-1',
        attendance: [
          {
            studentId: 'student-1',
            status: AttendanceStatus.excused,
            notes: 'Ốm',
          },
          {
            studentId: 'student-2',
            status: AttendanceStatus.excused,
            notes: 'Ốm',
          },
        ],
      });

      const byStudent = new Map(
        upsert.mock.calls.map(([args]) => [args.create.studentId, args]),
      );
      expect(byStudent.get('student-2').create.tuitionFee).toBe(183750);
      expect(byStudent.get('student-1').create.tuitionFee).toBe(200000);
    });

    it('chụp lại CSKH khi dòng cũ đổi từ học thử (không tính phí) sang vắng có phép (tính phí)', async () => {
      const upsert = extraTx();
      mockPrisma.session.findUnique.mockResolvedValue({
        id: 'session-1',
        classId: 'class-1',
        teacherId: 'teacher-1',
        date: new Date('2026-03-15T00:00:00.000Z'),
        teacherPaymentStatus: SessionPaymentStatus.unpaid,
        class: { name: 'Toán 10A' },
        attendance: [
          {
            id: 'att-1',
            studentId: 'student-1',
            status: AttendanceStatus.trial,
            tuitionFee: null,
            customerCareStaffId: null,
            customerCareCoef: null,
            customerCarePaymentStatus: null,
            saleCsHeadStaffId: null,
            saleCsHeadPaymentStatus: null,
            transactionId: null,
          },
        ],
      });
      rosterService.assertAttendanceStudentsBelongToClass.mockResolvedValue(
        new Map([['student-1', 200000]]),
      );

      await service.updateSession({
        id: 'session-1',
        attendance: [
          {
            studentId: 'student-1',
            status: AttendanceStatus.excused,
            notes: 'Ốm',
          },
        ],
      });

      const [[args]] = upsert.mock.calls;
      expect(args.update.customerCareStaffId).toBe('care-new');
    });
  });

  describe('Trưởng ban Đào tạo chỉnh tay trợ cấp / Dạy thử / Học thử (14/11)', () => {
    const headUser = {
      roleType: UserRole.staff,
      staffInfo: { id: 'head-1', roles: [StaffRole.training_head] },
    };
    const baseSession = {
      id: 'session-1',
      classId: 'class-1',
      teacherId: 'teacher-1',
      snapshotNoAttendance: false,
      snapshotBlockCount: null,
      coefficient: 1,
      allowanceAmount: 100000,
      teacherPaymentStatus: SessionPaymentStatus.unpaid,
      attendance: [
        {
          studentId: 'st1',
          status: AttendanceStatus.present,
          notes: 'Ghi chú',
          tuitionFee: 200000,
          testCorrectCount: 8,
          testComment: null,
          strengths: 'Tốt',
          improvements: null,
          homeworkQuality: null,
          homeworkComment: null,
        },
        {
          studentId: 'st2',
          status: AttendanceStatus.trial,
          notes: null,
          tuitionFee: null,
          testCorrectCount: null,
          testComment: null,
          strengths: null,
          improvements: null,
          homeworkQuality: null,
          homeworkComment: null,
        },
      ],
    };

    it('sửa trợ cấp + Dạy thử, response ẩn học phí', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(headUser);
      mockPrisma.session.findUnique.mockResolvedValueOnce(baseSession);
      const updateSessionSpy = jest
        .spyOn(service, 'updateSession')
        .mockResolvedValue({
          id: 'session-1',
          allowanceAmount: 150000,
          coefficient: 0,
          tuitionFee: 400000,
        } as never);

      const result = (await service.updateSessionAsTrainingHead(
        'user-head',
        UserRole.staff,
        'session-1',
        { allowanceAmount: 150000, coefficient: 0 },
      )) as Record<string, unknown>;

      expect(updateSessionSpy).toHaveBeenCalledWith(
        {
          id: 'session-1',
          coefficient: 0,
          allowanceAmount: 150000,
          attendance: undefined,
        },
        undefined,
        { skipRequired: true },
      );
      expect(result.allowanceAmount).toBe(150000);
      expect(result).not.toHaveProperty('tuitionFee');
    });

    it('tick Học thử: gửi lại đủ học sinh, giữ ghi chú + nhận xét, học phí theo trạng thái mới', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(headUser);
      mockPrisma.session.findUnique.mockResolvedValueOnce(baseSession);
      rosterService.assertAttendanceStudentsBelongToClass.mockResolvedValue(
        new Map([
          ['st1', 180000],
          ['st2', 180000],
        ]),
      );
      const updateSessionSpy = jest
        .spyOn(service, 'updateSession')
        .mockResolvedValue({ id: 'session-1' } as never);

      await service.updateSessionAsTrainingHead(
        'user-head',
        UserRole.staff,
        'session-1',
        {
          attendance: [
            { studentId: 'st1', status: AttendanceStatus.trial },
            { studentId: 'st2', status: AttendanceStatus.present },
          ],
        },
      );

      const payload = updateSessionSpy.mock.calls[0][0];
      expect(payload).not.toHaveProperty('allowanceAmount');
      expect(payload).not.toHaveProperty('coefficient');
      expect(payload.attendance).toEqual([
        expect.objectContaining({
          studentId: 'st1',
          status: AttendanceStatus.trial,
          notes: 'Ghi chú',
          testCorrectCount: 8,
          strengths: 'Tốt',
          tuitionFee: null,
        }),
        expect.objectContaining({
          studentId: 'st2',
          status: AttendanceStatus.present,
          tuitionFee: 180000,
        }),
      ]);
    });

    it('chặn đổi có mặt → vắng', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(headUser);
      mockPrisma.session.findUnique.mockResolvedValueOnce(baseSession);
      const updateSessionSpy = jest.spyOn(service, 'updateSession');

      await expect(
        service.updateSessionAsTrainingHead(
          'user-head',
          UserRole.staff,
          'session-1',
          {
            attendance: [{ studentId: 'st1', status: AttendanceStatus.absent }],
          },
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(updateSessionSpy).not.toHaveBeenCalled();
    });

    // 01/01/2027 («Role trưởng tự chỉnh mức của mình»): bỏ chặn #265 cho
    // đường này — route chỉ mở cho Trưởng ban Đào tạo.
    it('Trưởng ban Đào tạo tự chỉnh trợ cấp buổi do chính mình dạy → được', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(headUser);
      mockPrisma.session.findUnique.mockResolvedValueOnce({
        ...baseSession,
        teacherId: 'head-1',
      });
      const updateSessionSpy = jest
        .spyOn(service, 'updateSession')
        .mockResolvedValue({ id: 'session-1' } as never);

      await service.updateSessionAsTrainingHead(
        'user-head',
        UserRole.staff,
        'session-1',
        { allowanceAmount: 999999 },
      );

      expect(updateSessionSpy).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'session-1', allowanceAmount: 999999 }),
        undefined,
        { skipRequired: true },
      );
    });

    it('chặn đổi trợ cấp buổi đã thanh toán', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(headUser);
      mockPrisma.session.findUnique.mockResolvedValueOnce({
        ...baseSession,
        teacherPaymentStatus: SessionPaymentStatus.paid,
      });

      await expect(
        service.updateSessionAsTrainingHead(
          'user-head',
          UserRole.staff,
          'session-1',
          {
            allowanceAmount: 120000,
          },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('Quản lý lớp thường (không phải Trưởng ban) bị 403', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        roleType: UserRole.staff,
        staffInfo: { id: 'tm-1', roles: [StaffRole.training] },
      });

      await expect(
        service.updateSessionAsTrainingHead(
          'user-tm',
          UserRole.staff,
          'session-1',
          {
            allowanceAmount: 120000,
          },
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockPrisma.session.findUnique).not.toHaveBeenCalled();
    });

    it('không có thay đổi → 400', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(headUser);
      mockPrisma.session.findUnique.mockResolvedValueOnce(baseSession);

      await expect(
        service.updateSessionAsTrainingHead(
          'user-head',
          UserRole.staff,
          'session-1',
          {
            allowanceAmount: 100000,
            coefficient: 1,
            attendance: [{ studentId: 'st2', status: AttendanceStatus.trial }],
          },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
