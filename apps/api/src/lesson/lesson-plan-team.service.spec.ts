import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { StaffRole, StaffStatus, UserRole } from 'generated/enums';
import {
  isLessonPlanHeadSubordinate,
  planLessonPlanHeadRoleChange,
} from 'src/staff/lesson-plan-head-role-policy';
import {
  buildLessonPlanHeadSubordinateWhere,
  LESSON_PLAN_TEAM_FORBIDDEN_MESSAGE,
  LESSON_PLAN_TEAM_ROLE_EDIT_FORBIDDEN_MESSAGE,
  LessonPlanTeamService,
} from './lesson-plan-team.service';

describe('LessonPlanTeamService — đội Ban Chuyên môn của TBCM (26 — 12/2026)', () => {
  const mockTx = {
    staffInfo: { update: jest.fn() },
    customerCareService: { deleteMany: jest.fn() },
    lessonTask: { updateMany: jest.fn() },
    lessonOutput: { updateMany: jest.fn() },
  };
  const mockPrisma = {
    staffInfo: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const mockActionHistory = { recordUpdate: jest.fn() };
  const mockAuthCache = { invalidateUser: jest.fn() };
  const mockFixedSalarySettings = { syncStaffRoleOverridesInTx: jest.fn() };
  const service = new LessonPlanTeamService(
    mockPrisma as never,
    mockActionHistory as never,
    mockAuthCache as never,
    mockFixedSalarySettings as never,
  );
  const staffViewer = {
    id: 'user-head',
    email: 'head@example.com',
    roleType: UserRole.staff,
  };

  beforeEach(() => {
    jest.resetAllMocks();
    mockPrisma.staffInfo.count.mockResolvedValue(1);
    mockPrisma.staffInfo.findMany.mockResolvedValue([
      {
        id: 'staff-sub',
        status: StaffStatus.active,
        roles: [StaffRole.lesson_plan],
        user: { first_name: 'An', last_name: 'Nguyễn' },
        _count: { lessonOutputs: 4 },
      },
    ]);
    mockPrisma.$transaction.mockImplementation(
      (callback: (tx: typeof mockTx) => Promise<unknown>) => callback(mockTx),
    );
  });

  function mockViewer(
    staff: {
      id: string;
      roles: StaffRole[];
      status?: StaffStatus;
    } | null,
  ) {
    mockPrisma.staffInfo.findUnique.mockResolvedValue(
      staff ? { status: StaffStatus.active, ...staff } : null,
    );
  }

  type FindManyArgs = {
    where: { AND: unknown[] };
    take: number;
    skip: number;
  };
  const findManyArgs = (): FindManyArgs =>
    (mockPrisma.staffInfo.findMany.mock.calls[0] as [FindManyArgs])[0];

  describe('isLessonPlanHeadSubordinate', () => {
    const base = {
      actorStaffId: 'staff-head',
      targetStaffId: 'staff-sub',
      targetIsAdminAccount: false,
    };

    it.each([
      ['Ban Chuyên môn', [StaffRole.lesson_plan]],
      ['Ban Chuyên môn + Gia sư', [StaffRole.lesson_plan, StaffRole.teacher]],
      [
        'Ban Chuyên môn + Kế toán chi',
        [StaffRole.lesson_plan, StaffRole.accountant_expense],
      ],
    ])('%s → cấp dưới', (_label, roles) => {
      expect(isLessonPlanHeadSubordinate({ ...base, targetRoles: roles })).toBe(
        true,
      );
    });

    it.each([
      ['không có lesson_plan', [StaffRole.teacher], false],
      ['TBCM', [StaffRole.lesson_plan, StaffRole.lesson_plan_head], false],
      ['TB', [StaffRole.lesson_plan, StaffRole.training_head], false],
      ['TP', [StaffRole.lesson_plan, StaffRole.sale_customer_care_head], false],
      ['role Admin', [StaffRole.lesson_plan, StaffRole.admin], false],
      ['tài khoản Admin', [StaffRole.lesson_plan], true],
    ])('%s → không phải cấp dưới', (_label, roles, isAdminAccount) => {
      expect(
        isLessonPlanHeadSubordinate({
          ...base,
          targetRoles: roles,
          targetIsAdminAccount: isAdminAccount,
        }),
      ).toBe(false);
    });

    it('chính mình → không phải cấp dưới', () => {
      expect(
        isLessonPlanHeadSubordinate({
          ...base,
          targetStaffId: 'staff-head',
          targetRoles: [StaffRole.lesson_plan],
        }),
      ).toBe(false);
    });
  });

  describe('buildLessonPlanHeadSubordinateWhere', () => {
    it('lọc lesson_plan, loại role trưởng / Admin / tài khoản admin / chính mình', () => {
      expect(buildLessonPlanHeadSubordinateWhere('staff-head')).toEqual({
        roles: { hasSome: [StaffRole.lesson_plan] },
        NOT: [
          {
            roles: {
              hasSome: expect.arrayContaining([
                StaffRole.admin,
                StaffRole.lesson_plan_head,
                StaffRole.training_head,
                StaffRole.sale_customer_care_head,
              ]) as unknown,
            },
          },
          { user: { is: { roleType: UserRole.admin } } },
          { id: 'staff-head' },
        ],
      });
    });

    it('Admin không có hồ sơ nhân sự → không thêm điều kiện loại chính mình', () => {
      expect(buildLessonPlanHeadSubordinateWhere(null).NOT).toHaveLength(2);
    });
  });

  describe('listMembers — phân quyền theo người xem', () => {
    it('TBCM đang hoạt động → danh sách cấp dưới (họ tên + số output)', async () => {
      mockViewer({ id: 'staff-head', roles: [StaffRole.lesson_plan_head] });

      const result = await service.listMembers(staffViewer, {});

      expect(result).toEqual({
        data: [
          {
            id: 'staff-sub',
            fullName: 'Nguyễn An',
            status: StaffStatus.active,
            outputCount: 4,
            hasOtherRoles: false,
          },
        ],
        meta: { total: 1, page: 1, limit: 20 },
      });
      const { where } = findManyArgs();
      expect(where.AND[0]).toEqual(
        buildLessonPlanHeadSubordinateWhere('staff-head'),
      );
    });

    it('TBCM kiêm Kế toán chi → vẫn chỉ cấp dưới trong danh sách đội', async () => {
      mockViewer({
        id: 'staff-head',
        roles: [StaffRole.lesson_plan_head, StaffRole.accountant_expense],
      });

      await service.listMembers(staffViewer, {});

      const { where } = findManyArgs();
      expect(where.AND[0]).toEqual(
        buildLessonPlanHeadSubordinateWhere('staff-head'),
      );
    });

    it('lọc trạng thái + phân trang', async () => {
      mockViewer({ id: 'staff-head', roles: [StaffRole.lesson_plan_head] });

      await service.listMembers(staffViewer, {
        status: StaffStatus.inactive,
        page: 2,
        limit: 500,
      });

      const args = findManyArgs();
      expect(args.where.AND[1]).toEqual({ status: StaffStatus.inactive });
      expect(args.take).toBe(100);
      expect(args.skip).toBe(100);
    });

    it('Admin (role_type admin) → được', async () => {
      mockViewer(null);
      await expect(
        service.listMembers({ id: 'user-admin', roleType: UserRole.admin }),
      ).resolves.toMatchObject({ meta: { total: 1 } });
    });

    it('nhân sự có role admin → được', async () => {
      mockViewer({ id: 'staff-admin', roles: [StaffRole.admin] });
      await expect(service.listMembers(staffViewer)).resolves.toMatchObject({
        meta: { total: 1 },
      });
    });

    it.each([
      ['Ban Chuyên môn thường', [StaffRole.lesson_plan]],
      ['Trưởng ban Đào tạo', [StaffRole.training_head]],
      ['Trưởng phòng Sale & CSKH', [StaffRole.sale_customer_care_head]],
      ['Kế toán chi', [StaffRole.accountant_expense]],
    ])('%s → 403', async (_label, roles) => {
      mockViewer({ id: 'staff-x', roles });

      await expect(service.listMembers(staffViewer)).rejects.toThrow(
        new ForbiddenException(LESSON_PLAN_TEAM_FORBIDDEN_MESSAGE),
      );
      expect(mockPrisma.staffInfo.findMany).not.toHaveBeenCalled();
    });

    it('TBCM đã nghỉ (inactive) → 403', async () => {
      mockViewer({
        id: 'staff-head',
        roles: [StaffRole.lesson_plan_head],
        status: StaffStatus.inactive,
      });

      await expect(service.listMembers(staffViewer)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('không có hồ sơ nhân sự → 403', async () => {
      mockViewer(null);
      await expect(service.listMembers(staffViewer)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('hasOtherRoles chỉ báo còn role khác, không lộ role là gì', async () => {
      mockViewer({ id: 'staff-head', roles: [StaffRole.lesson_plan_head] });
      mockPrisma.staffInfo.findMany.mockResolvedValue([
        {
          id: 'staff-sub',
          status: StaffStatus.active,
          roles: [StaffRole.lesson_plan, StaffRole.accountant_expense],
          user: { first_name: 'An', last_name: 'Nguyễn' },
          _count: { lessonOutputs: 0 },
        },
      ]);

      const result = await service.listMembers(staffViewer);

      expect(result.data[0]).toEqual({
        id: 'staff-sub',
        fullName: 'Nguyễn An',
        status: StaffStatus.active,
        outputCount: 0,
        hasOtherRoles: true,
      });
      expect(result.data[0]).not.toHaveProperty('roles');
    });
  });

  describe('planLessonPlanHeadRoleChange (25/12/2026)', () => {
    const base = {
      actorStaffId: 'staff-head',
      targetStaffId: 'staff-sub',
      targetIsAdminAccount: false,
    };

    it('tắt lesson_plan → giữ role khác, removed = [lesson_plan]', () => {
      expect(
        planLessonPlanHeadRoleChange({
          ...base,
          targetRoles: [StaffRole.teacher, StaffRole.lesson_plan],
          requestedRoles: [],
        }),
      ).toEqual({
        nextRoles: [StaffRole.teacher],
        added: [],
        removed: [StaffRole.lesson_plan],
      });
    });

    it('bật lesson_plan cho ứng viên → added = [lesson_plan]', () => {
      expect(
        planLessonPlanHeadRoleChange({
          ...base,
          targetRoles: [StaffRole.teacher],
          requestedRoles: [StaffRole.lesson_plan],
        }),
      ).toEqual({
        nextRoles: [StaffRole.teacher, StaffRole.lesson_plan],
        added: [StaffRole.lesson_plan],
        removed: [],
      });
    });

    it('thành viên gửi trạng thái không đổi → plan rỗng', () => {
      expect(
        planLessonPlanHeadRoleChange({
          ...base,
          targetRoles: [StaffRole.lesson_plan],
          requestedRoles: [StaffRole.lesson_plan],
        }),
      ).toEqual({
        nextRoles: [StaffRole.lesson_plan],
        added: [],
        removed: [],
      });
    });

    it('tự chỉnh → 403', () => {
      expect(() =>
        planLessonPlanHeadRoleChange({
          ...base,
          targetStaffId: 'staff-head',
          targetRoles: [StaffRole.lesson_plan],
          requestedRoles: [],
        }),
      ).toThrow(
        new ForbiddenException('Không thể tự chỉnh role của chính mình.'),
      );
    });

    it.each([
      ['role Admin', [StaffRole.lesson_plan, StaffRole.admin], false],
      ['tài khoản Admin', [StaffRole.lesson_plan], true],
      ['TBCM khác', [StaffRole.lesson_plan, StaffRole.lesson_plan_head], false],
      ['Trưởng ban Đào tạo', [StaffRole.training_head], false],
      ['Trưởng phòng Sale & CSKH', [StaffRole.sale_customer_care_head], false],
    ])('target %s → 403', (_label, roles, isAdminAccount) => {
      expect(() =>
        planLessonPlanHeadRoleChange({
          ...base,
          targetRoles: roles,
          targetIsAdminAccount: isAdminAccount,
          requestedRoles: [StaffRole.lesson_plan],
        }),
      ).toThrow(
        new ForbiddenException(
          'Không được chỉnh role của Admin hoặc nhân sự mang role trưởng.',
        ),
      );
    });

    it.each([
      [[StaffRole.teacher]],
      [[StaffRole.lesson_plan, StaffRole.training]],
      [[StaffRole.lesson_plan_head]],
    ])('body có role ngoài lesson_plan %j → 403', (requestedRoles) => {
      expect(() =>
        planLessonPlanHeadRoleChange({
          ...base,
          targetRoles: [StaffRole.lesson_plan, StaffRole.teacher],
          requestedRoles,
        }),
      ).toThrow(
        new ForbiddenException(
          'Trưởng ban Chuyên môn chỉ được bật/tắt role Ban Chuyên môn.',
        ),
      );
    });

    it('ứng viên (chưa có lesson_plan) mà không bật → 403', () => {
      expect(() =>
        planLessonPlanHeadRoleChange({
          ...base,
          targetRoles: [StaffRole.teacher],
          requestedRoles: [],
        }),
      ).toThrow(
        new ForbiddenException(
          'Nhân sự chưa thuộc Ban Chuyên môn — chỉ được bật role cho họ.',
        ),
      );
    });

    it('tắt role cuối cùng → 400', () => {
      expect(() =>
        planLessonPlanHeadRoleChange({
          ...base,
          targetRoles: [StaffRole.lesson_plan],
          requestedRoles: [],
        }),
      ).toThrow(new BadRequestException('Nhân sự phải còn ít nhất một role.'));
    });
  });

  describe('listRoleCandidates (25/12/2026)', () => {
    it('TBCM → ứng viên chỉ id + họ tên, loại chính mình', async () => {
      mockViewer({ id: 'staff-head', roles: [StaffRole.lesson_plan_head] });
      mockPrisma.staffInfo.findMany.mockResolvedValue([
        { id: 'staff-cand', user: { first_name: 'Bình', last_name: 'Trần' } },
      ]);

      const result = await service.listRoleCandidates(staffViewer, {
        search: 'Bình',
        limit: 500,
      });

      expect(result).toEqual({
        data: [{ id: 'staff-cand', fullName: 'Trần Bình' }],
        meta: { total: 1, page: 1, limit: 100 },
      });
      const [args] = mockPrisma.staffInfo.findMany.mock.calls[0] as [
        { where: { AND: unknown[] }; select: Record<string, unknown> },
      ];
      expect(args.where.AND[0]).toEqual({
        status: StaffStatus.active,
        NOT: [
          { roles: { hasSome: [StaffRole.lesson_plan] } },
          {
            roles: {
              hasSome: expect.arrayContaining([
                StaffRole.admin,
                StaffRole.lesson_plan_head,
                StaffRole.training_head,
                StaffRole.sale_customer_care_head,
              ]) as unknown,
            },
          },
          { user: { is: { roleType: UserRole.admin } } },
        ],
      });
      expect(args.where.AND[1]).toEqual({ id: { not: 'staff-head' } });
      expect(Object.keys(args.select).sort()).toEqual(['id', 'user']);
    });

    it.each([
      ['Admin không có role trưởng', [StaffRole.admin]],
      ['Ban Chuyên môn thường', [StaffRole.lesson_plan]],
      ['Trưởng ban Đào tạo', [StaffRole.training_head]],
    ])('%s → 403', async (_label, roles) => {
      mockViewer({ id: 'staff-x', roles });

      await expect(service.listRoleCandidates(staffViewer)).rejects.toThrow(
        new ForbiddenException(LESSON_PLAN_TEAM_ROLE_EDIT_FORBIDDEN_MESSAGE),
      );
      expect(mockPrisma.staffInfo.findMany).not.toHaveBeenCalled();
    });
  });

  describe('updateMemberRoles (25/12/2026)', () => {
    const head = {
      id: 'staff-head',
      roles: [StaffRole.lesson_plan_head],
      status: StaffStatus.active,
    };
    const targetRow = (
      roles: StaffRole[],
      overrides: { status?: StaffStatus; roleType?: UserRole } = {},
    ) => ({
      id: 'staff-sub',
      roles,
      status: overrides.status ?? StaffStatus.active,
      userId: 'user-sub',
      user: {
        first_name: 'An',
        last_name: 'Nguyễn',
        accountHandle: 'an',
        email: 'an@example.com',
        roleType: overrides.roleType ?? UserRole.staff,
      },
    });
    const mockActorAndTarget = (
      actor: unknown,
      target: ReturnType<typeof targetRow> | null,
    ) => {
      mockPrisma.staffInfo.findUnique
        .mockResolvedValueOnce(actor)
        .mockResolvedValueOnce(target);
    };

    it('tắt lesson_plan → ghi role, action_history, xoá mức đè của role, invalidate; response chỉ lesson_plan', async () => {
      const target = targetRow([StaffRole.lesson_plan, StaffRole.teacher]);
      mockActorAndTarget(head, target);

      const result = await service.updateMemberRoles(staffViewer, 'staff-sub', {
        roles: [],
      });

      expect(result).toEqual({ id: 'staff-sub', roles: [] });
      expect(mockTx.staffInfo.update).toHaveBeenCalledWith({
        where: { id: 'staff-sub' },
        data: { roles: [StaffRole.teacher] },
        select: { id: true },
      });
      const actor = {
        userId: 'user-head',
        userEmail: 'head@example.com',
        roleType: UserRole.staff,
      };
      expect(mockActionHistory.recordUpdate).toHaveBeenCalledWith(mockTx, {
        actor,
        entityType: 'staff',
        entityId: 'staff-sub',
        description: 'Trưởng ban Chuyên môn chỉnh role nhân sự',
        beforeValue: { roles: [StaffRole.lesson_plan, StaffRole.teacher] },
        afterValue: { roles: [StaffRole.teacher] },
      });
      expect(
        mockFixedSalarySettings.syncStaffRoleOverridesInTx,
      ).toHaveBeenCalledWith(mockTx, {
        staffId: 'staff-sub',
        nextRoles: [StaffRole.teacher],
        items: [],
        staff: target,
        actor,
      });
      expect(mockAuthCache.invalidateUser).toHaveBeenCalledWith('user-sub');
      // Không cascade công việc / sản phẩm giáo án, không chạm CSKH.
      expect(mockTx.lessonTask.updateMany).not.toHaveBeenCalled();
      expect(mockTx.lessonOutput.updateMany).not.toHaveBeenCalled();
      expect(mockTx.customerCareService.deleteMany).not.toHaveBeenCalled();
    });

    it('bật lesson_plan cho ứng viên → ghi role, không xoá mức đè; response không lộ role khác', async () => {
      mockActorAndTarget(head, targetRow([StaffRole.teacher]));

      const result = await service.updateMemberRoles(staffViewer, 'staff-sub', {
        roles: [StaffRole.lesson_plan],
      });

      expect(result).toEqual({
        id: 'staff-sub',
        roles: [StaffRole.lesson_plan],
      });
      expect(mockTx.staffInfo.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { roles: [StaffRole.teacher, StaffRole.lesson_plan] },
        }),
      );
      expect(mockActionHistory.recordUpdate).toHaveBeenCalledTimes(1);
      expect(
        mockFixedSalarySettings.syncStaffRoleOverridesInTx,
      ).not.toHaveBeenCalled();
      expect(mockAuthCache.invalidateUser).toHaveBeenCalledWith('user-sub');
    });

    it('nhân sự ngừng hoạt động vẫn chỉnh được (như Trưởng ban Đào tạo)', async () => {
      mockActorAndTarget(
        head,
        targetRow([StaffRole.lesson_plan, StaffRole.teacher], {
          status: StaffStatus.inactive,
        }),
      );

      await expect(
        service.updateMemberRoles(staffViewer, 'staff-sub', { roles: [] }),
      ).resolves.toEqual({ id: 'staff-sub', roles: [] });
      expect(mockTx.staffInfo.update).toHaveBeenCalledTimes(1);
    });

    it('không đổi gì → trả trạng thái hiện tại, không transaction', async () => {
      mockActorAndTarget(
        head,
        targetRow([StaffRole.lesson_plan, StaffRole.teacher]),
      );

      await expect(
        service.updateMemberRoles(staffViewer, 'staff-sub', {
          roles: [StaffRole.lesson_plan],
        }),
      ).resolves.toEqual({ id: 'staff-sub', roles: [StaffRole.lesson_plan] });
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      expect(mockAuthCache.invalidateUser).not.toHaveBeenCalled();
    });

    it.each([
      ['Admin không có role trưởng', { ...head, roles: [StaffRole.admin] }],
      ['Ban Chuyên môn thường', { ...head, roles: [StaffRole.lesson_plan] }],
      ['Trưởng ban Đào tạo', { ...head, roles: [StaffRole.training_head] }],
      ['TBCM ngừng hoạt động', { ...head, status: StaffStatus.inactive }],
      ['không có hồ sơ nhân sự', null],
    ])('người gọi %s → 403', async (_label, actor) => {
      mockActorAndTarget(actor, targetRow([StaffRole.lesson_plan]));

      await expect(
        service.updateMemberRoles(staffViewer, 'staff-sub', { roles: [] }),
      ).rejects.toThrow(
        new ForbiddenException(LESSON_PLAN_TEAM_ROLE_EDIT_FORBIDDEN_MESSAGE),
      );
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('không tìm thấy nhân sự → 404', async () => {
      mockActorAndTarget(head, null);

      await expect(
        service.updateMemberRoles(staffViewer, 'staff-missing', { roles: [] }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each([
      [
        'tài khoản Admin',
        targetRow([StaffRole.lesson_plan], { roleType: UserRole.admin }),
        ForbiddenException,
      ],
      [
        'TBCM khác',
        targetRow([StaffRole.lesson_plan, StaffRole.lesson_plan_head]),
        ForbiddenException,
      ],
      [
        'ứng viên mà không bật',
        targetRow([StaffRole.teacher]),
        ForbiddenException,
      ],
      ['bỏ role cuối', targetRow([StaffRole.lesson_plan]), BadRequestException],
    ])('target %s → từ chối, không ghi', async (_label, target, errorType) => {
      mockActorAndTarget(head, target);

      await expect(
        service.updateMemberRoles(staffViewer, 'staff-sub', { roles: [] }),
      ).rejects.toBeInstanceOf(errorType);
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('tự chỉnh → 403', async () => {
      mockActorAndTarget(head, {
        ...targetRow([StaffRole.lesson_plan_head]),
        id: 'staff-head',
      });

      await expect(
        service.updateMemberRoles(staffViewer, 'staff-head', { roles: [] }),
      ).rejects.toThrow(
        new ForbiddenException('Không thể tự chỉnh role của chính mình.'),
      );
    });

    it('body có role khác lesson_plan → 403', async () => {
      mockActorAndTarget(head, targetRow([StaffRole.lesson_plan]));

      await expect(
        service.updateMemberRoles(staffViewer, 'staff-sub', {
          roles: [StaffRole.lesson_plan, StaffRole.teacher],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
