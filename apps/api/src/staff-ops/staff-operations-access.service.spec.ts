import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaServiceMock {},
}));

import { StaffRole, UserRole } from '../../generated/enums';
import {
  FORMER_CLASS_TEACHER_READONLY_MESSAGE,
  FormerClassTeacherForbiddenException,
} from '../class/standing-teacher-filter';
import {
  StaffOperationsAccessService,
  assertNotFormerTeacherView,
  canEditClassSessionCoefficient,
  canManageClassTeachersAndPay,
  canWorkOnClassSession,
} from './staff-operations-access.service';

describe('StaffOperationsAccessService', () => {
  const mockPrisma = {
    staffInfo: {
      findFirst: jest.fn(),
    },
    customerCareService: {
      findFirst: jest.fn(),
    },
    classTeacher: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
    class: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    session: {
      findFirst: jest.fn(),
    },
  };

  let service: StaffOperationsAccessService;

  beforeEach(() => {
    jest.clearAllMocks();
    // Mặc định: không có buổi nào do actor dạy trên lớp (không phải gia sư cũ).
    mockPrisma.session.findFirst.mockResolvedValue(null);
    service = new StaffOperationsAccessService(mockPrisma as never);
  });

  it('returns admin actor without looking up a staff profile', async () => {
    const actor = await service.resolveActor(
      '7b1c833e-c04e-4fe3-a3fe-8d108327582c',
      UserRole.admin,
    );

    expect(actor).toEqual({
      id: '7b1c833e-c04e-4fe3-a3fe-8d108327582c',
      roles: [],
    });
    expect(mockPrisma.staffInfo.findFirst).not.toHaveBeenCalled();
  });

  it('rejects non-staff actors from staff operations', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue(null);

    await expect(
      service.resolveActor(
        '6414c8dd-1c84-46da-b8c6-7f9507ec6f63',
        UserRole.student,
      ),
    ).rejects.toThrow(
      new ForbiddenException(
        'Chỉ nhân sự có hồ sơ staff mới được dùng màn vận hành lớp học.',
      ),
    );
  });

  it('rejects staff accounts without a staff profile', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue(null);

    await expect(
      service.resolveActor(
        '49e11f3b-4e6e-41dc-a3ef-d7ac3dc659fd',
        UserRole.staff,
      ),
    ).rejects.toThrow(
      new ForbiddenException(
        'Chỉ nhân sự có hồ sơ staff mới được dùng màn vận hành lớp học.',
      ),
    );
  });

  it('rejects staff accounts without teacher role', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'staff-1',
      roles: [StaffRole.customer_care],
    });

    await expect(
      service.resolveActor(
        '2c6cd8b4-ec31-4441-a34d-a2db846376a1',
        UserRole.staff,
      ),
    ).rejects.toThrow(
      new ForbiddenException(
        'Màn /staff hiện chỉ mở cho teacher, Đào Tạo, kế toán, hoặc staff admin.',
      ),
    );
  });

  it('resolves linked staff actors even when primary role is student', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'staff-student-1',
      roles: [StaffRole.accountant_income],
    });

    await expect(
      service.resolveActor('student-accountant-user', UserRole.student),
    ).resolves.toEqual({
      id: 'staff-student-1',
      roles: [StaffRole.accountant_income],
    });
  });

  it('allows elevated non-teacher staff roles for staff operations', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'accountant-1',
      roles: [StaffRole.accountant_income],
    });

    await expect(
      service.resolveActor('accountant-user', UserRole.staff),
    ).resolves.toEqual({
      id: 'accountant-1',
      roles: [StaffRole.accountant_income],
    });
  });

  // #267: Trợ lí không còn quyền lớp ở staff workspace.
  it('rejects assistant-only staff for class staff operations', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'assistant-1',
      roles: [StaffRole.sale_customer_care_head],
    });

    await expect(
      service.resolveActor('assistant-user', UserRole.staff),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('returns teacher actor when the staff profile is eligible', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'staff-1',
      roles: [StaffRole.teacher],
    });

    await expect(
      service.resolveActor(
        'b19014ce-90b5-4b1b-ad79-c1c0627d21a2',
        UserRole.staff,
      ),
    ).resolves.toEqual({
      id: 'staff-1',
      roles: [StaffRole.teacher],
    });
  });

  it('allows training staff for calendar and class list access', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'training-1',
      roles: [StaffRole.training],
    });

    await expect(
      service.resolveCalendarActor('training-user', UserRole.staff),
    ).resolves.toEqual({
      id: 'training-1',
      roles: [StaffRole.training],
      calendarScope: {
        isAdmin: false,
        seesAllClasses: false,
        teacherStaffId: null,
        trainingManagerStaffId: 'training-1',
      },
    });

    await expect(
      service.resolveActor('training-user', UserRole.staff),
    ).resolves.toEqual({
      id: 'training-1',
      roles: [StaffRole.training],
    });
  });

  it('treats staff role admin as full calendar admin, kể cả khi kiêm Đào tạo (24/12/2026)', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'staff-admin-1',
      roles: [StaffRole.admin, StaffRole.training],
    });

    await expect(
      service.resolveCalendarActor('staff-admin-user', UserRole.staff),
    ).resolves.toEqual({
      id: 'staff-admin-1',
      roles: [StaffRole.admin, StaffRole.training],
      calendarScope: {
        isAdmin: true,
        seesAllClasses: true,
        teacherStaffId: null,
        trainingManagerStaffId: null,
      },
    });
  });

  it('gia sư kiêm Quản lý lớp: trang Lịch hợp lớp dạy ∪ lớp quản lý (24/12/2026)', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'staff-1',
      roles: [StaffRole.teacher, StaffRole.training],
    });

    await expect(
      service.resolveCalendarActor('teacher-training-user', UserRole.staff),
    ).resolves.toMatchObject({
      calendarScope: {
        isAdmin: false,
        seesAllClasses: false,
        teacherStaffId: 'staff-1',
        trainingManagerStaffId: 'staff-1',
      },
    });
  });

  it('Trưởng ban Đào tạo thấy mọi lớp trên trang Lịch, kiêm gia sư giữ phạm vi dạy', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'head-1',
      roles: [StaffRole.training_head, StaffRole.teacher],
    });

    await expect(
      service.resolveCalendarActor('head-user', UserRole.staff),
    ).resolves.toMatchObject({
      calendarScope: {
        isAdmin: false,
        seesAllClasses: true,
        teacherStaffId: 'head-1',
        trainingManagerStaffId: 'head-1',
      },
    });
  });

  it('Trưởng phòng Sale & CSKH kiêm gia sư vẫn có trang Lịch theo lớp mình dạy', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'tp-1',
      roles: [StaffRole.sale_customer_care_head, StaffRole.teacher],
    });

    await expect(
      service.resolveCalendarActor('tp-teacher-user', UserRole.staff),
    ).resolves.toMatchObject({
      calendarScope: {
        isAdmin: false,
        seesAllClasses: false,
        teacherStaffId: 'tp-1',
        trainingManagerStaffId: null,
      },
    });
  });

  it.each([
    [[StaffRole.sale_customer_care_head]],
    [[StaffRole.accountant_income]],
    [[StaffRole.accountant_expense]],
    [[StaffRole.customer_care, StaffRole.sale]],
  ])('không có trang Lịch: %j → 403', async (roles) => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'staff-x',
      roles,
    });

    await expect(
      service.resolveCalendarActor('staff-x-user', UserRole.staff),
    ).rejects.toThrow(
      new ForbiddenException(
        'Trang Lịch chỉ mở cho gia sư, Ban Đào tạo hoặc Admin.',
      ),
    );
  });

  it('returns customer care actor for class detail viewer routes', async () => {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'staff-1',
      roles: [StaffRole.customer_care],
    });

    await expect(
      service.resolveClassViewerActor(
        '51b8d7f4-8d43-4d0d-b4ef-9ed0f3c594db',
        UserRole.staff,
      ),
    ).resolves.toEqual({
      id: 'staff-1',
      roles: [StaffRole.customer_care],
    });
  });

  it('throws when teacher is not assigned to the class', async () => {
    mockPrisma.classTeacher.findUnique.mockResolvedValue(null);

    await expect(
      service.assertTeacherAssignedToClass('teacher-1', 'class-1'),
    ).rejects.toThrow(new NotFoundException('Class not found'));
  });

  it('returns the single teacher assigned to a class', async () => {
    mockPrisma.classTeacher.findMany.mockResolvedValue([
      { teacherId: 'teacher-7' },
    ]);

    await expect(service.resolveSingleTeacherForClass('class-1')).resolves.toBe(
      'teacher-7',
    );
    // Gia sư đã nghỉ dạy lớp không tính là «gia sư duy nhất» của lớp.
    expect(mockPrisma.classTeacher.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          classId: 'class-1',
          OR: [{ status: null }, { status: 'active' }],
        },
      }),
    );
  });

  it('rejects classes that do not have exactly one teacher assigned', async () => {
    mockPrisma.classTeacher.findMany.mockResolvedValue([
      { teacherId: 'teacher-1' },
      { teacherId: 'teacher-2' },
    ]);

    await expect(
      service.resolveSingleTeacherForClass('class-1'),
    ).rejects.toThrow(
      new BadRequestException(
        'Lớp phải có đúng 1 gia sư phụ trách trước khi Staff có thể tạo buổi học.',
      ),
    );
  });

  it('resolves class view mode as customer care when the class has a take-care student', async () => {
    mockPrisma.classTeacher.findUnique.mockResolvedValue(null);
    mockPrisma.customerCareService.findFirst.mockResolvedValue({
      id: 'customer-care-1',
    });

    await expect(
      service.resolveClassViewAccessMode(
        {
          id: 'staff-1',
          roles: [StaffRole.customer_care],
        },
        'class-1',
      ),
    ).resolves.toBe('customer_care');
  });

  describe('resolveClassTeacherManagerScope', () => {
    it('gives admin users full scope without a staff lookup', async () => {
      await expect(
        service.resolveClassTeacherManagerScope(
          'admin-user',
          UserRole.admin,
          'class-1',
        ),
      ).resolves.toEqual({
        lockedTeacherId: null,
        isAdmin: true,
        isClassManager: false,
        isTrainingHead: false,
      });
      expect(mockPrisma.staffInfo.findFirst).not.toHaveBeenCalled();
    });

    it('gives staff admin full scope', async () => {
      mockPrisma.staffInfo.findFirst.mockResolvedValue({
        id: 'staff-admin',
        roles: [StaffRole.admin],
      });

      await expect(
        service.resolveClassTeacherManagerScope(
          'user-1',
          UserRole.staff,
          'class-1',
        ),
      ).resolves.toEqual({
        lockedTeacherId: null,
        isAdmin: true,
        isClassManager: false,
        isTrainingHead: false,
      });
      expect(mockPrisma.class.findFirst).not.toHaveBeenCalled();
    });

    // #267: Trợ lí không còn chỉnh gia sư của lớp.
    it('rejects assistant staff', async () => {
      mockPrisma.staffInfo.findFirst.mockResolvedValue({
        id: 'staff-assistant',
        roles: [StaffRole.sale_customer_care_head],
      });

      await expect(
        service.resolveClassTeacherManagerScope(
          'user-1',
          UserRole.staff,
          'class-1',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('locks the training manager own teacher row on managed classes', async () => {
      mockPrisma.staffInfo.findFirst.mockResolvedValue({
        id: 'staff-training',
        roles: [StaffRole.training, StaffRole.teacher],
      });
      mockPrisma.class.findFirst.mockResolvedValue({ id: 'class-1' });

      await expect(
        service.resolveClassTeacherManagerScope(
          'user-1',
          UserRole.staff,
          'class-1',
        ),
      ).resolves.toEqual({
        lockedTeacherId: 'staff-training',
        isAdmin: false,
        isClassManager: true,
        isTrainingHead: false,
      });
      expect(mockPrisma.class.findFirst).toHaveBeenCalledWith({
        where: { id: 'class-1', trainingManagerStaffId: 'staff-training' },
        select: { id: true },
      });
    });

    it('rejects training staff on classes they do not manage', async () => {
      mockPrisma.staffInfo.findFirst.mockResolvedValue({
        id: 'staff-training',
        roles: [StaffRole.training],
      });
      mockPrisma.class.findFirst.mockResolvedValue(null);

      await expect(
        service.resolveClassTeacherManagerScope(
          'user-1',
          UserRole.staff,
          'class-2',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    // #277: Trưởng ban Đào tạo chỉnh gia sư + lương gia sư trên mọi lớp, khoá
    // dòng lương của chính mình.
    it('lets training_head manage teachers on classes they do not manage (#277)', async () => {
      mockPrisma.staffInfo.findFirst.mockResolvedValue({
        id: 'staff-head',
        roles: [StaffRole.training_head],
      });
      mockPrisma.class.findFirst.mockResolvedValue(null);

      await expect(
        service.resolveClassTeacherManagerScope(
          'user-1',
          UserRole.staff,
          'class-2',
        ),
      ).resolves.toEqual({
        lockedTeacherId: null, // 01/01/2027: Trưởng ban tự thêm / cho nghỉ mình được
        isAdmin: false,
        isClassManager: false,
        isTrainingHead: true,
      });
    });

    it.each([
      [[StaffRole.accountant_expense]],
      [[StaffRole.accountant_income]],
    ])('rejects %p on classes they do not manage', async (roles) => {
      mockPrisma.staffInfo.findFirst.mockResolvedValue({
        id: 'staff-x',
        roles,
      });
      mockPrisma.class.findFirst.mockResolvedValue(null);

      await expect(
        service.resolveClassTeacherManagerScope(
          'user-1',
          UserRole.staff,
          'class-2',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('canManageClassTeachersAndPay: Admin, Quản lý lớp hoặc Trưởng ban Đào tạo', () => {
      const none = {
        isAdmin: false,
        isClassManager: false,
        isTrainingHead: false,
      };
      expect(canManageClassTeachersAndPay({ ...none, isAdmin: true })).toBe(
        true,
      );
      expect(
        canManageClassTeachersAndPay({ ...none, isClassManager: true }),
      ).toBe(true);
      expect(
        canManageClassTeachersAndPay({ ...none, isTrainingHead: true }),
      ).toBe(true);
      expect(canManageClassTeachersAndPay(none)).toBe(false);
    });

    it('rejects plain teachers', async () => {
      mockPrisma.staffInfo.findFirst.mockResolvedValue({
        id: 'staff-teacher',
        roles: [StaffRole.teacher],
      });

      await expect(
        service.resolveClassTeacherManagerScope(
          'user-1',
          UserRole.staff,
          'class-1',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockPrisma.class.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('resolveClassWorkAccess (#275)', () => {
    const staff = (id: string, roles: StaffRole[]) =>
      mockPrisma.staffInfo.findFirst.mockResolvedValue({ id, roles });

    it('gives admin users full access without a staff lookup', async () => {
      await expect(
        service.resolveClassWorkAccess('user-admin', UserRole.admin, 'class-1'),
      ).resolves.toEqual({
        staffId: null,
        isAdmin: true,
        isClassTeacher: false,
        isClassManager: false,
      });
      expect(mockPrisma.staffInfo.findFirst).not.toHaveBeenCalled();
    });

    it('flags the training manager of the class (Quản lý lớp)', async () => {
      staff('manager-1', [StaffRole.training]);
      mockPrisma.class.findFirst.mockResolvedValue({ id: 'class-1' });

      await expect(
        service.resolveClassWorkAccess('user-1', UserRole.staff, 'class-1'),
      ).resolves.toEqual({
        staffId: 'manager-1',
        isAdmin: false,
        isClassTeacher: false,
        isClassManager: true,
        isTrainingHead: false,
      });
      expect(mockPrisma.class.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'class-1', trainingManagerStaffId: 'manager-1' },
        }),
      );
    });

    it('flags both roles for a teacher who is also the class manager (hợp quyền)', async () => {
      staff('staff-1', [StaffRole.teacher, StaffRole.training_head]);
      mockPrisma.classTeacher.findUnique.mockResolvedValue({
        teacherId: 'staff-1',
      });
      mockPrisma.class.findFirst.mockResolvedValue({ id: 'class-1' });

      const access = await service.resolveClassWorkAccess(
        'user-1',
        UserRole.staff,
        'class-1',
      );

      expect(access).toMatchObject({
        isClassTeacher: true,
        isClassManager: true,
        // 19/12/2026: cờ Trưởng ban → giữ `effectiveFrom` khi sửa lịch.
        isTrainingHead: true,
      });
      expect(canWorkOnClassSession(access, 'teacher-other')).toBe(true);
    });

    it('rejects training staff on a class they do not manage', async () => {
      staff('manager-1', [StaffRole.training]);
      mockPrisma.class.findFirst.mockResolvedValue(null);

      await expect(
        service.resolveClassWorkAccess('user-1', UserRole.staff, 'class-2'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    // #277: Trưởng ban Đào tạo xem mọi lớp nhưng việc của gia sư (lịch, điểm
    // danh, nhận xét, tạo buổi) chỉ trên lớp mình quản lý.
    it('rejects training_head on a class they do not manage (#277)', async () => {
      staff('head-1', [StaffRole.training_head]);
      mockPrisma.class.findFirst.mockResolvedValue(null);

      await expect(
        service.resolveClassWorkAccess('user-1', UserRole.staff, 'class-2'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows training_head on a class they manage (#277)', async () => {
      staff('head-1', [StaffRole.training_head]);
      mockPrisma.class.findFirst.mockResolvedValue({ id: 'class-1' });

      await expect(
        service.resolveClassWorkAccess('user-1', UserRole.staff, 'class-1'),
      ).resolves.toMatchObject({ staffId: 'head-1', isClassManager: true });
    });

    it.each([
      StaffRole.accountant_income,
      StaffRole.accountant_expense,
      StaffRole.customer_care,
    ])('rejects %s without class assignment', async (role) => {
      staff('staff-x', [role]);

      await expect(
        service.resolveClassWorkAccess('user-1', UserRole.staff, 'class-1'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockPrisma.class.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('session permission helpers (#275)', () => {
    const teacher = {
      staffId: 'teacher-1',
      isAdmin: false,
      isClassTeacher: true,
      isClassManager: false,
    };
    const manager = {
      staffId: 'manager-1',
      isAdmin: false,
      isClassTeacher: false,
      isClassManager: true,
    };
    const admin = {
      staffId: null,
      isAdmin: true,
      isClassTeacher: false,
      isClassManager: false,
    };

    it('lets teacher work only on own sessions, manager and admin on all', () => {
      expect(canWorkOnClassSession(teacher, 'teacher-1')).toBe(true);
      expect(canWorkOnClassSession(teacher, 'teacher-2')).toBe(false);
      expect(canWorkOnClassSession(manager, 'teacher-2')).toBe(true);
      expect(canWorkOnClassSession(admin, 'teacher-2')).toBe(true);
    });

    it('never lets Quản lý lớp change coefficient / trial of another teacher session', () => {
      expect(canEditClassSessionCoefficient(manager, 'teacher-2')).toBe(false);
      expect(
        canEditClassSessionCoefficient(
          { ...manager, staffId: 'teacher-1', isClassTeacher: true },
          'teacher-2',
        ),
      ).toBe(false);
      expect(canEditClassSessionCoefficient(teacher, 'teacher-1')).toBe(true);
      expect(canEditClassSessionCoefficient(admin, 'teacher-2')).toBe(true);
    });
  });

  describe('resolveClassAccess (#275)', () => {
    it('keeps teacher view mode but flags class manager for union access', async () => {
      mockPrisma.classTeacher.findUnique.mockResolvedValue({
        teacherId: 'staff-1',
      });
      mockPrisma.class.findFirst.mockResolvedValue({ id: 'class-1' });

      await expect(
        service.resolveClassAccess(
          { id: 'staff-1', roles: [StaffRole.teacher, StaffRole.training] },
          'class-1',
        ),
      ).resolves.toEqual({
        mode: 'teacher',
        isAdmin: false,
        isClassTeacher: true,
        isClassManager: true,
        isTrainingHead: false,
        isFormerClassTeacher: false,
      });
    });

    it('returns training_manager mode for a pure class manager', async () => {
      mockPrisma.class.findFirst.mockResolvedValue({ id: 'class-1' });

      await expect(
        service.resolveClassAccess(
          { id: 'manager-1', roles: [StaffRole.training] },
          'class-1',
        ),
      ).resolves.toMatchObject({
        mode: 'training_manager',
        isClassManager: true,
      });
    });
  });

  describe('resolveClassAccess (#277 Trưởng ban Đào tạo)', () => {
    it('returns training_head mode on a class they neither teach nor manage', async () => {
      mockPrisma.classTeacher.findUnique.mockResolvedValue(null);
      mockPrisma.class.findFirst.mockResolvedValue(null);
      mockPrisma.class.findUnique.mockResolvedValue({ id: 'class-2' });

      await expect(
        service.resolveClassAccess(
          { id: 'head-1', roles: [StaffRole.training_head] },
          'class-2',
        ),
      ).resolves.toEqual({
        mode: 'training_head',
        isAdmin: false,
        isClassTeacher: false,
        isClassManager: false,
        isTrainingHead: true,
        isFormerClassTeacher: false,
      });
    });

    it('keeps training_manager mode when the head manages the class', async () => {
      mockPrisma.class.findFirst.mockResolvedValue({ id: 'class-1' });

      await expect(
        service.resolveClassAccess(
          { id: 'head-1', roles: [StaffRole.training_head] },
          'class-1',
        ),
      ).resolves.toMatchObject({
        mode: 'training_manager',
        isClassManager: true,
        isTrainingHead: true,
      });
    });

    it('returns 404 when the class does not exist', async () => {
      mockPrisma.classTeacher.findUnique.mockResolvedValue(null);
      mockPrisma.class.findFirst.mockResolvedValue(null);
      mockPrisma.class.findUnique.mockResolvedValue(null);

      await expect(
        service.resolveClassAccess(
          { id: 'head-1', roles: [StaffRole.training_head] },
          'missing',
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('still 404s plain training staff on classes they do not manage', async () => {
      mockPrisma.classTeacher.findUnique.mockResolvedValue(null);
      mockPrisma.class.findFirst.mockResolvedValue(null);
      mockPrisma.class.findUnique.mockResolvedValue({ id: 'class-2' });

      await expect(
        service.resolveClassAccess(
          { id: 'training-1', roles: [StaffRole.training] },
          'class-2',
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
  describe('Nghỉ dạy theo lớp — gia sư đã nghỉ chỉ xem (24/12/2026)', () => {
    const teacherActor = { id: 'teacher-1', roles: [StaffRole.teacher] };
    const staff = (id: string, roles: StaffRole[]) =>
      mockPrisma.staffInfo.findFirst.mockResolvedValue({ id, roles });

    beforeEach(() => {
      mockPrisma.class.findFirst.mockResolvedValue(null);
      mockPrisma.class.findUnique.mockResolvedValue({ id: 'class-1' });
      mockPrisma.customerCareService.findFirst.mockResolvedValue(null);
    });

    it.each([null, 'active'])(
      'phân công status=%s → gia sư đứng lớp (mode teacher)',
      async (status) => {
        mockPrisma.classTeacher.findUnique.mockResolvedValue({
          teacherId: 'teacher-1',
          status,
        });

        await expect(
          service.resolveClassAccess(teacherActor, 'class-1'),
        ).resolves.toMatchObject({
          mode: 'teacher',
          isClassTeacher: true,
          isFormerClassTeacher: false,
        });
      },
    );

    it('phân công inactive → mode former_teacher, không cờ gia sư', async () => {
      mockPrisma.classTeacher.findUnique.mockResolvedValue({
        teacherId: 'teacher-1',
        status: 'inactive',
      });

      await expect(
        service.resolveClassAccess(teacherActor, 'class-1'),
      ).resolves.toEqual({
        mode: 'former_teacher',
        isAdmin: false,
        isClassTeacher: false,
        isClassManager: false,
        isTrainingHead: false,
        isFormerClassTeacher: true,
      });
    });

    it('không còn dòng phân công nhưng có buổi mình dạy → former_teacher', async () => {
      mockPrisma.classTeacher.findUnique.mockResolvedValue(null);
      mockPrisma.session.findFirst.mockResolvedValue({ id: 'session-1' });

      await expect(
        service.resolveClassAccess(teacherActor, 'class-1'),
      ).resolves.toMatchObject({ mode: 'former_teacher' });
      expect(mockPrisma.session.findFirst).toHaveBeenCalledWith({
        where: { classId: 'class-1', teacherId: 'teacher-1' },
        select: { id: true },
      });
    });

    it('chưa từng dạy (không dòng, không buổi) → 404', async () => {
      mockPrisma.classTeacher.findUnique.mockResolvedValue(null);

      await expect(
        service.resolveClassAccess(teacherActor, 'class-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('phân công inactive nhưng đã bỏ role gia sư → 404', async () => {
      mockPrisma.classTeacher.findUnique.mockResolvedValue({
        teacherId: 'teacher-1',
        status: 'inactive',
      });

      await expect(
        service.resolveClassAccess(
          { id: 'teacher-1', roles: [StaffRole.communication] },
          'class-1',
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockPrisma.classTeacher.findUnique).not.toHaveBeenCalled();
    });

    it('đã nghỉ dạy + Quản lý lớp → mode training_manager (hợp quyền)', async () => {
      mockPrisma.classTeacher.findUnique.mockResolvedValue({
        teacherId: 'teacher-1',
        status: 'inactive',
      });
      mockPrisma.class.findFirst.mockResolvedValue({ id: 'class-1' });

      await expect(
        service.resolveClassAccess(
          { id: 'teacher-1', roles: [StaffRole.teacher, StaffRole.training] },
          'class-1',
        ),
      ).resolves.toMatchObject({
        mode: 'training_manager',
        isClassTeacher: false,
        isClassManager: true,
        isFormerClassTeacher: true,
      });
    });

    it('đã nghỉ dạy + Trưởng ban Đào tạo → mode training_head (hợp quyền)', async () => {
      mockPrisma.classTeacher.findUnique.mockResolvedValue({
        teacherId: 'teacher-1',
        status: 'inactive',
      });

      await expect(
        service.resolveClassAccess(
          {
            id: 'teacher-1',
            roles: [StaffRole.teacher, StaffRole.training_head],
          },
          'class-1',
        ),
      ).resolves.toMatchObject({
        mode: 'training_head',
        isClassTeacher: false,
        isFormerClassTeacher: true,
      });
    });

    it('đã nghỉ dạy + staff role admin → mode admin', async () => {
      mockPrisma.classTeacher.findUnique.mockResolvedValue({
        teacherId: 'teacher-1',
        status: 'inactive',
      });

      await expect(
        service.resolveClassAccess(
          { id: 'teacher-1', roles: [StaffRole.teacher, StaffRole.admin] },
          'class-1',
        ),
      ).resolves.toMatchObject({ mode: 'admin', isAdmin: true });
    });

    it('work access: gia sư đã nghỉ dạy → 403 có lý do riêng', async () => {
      staff('teacher-1', [StaffRole.teacher]);
      mockPrisma.classTeacher.findUnique.mockResolvedValue({
        teacherId: 'teacher-1',
        status: 'inactive',
      });

      const promise = service.resolveClassWorkAccess(
        'user-1',
        UserRole.staff,
        'class-1',
      );
      await expect(promise).rejects.toBeInstanceOf(
        FormerClassTeacherForbiddenException,
      );
      await expect(promise).rejects.toThrow(
        FORMER_CLASS_TEACHER_READONLY_MESSAGE,
      );
    });

    it('work access: gia sư đang dạy (status null) → isClassTeacher', async () => {
      staff('teacher-1', [StaffRole.teacher]);
      mockPrisma.classTeacher.findUnique.mockResolvedValue({
        teacherId: 'teacher-1',
        status: null,
      });

      await expect(
        service.resolveClassWorkAccess('user-1', UserRole.staff, 'class-1'),
      ).resolves.toMatchObject({ isClassTeacher: true, isClassManager: false });
    });

    it('work access: đã nghỉ dạy + Quản lý lớp → quyền Quản lý lớp, không cờ gia sư', async () => {
      staff('teacher-1', [StaffRole.teacher, StaffRole.training]);
      mockPrisma.classTeacher.findUnique.mockResolvedValue({
        teacherId: 'teacher-1',
        status: 'inactive',
      });
      mockPrisma.class.findFirst.mockResolvedValue({ id: 'class-1' });

      const access = await service.resolveClassWorkAccess(
        'user-1',
        UserRole.staff,
        'class-1',
      );
      expect(access).toMatchObject({
        isClassTeacher: false,
        isClassManager: true,
      });
      expect(canWorkOnClassSession(access, 'teacher-other')).toBe(true);
    });

    it('work access: chưa từng dạy → 403 chung (không phải lý do nghỉ dạy)', async () => {
      staff('teacher-1', [StaffRole.teacher]);
      mockPrisma.classTeacher.findUnique.mockResolvedValue(null);

      await expect(
        service.resolveClassWorkAccess('user-1', UserRole.staff, 'class-1'),
      ).rejects.toThrow(
        'Chỉ Admin, gia sư của lớp hoặc Quản lý lớp mới được thao tác trên lớp này.',
      );
    });

    it('assertClassTeachingAccess giữ lý do nghỉ dạy, người ngoài nhận message của route', async () => {
      staff('teacher-1', [StaffRole.teacher]);
      mockPrisma.classTeacher.findUnique.mockResolvedValueOnce({
        teacherId: 'teacher-1',
        status: 'inactive',
      });
      await expect(
        service.assertClassTeachingAccess(
          'user-1',
          UserRole.staff,
          'class-1',
          'Không được chấm.',
        ),
      ).rejects.toThrow(FORMER_CLASS_TEACHER_READONLY_MESSAGE);

      mockPrisma.classTeacher.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.assertClassTeachingAccess(
          'user-1',
          UserRole.staff,
          'class-1',
          'Không được chấm.',
        ),
      ).rejects.toThrow('Không được chấm.');
    });

    it('assertNotFormerTeacherView chỉ chặn mode former_teacher', () => {
      expect(() => assertNotFormerTeacherView('former_teacher')).toThrow(
        FORMER_CLASS_TEACHER_READONLY_MESSAGE,
      );
      for (const mode of [
        'admin',
        'teacher',
        'customer_care',
        'training_manager',
        'training_head',
      ] as const) {
        expect(() => assertNotFormerTeacherView(mode)).not.toThrow();
      }
    });
  });
});
