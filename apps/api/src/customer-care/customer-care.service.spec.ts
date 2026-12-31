jest.mock('src/prisma/prisma.service', () => ({
  PrismaService: class PrismaServiceMock {},
}));

jest.mock('src/payroll/deduction-rates', () => ({
  resolveTaxDeductionRate: jest.fn().mockResolvedValue(10),
}));

import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  PaymentStatus,
  StaffRole,
  StudentStatus,
  UserRole,
  WalletTransactionType,
  WalletWithdrawKind,
} from 'generated/enums';
import { CustomerCareService } from './customer-care.service';

describe('CustomerCareService', () => {
  const mockPrisma = {
    staffInfo: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    customerCareService: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    walletTransactionsHistory: {
      groupBy: jest.fn(),
      count: jest.fn(),
      findMany: jest.fn(),
      aggregate: jest.fn(),
    },
    attendance: {
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
    $queryRaw: jest.fn(),
    user: { findUnique: jest.fn().mockResolvedValue(null) },
    $transaction: jest.fn(),
  };

  let service: CustomerCareService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (callback: (tx: typeof mockPrisma) => unknown) =>
        callback(mockPrisma),
    );
    mockPrisma.attendance.findMany.mockResolvedValue([]);
    mockPrisma.attendance.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.customerCareService.count.mockResolvedValue(0);
    mockPrisma.customerCareService.findMany.mockResolvedValue([]);
    mockPrisma.walletTransactionsHistory.groupBy.mockResolvedValue([]);
    mockPrisma.walletTransactionsHistory.count.mockResolvedValue(0);
    mockPrisma.walletTransactionsHistory.aggregate.mockResolvedValue({
      _sum: { amount: 0 },
    });
    mockPrisma.walletTransactionsHistory.findMany.mockResolvedValue([]);
    service = new CustomerCareService(mockPrisma as never);
  });

  it('returns paginated students with 21-day top-up totals', async () => {
    mockPrisma.staffInfo.findUnique.mockResolvedValue({ id: 'staff-1' });
    mockPrisma.customerCareService.count
      .mockResolvedValueOnce(12)
      .mockResolvedValueOnce(15);
    mockPrisma.customerCareService.findMany.mockResolvedValue([
      {
        student: {
          id: 'student-1',
          fullName: 'Nguyen An',
          accountBalance: -120_000,
          province: 'Ha Noi',
          status: StudentStatus.active,
          studentClasses: [
            { class: { id: 'class-1', name: 'Toan 8A' } },
            { class: { id: 'class-2', name: 'Ly 8A' } },
          ],
        },
      },
    ]);
    // Tổng nạp ròng: topup 599k − rút sửa lỗi 100k = 499k.
    mockPrisma.walletTransactionsHistory.groupBy.mockResolvedValue([
      {
        studentId: 'student-1',
        type: WalletTransactionType.topup,
        _sum: { amount: 599_000 },
      },
      {
        studentId: 'student-1',
        type: WalletTransactionType.loan,
        _sum: { amount: 100_000 },
      },
    ]);

    const result = await service.getStudentsByStaffId(
      'admin-user',
      UserRole.admin,
      'staff-1',
      { page: 2, limit: 10 },
    );

    expect(mockPrisma.customerCareService.count).toHaveBeenCalledWith({
      where: {
        staffId: 'staff-1',
        student: { status: StudentStatus.active },
      },
    });
    // assignedTotal: mọi học sinh đang gán (kể cả đã nghỉ) — số bị gỡ khi tắt role CSKH.
    expect(mockPrisma.customerCareService.count).toHaveBeenCalledWith({
      where: { staffId: 'staff-1' },
    });
    expect(mockPrisma.customerCareService.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          staffId: 'staff-1',
          student: { status: StudentStatus.active },
        },
        skip: 10,
        take: 10,
      }),
    );
    expect(mockPrisma.walletTransactionsHistory.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ['studentId', 'type'],
        where: expect.objectContaining({
          studentId: { in: ['student-1'] },
          OR: [
            { type: WalletTransactionType.topup },
            {
              type: WalletTransactionType.loan,
              withdrawKind: WalletWithdrawKind.correction,
            },
          ],
        }),
        _sum: { amount: true },
      }),
    );
    expect(result).toEqual({
      data: [
        {
          id: 'student-1',
          fullName: 'Nguyen An',
          accountBalance: -120_000,
          province: 'Ha Noi',
          status: StudentStatus.active,
          profitPercent: null,
          classes: [
            { id: 'class-1', name: 'Toan 8A' },
            { id: 'class-2', name: 'Ly 8A' },
          ],
          recentTopUpTotalLast21Days: 499_000,
          recentTopUpMeetsThreshold: true,
        },
      ],
      meta: { total: 12, page: 2, limit: 10, assignedTotal: 15 },
    });
  });

  it('returns commission aggregates from SQL rows with numeric totals', async () => {
    mockPrisma.staffInfo.findUnique.mockResolvedValue({ id: 'staff-1' });
    mockPrisma.$queryRaw.mockResolvedValue([
      {
        studentId: 'student-1',
        fullName: 'Nguyen An',
        totalCommission: '12345',
        pendingCommission: '5000',
        paidCommission: '7345',
      },
      {
        studentId: 'student-2',
        fullName: '',
        totalCommission: 67890n,
        pendingCommission: 67890n,
        paidCommission: 0,
      },
    ]);

    const result = await service.getCommissionsByStaffId(
      'admin-user',
      UserRole.admin,
      'staff-1',
      { days: 7 },
    );

    expect(mockPrisma.staffInfo.findUnique).toHaveBeenCalledWith({
      where: { id: 'staff-1' },
      select: { id: true },
    });
    expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(mockPrisma.attendance.findMany).not.toHaveBeenCalled();
    expect(result).toEqual([
      {
        studentId: 'student-1',
        fullName: 'Nguyen An',
        totalCommission: 12345,
        pendingCommission: 5000,
        paidCommission: 7345,
      },
      {
        studentId: 'student-2',
        fullName: '',
        totalCommission: 67890,
        pendingCommission: 67890,
        paidCommission: 0,
      },
    ]);
  });

  it('does not aggregate commissions when the requested staff does not exist', async () => {
    mockPrisma.staffInfo.findUnique.mockResolvedValue(null);

    await expect(
      service.getCommissionsByStaffId(
        'admin-user',
        UserRole.admin,
        'missing-staff',
      ),
    ).rejects.toThrow(new NotFoundException('Staff not found'));

    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
    expect(mockPrisma.attendance.findMany).not.toHaveBeenCalled();
  });

  it('returns paginated top-up history for students assigned to the customer-care staff', async () => {
    const createdAt = new Date('2026-05-15T03:30:00.000Z');
    const date = new Date('2026-05-15T00:00:00.000Z');
    mockPrisma.staffInfo.findUnique.mockResolvedValue({ id: 'staff-1' });
    mockPrisma.walletTransactionsHistory.count.mockResolvedValue(11);
    // Tổng nạp ròng = 4.800.000 topup − 300.000 rút sửa lỗi.
    mockPrisma.walletTransactionsHistory.groupBy.mockResolvedValue([
      { type: WalletTransactionType.topup, _sum: { amount: 4_800_000 } },
      { type: WalletTransactionType.loan, _sum: { amount: 300_000 } },
    ]);
    mockPrisma.walletTransactionsHistory.findMany.mockResolvedValue([
      {
        id: 'correction-1',
        studentId: 'student-1',
        type: WalletTransactionType.loan,
        amount: 300_000,
        note: 'Điều chỉnh giảm số dư thủ công. Loại: Sửa lỗi thao tác',
        date,
        createdAt,
        student: {
          id: 'student-1',
          fullName: 'Nguyen An',
        },
      },
      {
        id: 'topup-1',
        studentId: 'student-1',
        type: WalletTransactionType.topup,
        amount: 500_000,
        note: 'NAPVI student-1 class-1',
        date,
        createdAt,
        student: {
          id: 'student-1',
          fullName: 'Nguyen An',
        },
      },
    ]);

    const result = await service.getTopUpHistoryByStaffId(
      'admin-user',
      UserRole.admin,
      'staff-1',
      { page: 2, limit: 10 },
    );

    const expectedWhere = {
      OR: [
        { type: WalletTransactionType.topup },
        {
          type: WalletTransactionType.loan,
          withdrawKind: WalletWithdrawKind.correction,
        },
      ],
      student: {
        customerCareServices: {
          staffId: 'staff-1',
        },
      },
    };
    expect(mockPrisma.walletTransactionsHistory.count).toHaveBeenCalledWith({
      where: expectedWhere,
    });
    expect(mockPrisma.walletTransactionsHistory.groupBy).toHaveBeenCalledWith({
      by: ['type'],
      where: expectedWhere,
      _sum: { amount: true },
    });
    expect(mockPrisma.walletTransactionsHistory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expectedWhere,
        skip: 10,
        take: 10,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
    expect(result).toEqual({
      data: [
        {
          id: 'correction-1',
          studentId: 'student-1',
          studentName: 'Nguyen An',
          amount: -300_000,
          note: 'Điều chỉnh giảm số dư thủ công. Loại: Sửa lỗi thao tác',
          date: date.toISOString(),
          createdAt: createdAt.toISOString(),
        },
        {
          id: 'topup-1',
          studentId: 'student-1',
          studentName: 'Nguyen An',
          amount: 500_000,
          note: 'NAPVI student-1 class-1',
          date: date.toISOString(),
          createdAt: createdAt.toISOString(),
        },
      ],
      meta: { total: 11, page: 2, limit: 10, totalAmount: 4_500_000 },
    });
  });

  it('returns hybrid commission summary when month is provided', async () => {
    mockPrisma.staffInfo.findUnique.mockResolvedValue({ id: 'staff-1' });
    mockPrisma.$queryRaw.mockResolvedValue([
      {
        studentId: 'student-1',
        fullName: 'Nguyen An',
        monthCommission: '12000',
        pendingCommission: '5000',
        paidCommission: '7000',
        totalCommission: 0,
      },
    ]);

    const result = await service.getCommissionsByStaffId(
      'admin-user',
      UserRole.admin,
      'staff-1',
      { month: '2026-05' },
    );

    expect(result).toEqual({
      data: [
        {
          studentId: 'student-1',
          fullName: 'Nguyen An',
          totalCommission: 12000,
          monthCommission: 12000,
          pendingCommission: 5000,
          paidCommission: 7000,
        },
      ],
      summary: {
        studentCount: 1,
        totalPending: 5000,
        totalMonthCommission: 12000,
      },
      amountsVisible: true,
    });
  });

  describe('commission amounts visibility (#270)', () => {
    const commissionRow = {
      studentId: 'student-1',
      fullName: 'Nguyen An',
      monthCommission: '12000',
      pendingCommission: '5000',
      paidCommission: '7000',
      totalCommission: 0,
    };

    function mockViewer(staffId: string, roles: StaffRole[]) {
      mockPrisma.staffInfo.findFirst.mockResolvedValue({ id: staffId, roles });
      mockPrisma.user.findUnique.mockResolvedValue({
        roleType: UserRole.staff,
        staffInfo: { id: staffId, roles },
      });
      mockPrisma.staffInfo.findUnique.mockResolvedValue({ id: 'staff-1' });
      mockPrisma.$queryRaw.mockResolvedValue([commissionRow]);
    }

    afterEach(() => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
    });

    it.each([
      ['Trưởng phòng Sale & CSKH', [StaffRole.sale_customer_care_head]],
      [
        'Sale head kiêm Kế toán thu',
        [StaffRole.sale_customer_care_head, StaffRole.accountant_income],
      ],
    ])('hides commission amounts from %s', async (_label, roles) => {
      mockViewer('viewer-staff', roles);

      const result = await service.getCommissionsByStaffId(
        'viewer-user',
        UserRole.staff,
        'staff-1',
        { month: '2026-05' },
      );

      expect(result).toEqual({
        data: [
          {
            studentId: 'student-1',
            fullName: 'Nguyen An',
            totalCommission: null,
            monthCommission: null,
            pendingCommission: null,
            paidCommission: null,
          },
        ],
        summary: {
          studentCount: 1,
          totalPending: null,
          totalMonthCommission: null,
        },
        amountsVisible: false,
      });
    });

    it.each([
      ['Kế toán chi', 'viewer-staff', [StaffRole.accountant_expense]],
      [
        'Sale head kiêm Kế toán chi',
        'viewer-staff',
        [StaffRole.sale_customer_care_head, StaffRole.accountant_expense],
      ],
      ['chính CSKH đó', 'staff-1', [StaffRole.customer_care]],
    ])('shows commission amounts to %s', async (_label, staffId, roles) => {
      mockViewer(staffId, roles);

      const result = await service.getCommissionsByStaffId(
        'viewer-user',
        UserRole.staff,
        'staff-1',
        { month: '2026-05' },
      );

      expect(result).toEqual(
        expect.objectContaining({
          amountsVisible: true,
          summary: {
            studentCount: 1,
            totalPending: 5000,
            totalMonthCommission: 12000,
          },
        }),
      );
    });

    describe('24/12: Kế toán thu không xem màn CSKH của nhân sự', () => {
      const screens: Array<
        [string, (svc: CustomerCareService) => Promise<unknown>]
      > = [
        [
          'học sinh',
          (svc) =>
            svc.getStudentsByStaffId(
              'viewer-user',
              UserRole.staff,
              'staff-1',
              {},
            ),
        ],
        [
          'tổng hợp',
          (svc) =>
            svc.getStudentSummaryByStaffId(
              'viewer-user',
              UserRole.staff,
              'staff-1',
            ),
        ],
        [
          'lịch sử nạp',
          (svc) =>
            svc.getTopUpHistoryByStaffId(
              'viewer-user',
              UserRole.staff,
              'staff-1',
            ),
        ],
        [
          'hoa hồng',
          (svc) =>
            svc.getCommissionsByStaffId(
              'viewer-user',
              UserRole.staff,
              'staff-1',
              { month: '2026-05' },
            ),
        ],
        [
          'hoa hồng từng buổi',
          (svc) =>
            svc.getSessionCommissionsByStudent(
              'viewer-user',
              UserRole.staff,
              'staff-1',
              'student-1',
              { month: '2026-12' },
            ),
        ],
      ];

      it.each(screens)(
        'Kế toán thu thuần bị 403 ở màn %s',
        async (_label, call) => {
          mockViewer('viewer-staff', [StaffRole.accountant_income]);

          await expect(call(service)).rejects.toThrow(
            'Kế toán thu đối soát theo học sinh/ví, không xem màn CSKH của nhân sự.',
          );
        },
      );

      it.each(screens)(
        'CSKH kiêm Kế toán thu xem CSKH khác ở màn %s → 403 (chỉ của chính mình)',
        async (_label, call) => {
          mockViewer('viewer-staff', [
            StaffRole.customer_care,
            StaffRole.accountant_income,
          ]);

          await expect(call(service)).rejects.toThrow(
            'Nhân sự CSKH chỉ được xem dữ liệu của chính mình.',
          );
        },
      );
    });

    it('rejects Kế toán chi on the student list screen (not income)', async () => {
      mockViewer('viewer-staff', [StaffRole.accountant_expense]);

      await expect(
        service.getStudentsByStaffId(
          'viewer-user',
          UserRole.staff,
          'staff-1',
          {},
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    const sessionAttendanceRow = {
      id: 'att-1',
      tuitionFee: 200_000,
      payrollBasisTuitionFee: null,
      customerCareCoef: 0.1,
      customerCarePaymentStatus: PaymentStatus.pending,
      session: {
        id: 'session-1',
        date: new Date('2026-12-05T00:00:00.000Z'),
        class: { name: 'Lớp A' },
      },
    };

    it.each([
      ['Trưởng phòng Sale & CSKH', [StaffRole.sale_customer_care_head]],
    ])(
      '24/12: hoa hồng từng buổi (có month) che số tiền với %s',
      async (_label, roles) => {
        mockViewer('viewer-staff', roles);
        mockPrisma.attendance.findMany.mockResolvedValue([
          sessionAttendanceRow,
        ]);

        const result = await service.getSessionCommissionsByStudent(
          'viewer-user',
          UserRole.staff,
          'staff-1',
          'student-1',
          { month: '2026-12' },
        );

        expect(result).toEqual([
          expect.objectContaining({
            attendanceId: 'att-1',
            customerCareCoef: 0.1,
            commission: null,
          }),
        ]);
      },
    );

    it.each([
      ['Kế toán chi', 'viewer-staff', [StaffRole.accountant_expense]],
      ['chính CSKH đó', 'staff-1', [StaffRole.customer_care]],
    ])(
      '24/12: hoa hồng từng buổi (có month) hiện số tiền với %s',
      async (_label, staffId, roles) => {
        mockViewer(staffId, roles);
        mockPrisma.attendance.findMany.mockResolvedValue([
          sessionAttendanceRow,
        ]);

        const result = await service.getSessionCommissionsByStudent(
          'viewer-user',
          UserRole.staff,
          'staff-1',
          'student-1',
          { month: '2026-12' },
        );

        expect(result).toEqual([
          expect.objectContaining({
            attendanceId: 'att-1',
            commission: 20_000,
          }),
        ]);
      },
    );

    it.each([
      [
        'Kế toán chi',
        'viewer-staff',
        [StaffRole.accountant_expense],
        { month: '2026-12' },
        null,
        20_000,
      ],
      [
        'Kế toán chi (không month)',
        'viewer-staff',
        [StaffRole.accountant_expense],
        {},
        null,
        20_000,
      ],
      [
        'Trưởng phòng Sale & CSKH',
        'viewer-staff',
        [StaffRole.sale_customer_care_head],
        { month: '2026-12' },
        200_000,
        null,
      ],
      [
        'chính CSKH đó',
        'staff-1',
        [StaffRole.customer_care],
        { month: '2026-12' },
        200_000,
        20_000,
      ],
      [
        'Kế toán chi kiêm Trưởng phòng (hợp quyền)',
        'viewer-staff',
        [StaffRole.accountant_expense, StaffRole.sale_customer_care_head],
        { month: '2026-12' },
        200_000,
        20_000,
      ],
      [
        'staff mang role admin',
        'viewer-staff',
        [StaffRole.admin],
        {},
        200_000,
        20_000,
      ],
    ])(
      '24/12: học phí hoa hồng từng buổi với %s',
      async (_label, staffId, roles, query, tuitionFee, commission) => {
        mockViewer(staffId, roles);
        mockPrisma.attendance.findMany.mockResolvedValue([
          sessionAttendanceRow,
        ]);

        const result = await service.getSessionCommissionsByStudent(
          'viewer-user',
          UserRole.staff,
          'staff-1',
          'student-1',
          query,
        );

        expect(result).toEqual([
          expect.objectContaining({
            attendanceId: 'att-1',
            customerCareCoef: 0.1,
            tuitionFee,
            commission,
          }),
        ]);
      },
    );

    it('24/12: staff mang role admin mở được màn CSKH của nhân sự khác', async () => {
      mockViewer('viewer-staff', [StaffRole.admin]);

      await expect(
        service.getStudentsByStaffId(
          'viewer-user',
          UserRole.staff,
          'staff-1',
          {},
        ),
      ).resolves.toBeDefined();
    });
  });

  it('body bulk thiếu mảng id trả 400, không crash 500', async () => {
    await expect(
      service.bulkUpdateCommissionPaymentStatus(
        'admin-user',
        UserRole.admin,
        'staff-1',
        undefined as unknown as string[],
        PaymentStatus.paid,
      ),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.bulkUpdateProfitPercent(
        'admin-user',
        UserRole.admin,
        'staff-1',
        undefined as unknown as string[],
        0.1,
      ),
    ).rejects.toThrow(BadRequestException);

    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  describe('01/01/2027: Trưởng phòng kiêm CSKH tự chỉnh % của mình', () => {
    const headSelf = {
      id: 'staff-head-1',
      roles: [StaffRole.sale_customer_care_head, StaffRole.customer_care],
    };
    beforeEach(() => {
      mockPrisma.staffInfo.findFirst.mockResolvedValue(headSelf);
      mockPrisma.user.findUnique.mockResolvedValue({
        roleType: UserRole.staff,
        staffInfo: headSelf,
      });
    });

    it('% hàng loạt trên học sinh của chính mình: qua luật 1 (lỗi tiếp theo là 400 body)', async () => {
      await expect(
        service.bulkUpdateProfitPercent(
          'head-user',
          UserRole.staff,
          headSelf.id,
          undefined as unknown as string[],
          0.3,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('trạng thái thanh toán hoa hồng của chính mình vẫn chặn', async () => {
      await expect(
        service.bulkUpdateCommissionPaymentStatus(
          'head-user',
          UserRole.staff,
          headSelf.id,
          ['attendance-1'],
          PaymentStatus.paid,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });
  });

  it('rejects bulk payment updates for customer-care-only staff', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'staff-1',
      roles: [StaffRole.customer_care],
    });

    await expect(
      service.bulkUpdateCommissionPaymentStatus(
        'staff-user',
        UserRole.staff,
        'staff-1',
        ['attendance-1'],
        PaymentStatus.paid,
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects bulk payment updates for assistant staff (#267)', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'assistant-staff',
      roles: [StaffRole.sale_customer_care_head],
    });

    await expect(
      service.bulkUpdateCommissionPaymentStatus(
        'assistant-user',
        UserRole.staff,
        'staff-1',
        ['attendance-1'],
        PaymentStatus.paid,
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects bulk payment updates for accountant_income staff (#270)', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'accountant-staff',
      roles: [StaffRole.accountant_income],
    });
    mockPrisma.staffInfo.findUnique.mockResolvedValue({ id: 'staff-1' });
    mockPrisma.attendance.findMany.mockResolvedValue([
      { id: 'attendance-1', customerCarePaymentStatus: PaymentStatus.pending },
    ]);
    mockPrisma.attendance.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      service.bulkUpdateCommissionPaymentStatus(
        'accountant-user',
        UserRole.staff,
        'staff-1',
        ['attendance-1'],
        PaymentStatus.paid,
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(mockPrisma.attendance.updateMany).not.toHaveBeenCalled();
  });

  it('allows bulk payment updates for accountant_expense staff (#270)', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'accountant-staff',
      roles: [StaffRole.accountant_expense],
    });
    mockPrisma.staffInfo.findUnique.mockResolvedValue({ id: 'staff-1' });
    mockPrisma.attendance.findMany.mockResolvedValue([
      { id: 'attendance-1', customerCarePaymentStatus: PaymentStatus.pending },
    ]);
    mockPrisma.attendance.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      service.bulkUpdateCommissionPaymentStatus(
        'accountant-user',
        UserRole.staff,
        'staff-1',
        ['attendance-1'],
        PaymentStatus.paid,
      ),
    ).resolves.toEqual(expect.objectContaining({ staffId: 'staff-1' }));
  });

  it('bulk updates only customer-care attendances that change status', async () => {
    mockPrisma.staffInfo.findUnique.mockResolvedValue({ id: 'staff-1' });
    mockPrisma.attendance.findMany.mockResolvedValue([
      {
        id: 'attendance-1',
        customerCarePaymentStatus: PaymentStatus.pending,
      },
      {
        id: 'attendance-2',
        customerCarePaymentStatus: PaymentStatus.paid,
      },
    ]);
    mockPrisma.attendance.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.bulkUpdateCommissionPaymentStatus(
      'admin-user',
      UserRole.admin,
      'staff-1',
      ['attendance-1', 'attendance-2'],
      PaymentStatus.paid,
    );

    expect(mockPrisma.attendance.findMany).toHaveBeenCalledWith({
      where: {
        id: { in: ['attendance-1', 'attendance-2'] },
        customerCareStaffId: 'staff-1',
      },
      select: {
        id: true,
        customerCarePaymentStatus: true,
      },
    });
    expect(mockPrisma.attendance.updateMany).toHaveBeenCalledWith({
      where: {
        id: { in: ['attendance-1'] },
      },
      data: {
        customerCarePaymentStatus: PaymentStatus.paid,
        customerCareTaxDeductionRatePercent: 10,
      },
    });
    expect(result).toEqual({
      staffId: 'staff-1',
      requestedCount: 2,
      updatedCount: 1,
    });
  });

  describe('missing drop-out reasons', () => {
    it('lists assigned students who dropped out since 2026-09-01 missing a reason', async () => {
      mockPrisma.staffInfo.findFirst.mockResolvedValue({
        id: 'staff-1',
        roles: [StaffRole.customer_care],
      });
      mockPrisma.customerCareService.findMany.mockResolvedValue([
        {
          student: {
            id: 'student-1',
            fullName: 'Hoc Sinh A',
            dropOutDate: new Date('2026-09-15T00:00:00.000Z'),
            dropOutReason: null,
          },
        },
      ]);

      const result = await service.getMyMissingDropOutReasons('user-1');

      expect(result).toEqual({
        since: '2026-09-01',
        items: [
          {
            studentId: 'student-1',
            fullName: 'Hoc Sinh A',
            dropOutDate: '2026-09-15',
            dropOutReason: null,
          },
        ],
      });
      expect(mockPrisma.customerCareService.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            staffId: 'staff-1',
            student: {
              status: StudentStatus.inactive,
              dropOutDate: { gte: new Date('2026-09-01T00:00:00.000Z') },
              dropOutReason: null,
            },
          },
        }),
      );
    });

    it('returns an empty list for staff without the customer_care role', async () => {
      mockPrisma.staffInfo.findFirst.mockResolvedValue({
        id: 'staff-2',
        roles: [StaffRole.teacher],
      });

      const result = await service.getMyMissingDropOutReasons('user-2');

      expect(result).toEqual({ since: '2026-09-01', items: [] });
      expect(mockPrisma.customerCareService.findMany).not.toHaveBeenCalled();
    });

    it('returns an empty list for users without a staff profile', async () => {
      mockPrisma.staffInfo.findFirst.mockResolvedValue(null);

      const result = await service.getMyMissingDropOutReasons('admin-user');

      expect(result.items).toEqual([]);
      expect(mockPrisma.customerCareService.findMany).not.toHaveBeenCalled();
    });
  });
});
