import {
  ForbiddenException,
  NotFoundException,
  RequestMethod,
} from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { PaymentStatus, UserRole } from 'generated/enums';
import {
  INACTIVE_STAFF_ACCESS_KEY,
  type InactiveStaffAccessPolicy,
} from 'src/auth/decorators/inactive-staff-access.decorator';
import { UserProfileController } from './user-profile.controller';

describe('UserProfileController', () => {
  const userService = {
    getLinkedStudentId: jest.fn(),
    getLinkedStaffId: jest.fn(),
  };
  const bonusService = {
    getBonusOwnershipById: jest.fn(),
    deleteBonus: jest.fn(),
    updateBonus: jest.fn(),
  };
  const studentService = {
    createStudentSePayTopUpOrder: jest.fn(),
    getStudentSePayStaticQr: jest.fn(),
  };
  const contentService = {
    getLessonQuizzesForStudent: jest.fn(),
    submitQuizAnswers: jest.fn(),
    getQuizAnswers: jest.fn(),
    getAssignedLessonForStudent: jest.fn(),
  };

  let controller: UserProfileController;

  beforeEach(() => {
    jest.resetAllMocks();
    controller = new UserProfileController(
      userService as never,
      {} as never,
      bonusService as never,
      {} as never,
      {} as never,
      {} as never,
      studentService as never,
      {} as never,
      {} as never,
      contentService as never,
      {} as never,
    );
  });

  it('delegates current-student SePay top-up order creation to StudentService with actor metadata', async () => {
    userService.getLinkedStudentId.mockResolvedValue('student-1');
    studentService.createStudentSePayTopUpOrder.mockResolvedValue({
      id: 'order-row-1',
      amount: 500000,
      amountRequested: 500000,
      amountReceived: null,
      status: 'pending',
      transferNote: 'NAPVI ABC123',
      parentEmail: 'parent@example.com',
      orderCode: 'ABC123',
      qrCode: 'data:image/png;base64,abc',
      qrCodeUrl: null,
      orderId: null,
      vaNumber: null,
      vaHolderName: null,
      bankName: 'MBBank',
      accountNumber: '1234567890',
      accountHolderName: 'UNICORNS EDU',
      expiredAt: null,
      createdAt: '2026-05-11T09:15:00.000Z',
      updatedAt: '2026-05-11T09:15:00.000Z',
    });

    await expect(
      controller.createMyStudentSePayTopUpOrder(
        {
          id: 'user-1',
          email: 'student@example.com',
          accountHandle: 'student',
          roleType: UserRole.student,
        },
        { amount: 500000 },
      ),
    ).resolves.toMatchObject({
      id: 'order-row-1',
      amount: 500000,
      orderCode: 'ABC123',
    });

    expect(userService.getLinkedStudentId).toHaveBeenCalledWith('user-1');
    expect(studentService.createStudentSePayTopUpOrder).toHaveBeenCalledWith(
      'student-1',
      { amount: 500000 },
      {
        userId: 'user-1',
        userEmail: 'student@example.com',
        roleType: UserRole.student,
      },
    );
  });

  it('delegates current-student static SePay QR lookup to StudentService with actor metadata', async () => {
    userService.getLinkedStudentId.mockResolvedValue('student-1');
    studentService.getStudentSePayStaticQr.mockResolvedValue({
      studentId: 'student-1',
      classIds: ['class-1'],
      transferNote: 'NAPVI student-1 class-1',
      qrCodeUrl: 'https://img.vietqr.io/image/970422-123-compact2.png',
      bankName: 'MBBank',
      accountNumber: '123',
      accountHolderName: 'UNICORNS EDU',
    });

    await expect(
      controller.getMyStudentSePayStaticQr({
        id: 'user-1',
        email: 'student@example.com',
        accountHandle: 'student',
        roleType: UserRole.student,
      }),
    ).resolves.toMatchObject({
      studentId: 'student-1',
      classIds: ['class-1'],
      transferNote: 'NAPVI student-1 class-1',
      qrCodeUrl: 'https://img.vietqr.io/image/970422-123-compact2.png',
    });

    expect(userService.getLinkedStudentId).toHaveBeenCalledWith('user-1');
    expect(studentService.getStudentSePayStaticQr).toHaveBeenCalledWith(
      'student-1',
      {
        userId: 'user-1',
        userEmail: 'student@example.com',
        roleType: UserRole.student,
      },
    );
  });

  it('deletes a bonus that belongs to the current linked staff profile', async () => {
    userService.getLinkedStaffId.mockResolvedValue('staff-1');
    bonusService.getBonusOwnershipById.mockResolvedValue({
      staffId: 'staff-1',
      status: PaymentStatus.pending,
    });
    bonusService.deleteBonus.mockResolvedValue({ id: 'bonus-1' });

    await expect(
      controller.deleteMyStaffBonus(
        {
          id: 'user-1',
          email: 'staff@example.com',
          accountHandle: 'staff',
          roleType: UserRole.staff,
        },
        'bonus-1',
      ),
    ).resolves.toEqual({ id: 'bonus-1' });

    expect(userService.getLinkedStaffId).toHaveBeenCalledWith('user-1');
    expect(bonusService.getBonusOwnershipById).toHaveBeenCalledWith('bonus-1');
    expect(bonusService.deleteBonus).toHaveBeenCalledWith(
      'bonus-1',
      {
        userId: 'user-1',
        userEmail: 'staff@example.com',
        roleType: UserRole.staff,
      },
      { allowSelf: true },
    );
  });

  it('does not delete another staff profile bonus from self-service', async () => {
    userService.getLinkedStaffId.mockResolvedValue('staff-1');
    bonusService.getBonusOwnershipById.mockResolvedValue({
      staffId: 'staff-2',
      status: PaymentStatus.pending,
    });

    await expect(
      controller.deleteMyStaffBonus(
        {
          id: 'user-1',
          email: 'staff@example.com',
          accountHandle: 'staff',
          roleType: UserRole.staff,
        },
        'bonus-1',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(bonusService.deleteBonus).not.toHaveBeenCalled();
  });
  const staffUser = {
    id: 'user-1',
    email: 'staff@example.com',
    accountHandle: 'staff',
    roleType: UserRole.staff,
  };

  it('chặn tự xoá khoản thưởng đã thanh toán (Luật 1)', async () => {
    userService.getLinkedStaffId.mockResolvedValue('staff-1');
    bonusService.getBonusOwnershipById.mockResolvedValue({
      staffId: 'staff-1',
      status: PaymentStatus.paid,
    });

    await expect(
      controller.deleteMyStaffBonus(staffUser, 'bonus-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(bonusService.deleteBonus).not.toHaveBeenCalled();
  });

  it('chặn tự sửa khoản thưởng đã thanh toán (Luật 1)', async () => {
    userService.getLinkedStaffId.mockResolvedValue('staff-1');
    bonusService.getBonusOwnershipById.mockResolvedValue({
      staffId: 'staff-1',
      status: PaymentStatus.paid,
    });

    await expect(
      controller.updateMyStaffBonus(staffUser, {
        id: 'bonus-1',
        amount: 999999,
      } as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(bonusService.updateBonus).not.toHaveBeenCalled();
  });

  it('vẫn cho tự sửa khoản thưởng chờ thanh toán', async () => {
    userService.getLinkedStaffId.mockResolvedValue('staff-1');
    bonusService.getBonusOwnershipById.mockResolvedValue({
      staffId: 'staff-1',
      status: PaymentStatus.pending,
    });
    bonusService.updateBonus.mockResolvedValue({ id: 'bonus-1' });

    await expect(
      controller.updateMyStaffBonus(staffUser, {
        id: 'bonus-1',
        amount: 100000,
      } as never),
    ).resolves.toEqual({ id: 'bonus-1' });
    expect(bonusService.updateBonus).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'bonus-1', amount: 100000 }),
      expect.anything(),
      { allowSelf: true },
    );
  });
});

describe('UserProfileController — chính sách nhân sự ngừng hoạt động', () => {
  const reflector = new Reflector();
  const proto = UserProfileController.prototype as unknown as Record<
    string,
    (...args: unknown[]) => unknown
  >;
  const routes = Object.getOwnPropertyNames(proto)
    .filter((name) => name !== 'constructor')
    .flatMap((name) => {
      const handler = proto[name];
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as
        | RequestMethod
        | undefined;
      if (method === undefined) return [];
      return [
        {
          name,
          method,
          path: String(Reflect.getMetadata(PATH_METADATA, handler)),
          policy: reflector.getAllAndOverride<InactiveStaffAccessPolicy>(
            INACTIVE_STAFF_ACCESS_KEY,
            [handler, UserProfileController],
          ),
        },
      ];
    });

  it('mọi route users/me đều có chính sách (mặc định deny ở cấp controller)', () => {
    expect(routes.length).toBeGreaterThan(20);
    expect(
      Reflect.getMetadata(INACTIVE_STAFF_ACCESS_KEY, UserProfileController),
    ).toBe('deny');
    for (const route of routes) {
      expect(['deny', 'self-read', 'student']).toContain(route.policy);
    }
  });

  it("'self-read' chỉ gắn trên GET: hồ sơ, thu nhập, thưởng, trợ cấp, buổi dạy", () => {
    const selfRead = routes.filter((route) => route.policy === 'self-read');
    expect(selfRead.every((route) => route.method === RequestMethod.GET)).toBe(
      true,
    );
    expect(selfRead.map((route) => route.path).sort()).toEqual(
      [
        'full',
        'staff-bonuses',
        'staff-detail',
        'staff-extra-allowances',
        'staff-income-summary',
        'staff-lesson-output-stats',
        'staff-sessions',
      ].sort(),
    );
  });

  it('thao tác của role nhân sự (thưởng, trợ cấp, sửa hồ sơ NS, dashboard) bị deny', () => {
    const denied = routes
      .filter((route) => route.policy === 'deny')
      .map((route) => route.name);
    expect(denied).toEqual(
      expect.arrayContaining([
        'createMyStaffBonus',
        'updateMyStaffBonus',
        'deleteMyStaffBonus',
        'createMyStaffExtraAllowance',
        'updateMyStaffExtraAllowance',
        'deleteMyStaffExtraAllowance',
        'updateMyStaffProfile',
        'getMyStaffDashboard',
        'getMySaleStudentOptions',
      ]),
    );
  });

  it("route học sinh + tài khoản dùng 'student' (chỉ mở khi còn hồ sơ học sinh)", () => {
    const studentRoutes = routes.filter((route) =>
      route.path.startsWith('student'),
    );
    expect(studentRoutes.length).toBeGreaterThan(10);
    expect(studentRoutes.every((route) => route.policy === 'student')).toBe(
      true,
    );
    expect(
      routes
        .filter((route) =>
          ['updateMyProfile', 'uploadMyAvatar', 'deleteMyAvatar'].includes(
            route.name,
          ),
        )
        .map((route) => route.policy),
    ).toEqual(['student', 'student', 'student']);
  });
});
