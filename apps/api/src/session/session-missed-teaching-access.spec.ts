import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { StaffRole, UserRole } from '../../generated/enums';
import { SessionService } from './session.service';

/**
 * Follow-up grill 13/11 — glossary «Giải trình vắng»: ai xếp được lịch bù trên
 * lớp thì mới giải trình được. Dùng cùng predicate `resolveClassWorkAccess`
 * (#275) cho cả tạo lẫn sửa giải trình ở route staff-ops.
 */
describe('SessionService – quyền giải trình vắng (staff-ops)', () => {
  const staffOperationsAccess = {
    resolveClassWorkAccess: jest.fn(),
  };
  const explanationService = {
    createExplanationForClass: jest.fn(),
    updateExplanation: jest.fn(),
    getExplanationClassId: jest.fn(),
  };
  const service = new SessionService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    explanationService as never,
    staffOperationsAccess as never,
  );

  const dto = {
    teacherId: 'teacher-1',
    scheduleEntryId: 'entry-1',
    originalDate: '2026-11-10',
    reason: 'Ốm',
  };
  const actor = {
    userId: 'user-1',
    userEmail: 'u@example.com',
    roleType: UserRole.staff,
  };

  const denyOtherClass = () =>
    staffOperationsAccess.resolveClassWorkAccess.mockRejectedValue(
      new ForbiddenException(
        'Chỉ Admin, gia sư của lớp hoặc Quản lý lớp mới được thao tác trên lớp này.',
      ),
    );

  beforeEach(() => {
    jest.clearAllMocks();
    explanationService.createExplanationForClass.mockResolvedValue({
      id: 'exp-1',
    });
    explanationService.updateExplanation.mockResolvedValue({ id: 'exp-1' });
    explanationService.getExplanationClassId.mockResolvedValue('class-1');
  });

  describe('tạo giải trình', () => {
    it('nhân sự Đào tạo không quản lý lớp → 403, không lưu', async () => {
      denyOtherClass();
      await expect(
        service.createMissedTeachingExplanationForStaff(
          'user-1',
          UserRole.staff,
          'class-1',
          dto,
          actor,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(staffOperationsAccess.resolveClassWorkAccess).toHaveBeenCalledWith(
        'user-1',
        UserRole.staff,
        'class-1',
      );
      expect(
        explanationService.createExplanationForClass,
      ).not.toHaveBeenCalled();
    });

    it('Quản lý lớp giải trình cho mọi gia sư của lớp', async () => {
      staffOperationsAccess.resolveClassWorkAccess.mockResolvedValue({
        staffId: 'staff-manager',
        isAdmin: false,
        isClassTeacher: false,
        isClassManager: true,
      });
      await service.createMissedTeachingExplanationForStaff(
        'user-1',
        UserRole.staff,
        'class-1',
        dto,
        actor,
      );
      expect(explanationService.createExplanationForClass).toHaveBeenCalledWith(
        'class-1',
        dto,
        actor,
        undefined,
      );
    });

    it('Admin giải trình cho mọi gia sư của lớp', async () => {
      staffOperationsAccess.resolveClassWorkAccess.mockResolvedValue({
        staffId: null,
        isAdmin: true,
        isClassTeacher: false,
        isClassManager: false,
      });
      await service.createMissedTeachingExplanationForStaff(
        'admin-user',
        UserRole.admin,
        'class-1',
        dto,
        actor,
      );
      expect(explanationService.createExplanationForClass).toHaveBeenCalledWith(
        'class-1',
        dto,
        actor,
        undefined,
      );
    });

    it('gia sư của lớp chỉ giải trình buổi của mình', async () => {
      staffOperationsAccess.resolveClassWorkAccess.mockResolvedValue({
        staffId: 'teacher-1',
        isAdmin: false,
        isClassTeacher: true,
        isClassManager: false,
      });
      await service.createMissedTeachingExplanationForStaff(
        'user-1',
        UserRole.staff,
        'class-1',
        dto,
        actor,
      );
      expect(explanationService.createExplanationForClass).toHaveBeenCalledWith(
        'class-1',
        dto,
        actor,
        {
          restrictTeacherId: 'teacher-1',
        },
      );
    });
  });

  describe('sửa giải trình', () => {
    const updateDto = { reason: 'Ốm, có giấy' };

    it('kiểm quyền trên lớp của giải trình; lớp không thuộc mình → 403', async () => {
      denyOtherClass();
      await expect(
        service.updateMissedTeachingExplanationForStaff(
          'user-1',
          UserRole.staff,
          'exp-1',
          updateDto,
          actor,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(explanationService.getExplanationClassId).toHaveBeenCalledWith(
        'exp-1',
      );
      expect(staffOperationsAccess.resolveClassWorkAccess).toHaveBeenCalledWith(
        'user-1',
        UserRole.staff,
        'class-1',
      );
      expect(explanationService.updateExplanation).not.toHaveBeenCalled();
    });

    it('giải trình không tồn tại → 404', async () => {
      explanationService.getExplanationClassId.mockRejectedValue(
        new NotFoundException('Không tìm thấy giải trình vắng.'),
      );
      await expect(
        service.updateMissedTeachingExplanationForStaff(
          'user-1',
          UserRole.staff,
          'exp-x',
          updateDto,
          actor,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(explanationService.updateExplanation).not.toHaveBeenCalled();
    });

    it('Quản lý lớp sửa được giải trình của gia sư bất kỳ trong lớp', async () => {
      staffOperationsAccess.resolveClassWorkAccess.mockResolvedValue({
        staffId: 'staff-manager',
        isAdmin: false,
        isClassTeacher: false,
        isClassManager: true,
      });
      await service.updateMissedTeachingExplanationForStaff(
        'user-1',
        UserRole.staff,
        'exp-1',
        updateDto,
        actor,
      );
      expect(explanationService.updateExplanation).toHaveBeenCalledWith(
        'exp-1',
        updateDto,
        actor,
        undefined,
      );
    });

    it('gia sư sửa chỉ trong phạm vi buổi của mình', async () => {
      staffOperationsAccess.resolveClassWorkAccess.mockResolvedValue({
        staffId: 'teacher-1',
        isAdmin: false,
        isClassTeacher: true,
        isClassManager: false,
      });
      await service.updateMissedTeachingExplanationForStaff(
        'user-1',
        UserRole.staff,
        'exp-1',
        updateDto,
        actor,
      );
      expect(explanationService.updateExplanation).toHaveBeenCalledWith(
        'exp-1',
        updateDto,
        actor,
        { restrictTeacherId: 'teacher-1' },
      );
    });
  });
});

/**
 * CONTEXT «Cảnh báo chưa dạy» (24/12/2026): người xem = Admin, Kế toán chi,
 * Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH (mọi lớp, kể cả Slot chưa có
 * gia sư), Quản lý lớp (lớp mình), gia sư (buổi của mình). Kế toán thu không
 * xem. Route staff-ops hợp quyền theo từng role.
 */
describe('SessionService – xem cảnh báo chưa dạy (staff-ops, 24/12/2026)', () => {
  const staffOperationsAccess = {
    resolveClassViewerActor: jest.fn(),
    resolveClassAccess: jest.fn(),
  };
  const scheduleRules = {
    getMissedTeachingAlertsByClass: jest.fn(),
  };
  const service = new SessionService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    scheduleRules as never,
    {} as never,
    staffOperationsAccess as never,
  );

  const classAccess = (
    mode: string,
    flags: Partial<{
      isAdmin: boolean;
      isClassTeacher: boolean;
      isClassManager: boolean;
      isTrainingHead: boolean;
    }> = {},
  ) => ({
    mode,
    isAdmin: false,
    isClassTeacher: false,
    isClassManager: false,
    isTrainingHead: false,
    ...flags,
  });

  const run = () =>
    service.getMissedTeachingAlertsByClassForStaff(
      'user-1',
      UserRole.staff,
      'class-1',
      31,
    );

  beforeEach(() => {
    jest.clearAllMocks();
    scheduleRules.getMissedTeachingAlertsByClass.mockResolvedValue([]);
  });

  it.each([
    ['Admin (user admin)', [], classAccess('admin', { isAdmin: true })],
    ['Kế toán chi', [StaffRole.accountant_expense], classAccess('admin')],
    [
      'Trưởng ban Đào tạo',
      [StaffRole.training_head],
      classAccess('training_head', { isTrainingHead: true }),
    ],
    [
      'Trưởng phòng Sale & CSKH kiêm gia sư',
      [StaffRole.sale_customer_care_head, StaffRole.teacher],
      classAccess('teacher', { isClassTeacher: true }),
    ],
  ] as const)(
    '%s → mọi cảnh báo của lớp, gồm Slot chưa có gia sư',
    async (_label, roles, access) => {
      staffOperationsAccess.resolveClassViewerActor.mockResolvedValue({
        id: 'staff-1',
        roles: [...roles],
      });
      staffOperationsAccess.resolveClassAccess.mockResolvedValue(access);

      await run();

      expect(scheduleRules.getMissedTeachingAlertsByClass).toHaveBeenCalledWith(
        'class-1',
        31,
        undefined,
        { includeUnassignedSlots: true },
      );
    },
  );

  it('Quản lý lớp → mọi gia sư của lớp nhưng không thấy Slot chưa có gia sư', async () => {
    staffOperationsAccess.resolveClassViewerActor.mockResolvedValue({
      id: 'staff-1',
      roles: [StaffRole.training],
    });
    staffOperationsAccess.resolveClassAccess.mockResolvedValue(
      classAccess('training_manager', { isClassManager: true }),
    );

    await run();

    expect(scheduleRules.getMissedTeachingAlertsByClass).toHaveBeenCalledWith(
      'class-1',
      31,
      undefined,
      { includeUnassignedSlots: false },
    );
  });

  it('gia sư thường → chỉ buổi của mình', async () => {
    staffOperationsAccess.resolveClassViewerActor.mockResolvedValue({
      id: 'teacher-1',
      roles: [StaffRole.teacher],
    });
    staffOperationsAccess.resolveClassAccess.mockResolvedValue(
      classAccess('teacher', { isClassTeacher: true }),
    );

    await run();

    expect(scheduleRules.getMissedTeachingAlertsByClass).toHaveBeenCalledWith(
      'class-1',
      31,
      'teacher-1',
      { includeUnassignedSlots: false },
    );
  });

  it.each([
    ['Kế toán thu', [StaffRole.accountant_income], classAccess('admin')],
    ['CSKH', [StaffRole.customer_care], classAccess('customer_care')],
  ] as const)(
    '%s → 403 có lý do, không đọc cảnh báo',
    async (_label, roles, access) => {
      staffOperationsAccess.resolveClassViewerActor.mockResolvedValue({
        id: 'staff-1',
        roles: [...roles],
      });
      staffOperationsAccess.resolveClassAccess.mockResolvedValue(access);

      await expect(run()).rejects.toThrow(
        'Cảnh báo chưa dạy chỉ dành cho Admin, Kế toán chi, Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH, Quản lý lớp và gia sư của lớp.',
      );
      expect(
        scheduleRules.getMissedTeachingAlertsByClass,
      ).not.toHaveBeenCalled();
    },
  );

  it('Kế toán thu kiêm gia sư của lớp → buổi của mình (hợp quyền)', async () => {
    staffOperationsAccess.resolveClassViewerActor.mockResolvedValue({
      id: 'teacher-1',
      roles: [StaffRole.accountant_income, StaffRole.teacher],
    });
    staffOperationsAccess.resolveClassAccess.mockResolvedValue(
      classAccess('admin', { isClassTeacher: true }),
    );

    await run();

    expect(scheduleRules.getMissedTeachingAlertsByClass).toHaveBeenCalledWith(
      'class-1',
      31,
      'teacher-1',
      { includeUnassignedSlots: false },
    );
  });

  it('lớp ngoài phạm vi xem → 404 từ resolveClassAccess', async () => {
    staffOperationsAccess.resolveClassViewerActor.mockResolvedValue({
      id: 'staff-1',
      roles: [StaffRole.teacher],
    });
    staffOperationsAccess.resolveClassAccess.mockRejectedValue(
      new NotFoundException('Class not found'),
    );

    await expect(run()).rejects.toBeInstanceOf(NotFoundException);
  });
});
