jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaServiceMock {},
}));

import {
  StaffRole,
  StaffStatus,
  StudentStatus,
  UserRole,
} from '../../generated/enums';
import { AuthAccessService } from './auth-access.service';

describe('AuthAccessService', () => {
  const currentConsent = {
    dataProcessingConsentAcceptedAt: new Date('2026-05-19T00:00:00.000Z'),
    dataProcessingConsentVersion: '2026-05-19',
  };
  const missingConsent = {
    dataProcessingConsentAcceptedAt: null,
    dataProcessingConsentVersion: null,
  };

  const completeStaffInfo = {
    id: 'staff-1',
    status: StaffStatus.active,
    cccdNumber: '012345678901',
    cccdIssuedDate: new Date('2026-01-01T00:00:00.000Z'),
    cccdIssuedPlace: 'Ha Noi',
    birthDate: new Date('2000-01-01T00:00:00.000Z'),
    university: 'UE University',
    highSchool: 'UE High',
    bankAccount: '123456789',
    bankQrLink: 'qr-link',
    ethnicity: 'Kinh',
    gender: 'male',
    currentAddress: 'Ha Noi',
  };

  const prisma = {
    user: {
      findUnique: jest.fn(),
    },
  };
  const authIdentityCacheService = {
    getAuthIdentity: jest.fn(),
    getStaffRoles: jest.fn(),
  };

  let service: AuthAccessService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthAccessService(
      prisma as never,
      authIdentityCacheService as never,
    );
  });

  it('unions primary, linked staff, linked student, and full admin access', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...currentConsent,
      staffInfo: completeStaffInfo,
      studentInfo: { id: 'student-1', status: StudentStatus.active },
    });
    authIdentityCacheService.getStaffRoles.mockResolvedValue([StaffRole.admin]);

    await expect(
      service.resolveForIdentity({
        id: 'user-1',
        email: 'overlap@example.com',
        accountHandle: 'overlap',
        roleType: UserRole.student,
        status: 'active',
        emailVerified: true,
        avatarPath: 'users/user-1/avatar',
        requiresPasswordSetup: false,
      }),
    ).resolves.toEqual({
      effectiveRoleTypes: [UserRole.student, UserRole.staff, UserRole.admin],
      staffRoles: [StaffRole.admin],
      hasStaffProfile: true,
      hasStudentProfile: true,
      staffProfileComplete: true,
      availableWorkspaces: ['admin', 'staff', 'student'],
      defaultWorkspace: 'student',
      preferredRedirect: '/student',
      access: {
        admin: { canAccess: true, tier: 'full' },
        staff: { canAccess: true, profileComplete: true, selfReadOnly: false },
        student: { canAccess: true },
      },
    });
    expect(authIdentityCacheService.getStaffRoles).toHaveBeenCalledWith(
      'user-1',
      undefined,
    );
  });

  it.each([
    [0, null, false],
    [1, null, false],
    // Sao trước, minh chứng sau: có sao nhưng dòng sao chưa có ảnh vẫn bị chặn.
    [1, '', false],
    [1, 'staff/x/ach.png', true],
  ])(
    'requires teacher staff to have achievements + highlight with proof (count=%i, highlightImage=%s -> complete=%s)',
    async (achievementCount, highlightImagePath, expectedComplete) => {
      prisma.user.findUnique.mockResolvedValue({
        ...currentConsent,
        staffInfo: {
          ...completeStaffInfo,
          _count: { achievements: achievementCount },
          achievements:
            highlightImagePath === null
              ? []
              : [
                  {
                    id: 'ach-highlight',
                    imagePath: highlightImagePath || null,
                  },
                ],
        },
        studentInfo: null,
      });
      authIdentityCacheService.getStaffRoles.mockResolvedValue([
        StaffRole.teacher,
      ]);

      await expect(
        service.resolveForIdentity({
          id: 'user-teacher',
          email: 'teacher@example.com',
          accountHandle: 'teacher',
          roleType: UserRole.staff,
          status: 'active',
          emailVerified: true,
          avatarPath: 'users/user-teacher/avatar',
          requiresPasswordSetup: false,
        }),
      ).resolves.toMatchObject({
        staffProfileComplete: expectedComplete,
        access: { staff: { profileComplete: expectedComplete } },
      });
    },
  );

  it.each([
    // [isIt, syncOn, requiredOn, linkStatus, expectedComplete]
    [true, true, true, 'linked', true],
    [true, true, true, 'pending', false],
    [true, true, true, 'declined', false],
    [true, true, true, null, false],
    // Bước rollout 1: đồng bộ bật, chưa bắt buộc → gia sư chưa liên kết vẫn vào được.
    [true, true, false, null, true],
    // Bắt buộc mà đồng bộ tắt → không áp (không thể liên kết khi đồng bộ tắt).
    [true, false, true, null, true],
    [true, false, false, null, true],
    [false, true, true, null, true],
  ] as const)(
    'IT=%s + sync=%s + required=%s: teacher mentor link %s -> complete=%s',
    async (isIt, syncOn, requiredOn, linkStatus, expectedComplete) => {
      const env: Record<string, string | undefined> = {
        UNIOJ_MENTOR_SYNC_ENABLED: syncOn ? 'true' : undefined,
        UNIOJ_MENTOR_LINK_REQUIRED: requiredOn ? 'true' : undefined,
      };
      const gated = new AuthAccessService(
        prisma as never,
        authIdentityCacheService as never,
        { isIt } as never,
        { get: (key: string) => env[key] } as never,
      );
      prisma.user.findUnique.mockResolvedValue({
        ...currentConsent,
        staffInfo: {
          ...completeStaffInfo,
          _count: { achievements: 1 },
          achievements: [{ id: 'ach-highlight', imagePath: 'staff/x/a.png' }],
          uniojMentorLink: linkStatus ? { status: linkStatus } : null,
        },
        studentInfo: null,
      });
      authIdentityCacheService.getStaffRoles.mockResolvedValue([
        StaffRole.teacher,
      ]);

      await expect(
        gated.resolveForIdentity({
          id: 'user-teacher',
          email: 'teacher@example.com',
          accountHandle: 'teacher',
          roleType: UserRole.staff,
          status: 'active',
          emailVerified: true,
          avatarPath: 'users/user-teacher/avatar',
          requiresPasswordSetup: false,
        }),
      ).resolves.toMatchObject({
        staffProfileComplete: expectedComplete,
        access: { staff: { profileComplete: expectedComplete } },
      });
    },
  );

  it.each([StaffRole.accountant_income, StaffRole.accountant_expense])(
    'uses staff as the login landing workspace and keeps accountant tier for %s',
    async (accountantRole) => {
      prisma.user.findUnique.mockResolvedValue({
        ...currentConsent,
        staffInfo: {
          ...completeStaffInfo,
          id: 'staff-2',
        },
        studentInfo: null,
      });
      authIdentityCacheService.getStaffRoles.mockResolvedValue([
        accountantRole,
      ]);

      await expect(
        service.resolveForIdentity({
          id: 'user-2',
          email: 'accountant@example.com',
          accountHandle: 'accountant',
          roleType: UserRole.staff,
          status: 'active',
          emailVerified: true,
          avatarPath: 'users/user-2/avatar',
          requiresPasswordSetup: false,
        }),
      ).resolves.toMatchObject({
        effectiveRoleTypes: [UserRole.staff],
        staffRoles: [accountantRole],
        hasStaffProfile: true,
        hasStudentProfile: false,
        staffProfileComplete: true,
        availableWorkspaces: ['admin', 'staff'],
        defaultWorkspace: 'staff',
        preferredRedirect: '/staff',
        access: {
          admin: { canAccess: true, tier: 'accountant' },
          staff: { canAccess: true, profileComplete: true },
          student: { canAccess: false },
        },
      });
    },
  );

  it('lets primary admin access staff workspace without a staff profile', async () => {
    prisma.user.findUnique.mockResolvedValue({
      staffInfo: null,
      studentInfo: null,
    });

    await expect(
      service.resolveForIdentity({
        id: 'admin-1',
        email: 'admin@example.com',
        accountHandle: 'admin',
        roleType: UserRole.admin,
        status: 'active',
        emailVerified: true,
        avatarPath: null,
        requiresPasswordSetup: false,
      }),
    ).resolves.toMatchObject({
      effectiveRoleTypes: [UserRole.admin],
      staffRoles: [],
      hasStaffProfile: false,
      hasStudentProfile: false,
      staffProfileComplete: false,
      availableWorkspaces: ['admin', 'staff'],
      defaultWorkspace: 'admin',
      preferredRedirect: '/admin/dashboard',
      access: {
        admin: { canAccess: true, tier: 'full' },
        staff: { canAccess: true, profileComplete: false },
        student: { canAccess: false },
      },
    });
    expect(authIdentityCacheService.getStaffRoles).not.toHaveBeenCalled();
  });

  it('does not grant staff workspace from primary role alone without a staff profile', async () => {
    prisma.user.findUnique.mockResolvedValue({
      staffInfo: null,
      studentInfo: { id: 'student-1', status: StudentStatus.active },
    });

    await expect(
      service.resolveForIdentity({
        id: 'user-2',
        email: 'staff-without-profile@example.com',
        accountHandle: 'staff-without-profile',
        roleType: UserRole.staff,
        status: 'active',
        emailVerified: true,
        avatarPath: null,
        requiresPasswordSetup: false,
      }),
    ).resolves.toMatchObject({
      effectiveRoleTypes: [UserRole.staff, UserRole.student],
      staffRoles: [],
      hasStaffProfile: false,
      hasStudentProfile: true,
      availableWorkspaces: ['student'],
      defaultWorkspace: 'student',
      preferredRedirect: '/student',
      access: {
        admin: { canAccess: false, tier: null },
        staff: { canAccess: false, profileComplete: false },
        student: { canAccess: true },
      },
    });
    expect(authIdentityCacheService.getStaffRoles).not.toHaveBeenCalled();
  });

  it('requires the current data consent version before a staff profile is complete', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...missingConsent,
      staffInfo: {
        ...completeStaffInfo,
        id: 'staff-3',
      },
      studentInfo: null,
    });
    authIdentityCacheService.getStaffRoles.mockResolvedValue([
      StaffRole.teacher,
    ]);

    await expect(
      service.resolveForIdentity({
        id: 'user-3',
        email: 'teacher@example.com',
        accountHandle: 'teacher',
        roleType: UserRole.staff,
        status: 'active',
        emailVerified: true,
        avatarPath: 'users/user-3/avatar',
        requiresPasswordSetup: false,
      }),
    ).resolves.toMatchObject({
      hasStaffProfile: true,
      staffProfileComplete: false,
      access: {
        staff: { canAccess: true, profileComplete: false },
      },
    });
  });

  it('requires avatar before a staff profile is complete', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...currentConsent,
      staffInfo: {
        ...completeStaffInfo,
        id: 'staff-4',
      },
      studentInfo: null,
    });
    authIdentityCacheService.getStaffRoles.mockResolvedValue([
      StaffRole.teacher,
    ]);

    await expect(
      service.resolveForIdentity({
        id: 'user-4',
        email: 'teacher-no-avatar@example.com',
        accountHandle: 'teacher-no-avatar',
        roleType: UserRole.staff,
        status: 'active',
        emailVerified: true,
        avatarPath: null,
        requiresPasswordSetup: false,
      }),
    ).resolves.toMatchObject({
      hasStaffProfile: true,
      staffProfileComplete: false,
      access: {
        staff: { canAccess: true, profileComplete: false },
      },
    });
  });

  // 24/12/2026: ngừng hoạt động ≠ khoá tài khoản — vẫn vào Trang nhân sự ở chế độ
  // chỉ xem phần của mình, nhưng không còn role / quyền quản trị nào.
  it('inactive staff profile → self-read-only staff workspace, no roles, no admin', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...currentConsent,
      staffInfo: {
        ...completeStaffInfo,
        id: 'staff-inactive',
        status: StaffStatus.inactive,
      },
      studentInfo: null,
    });

    await expect(
      service.resolveForIdentity({
        id: 'inactive-staff-user',
        email: 'inactive-staff@example.com',
        accountHandle: 'inactive-staff',
        roleType: UserRole.staff,
        status: 'active',
        emailVerified: true,
        avatarPath: 'users/inactive-staff-user/avatar',
        requiresPasswordSetup: false,
      }),
    ).resolves.toMatchObject({
      effectiveRoleTypes: [UserRole.staff],
      staffRoles: [],
      hasStaffProfile: false,
      hasStudentProfile: false,
      staffProfileComplete: false,
      availableWorkspaces: ['staff'],
      defaultWorkspace: 'staff',
      preferredRedirect: '/staff/profile',
      access: {
        admin: { canAccess: false, tier: null },
        staff: { canAccess: true, profileComplete: false, selfReadOnly: true },
        student: { canAccess: false },
      },
    });
    // Không đọc staff roles: người ngừng hoạt động không giữ quyền role nào.
    expect(authIdentityCacheService.getStaffRoles).not.toHaveBeenCalled();
  });

  it('inactive staff who is also an active student keeps the student workspace as default', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...currentConsent,
      staffInfo: {
        ...completeStaffInfo,
        id: 'staff-inactive',
        status: StaffStatus.inactive,
      },
      studentInfo: { id: 'student-1', status: StudentStatus.active },
    });

    await expect(
      service.resolveForIdentity({
        id: 'inactive-staff-student',
        email: 'inactive-staff-student@example.com',
        accountHandle: 'inactive-staff-student',
        roleType: UserRole.student,
        status: 'active',
        emailVerified: true,
        avatarPath: null,
        requiresPasswordSetup: false,
      }),
    ).resolves.toMatchObject({
      staffRoles: [],
      availableWorkspaces: ['staff', 'student'],
      defaultWorkspace: 'student',
      preferredRedirect: '/student',
      access: {
        staff: { canAccess: true, selfReadOnly: true },
        student: { canAccess: true },
      },
    });
  });

  it('admin roleType with an inactive staff profile is not self-read-only', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...currentConsent,
      staffInfo: {
        ...completeStaffInfo,
        id: 'staff-inactive',
        status: StaffStatus.inactive,
      },
      studentInfo: null,
    });

    await expect(
      service.resolveForIdentity({
        id: 'admin-user',
        email: 'admin@example.com',
        accountHandle: 'admin',
        roleType: UserRole.admin,
        status: 'active',
        emailVerified: true,
        avatarPath: null,
        requiresPasswordSetup: false,
      }),
    ).resolves.toMatchObject({
      access: {
        admin: { canAccess: true, tier: 'full' },
        staff: { selfReadOnly: false },
      },
    });
  });

  it('does not grant student workspace access from an inactive student profile', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...currentConsent,
      staffInfo: null,
      studentInfo: { id: 'student-inactive', status: StudentStatus.inactive },
    });

    await expect(
      service.resolveForIdentity({
        id: 'inactive-student-user',
        email: 'inactive-student@example.com',
        accountHandle: 'inactive-student',
        roleType: UserRole.student,
        status: 'active',
        emailVerified: true,
        avatarPath: null,
        requiresPasswordSetup: false,
      }),
    ).resolves.toMatchObject({
      effectiveRoleTypes: [UserRole.student],
      staffRoles: [],
      hasStaffProfile: false,
      hasStudentProfile: false,
      availableWorkspaces: [],
      defaultWorkspace: null,
      preferredRedirect: '/user-profile',
      access: {
        admin: { canAccess: false, tier: null },
        staff: { canAccess: false, profileComplete: false },
        student: { canAccess: false },
      },
    });
  });
});
