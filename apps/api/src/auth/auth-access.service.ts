import { hasSaleCsHeadAccess } from 'src/common/sale-cs-head-access';
import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  StaffRole,
  StaffStatus,
  StudentStatus,
  UserRole,
} from 'generated/enums';
import {
  isActiveStaffProfile,
  isActiveStudentProfile,
} from 'src/common/profile-status.policy';
import { LmsProfileService } from 'src/lms-profile/lms-profile.service';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  hasRequiredUniojMentorLink,
  isUniojMentorLinkRequiredSwitchOn,
} from 'src/unioj-mentor-sync/unioj-mentor-sync.events';
import { AuthIdentityCacheService } from './auth-identity-cache.service';
import type {
  CachedAuthIdentity,
  RequestWithResolvedAuthContext,
} from './auth-request-context';
import { STAFF_DATA_CONSENT_VERSION } from './constants';

export type AuthWorkspace = 'admin' | 'staff' | 'student';
export type AdminAccessTier =
  | 'full'
  | 'sale_customer_care_head'
  | 'accountant'
  | 'lesson_plan_head'
  | null;

export interface ResolvedAuthAccess {
  effectiveRoleTypes: UserRole[];
  staffRoles: StaffRole[];
  hasStaffProfile: boolean;
  hasStudentProfile: boolean;
  staffProfileComplete: boolean;
  availableWorkspaces: AuthWorkspace[];
  defaultWorkspace: AuthWorkspace | null;
  preferredRedirect: string;
  access: {
    admin: {
      canAccess: boolean;
      tier: AdminAccessTier;
    };
    staff: {
      canAccess: boolean;
      profileComplete: boolean;
      /**
       * Nhân sự ngừng hoạt động (`staff_info.status = inactive`, tài khoản chưa
       * khoá): vào Trang nhân sự ở chế độ chỉ xem phần của mình; mất mọi quyền
       * theo role (`staffRoles = []`, RolesGuard bỏ role `staff`).
       */
      selfReadOnly: boolean;
    };
    student: {
      canAccess: boolean;
    };
  };
}

type StaffProfileForAccess = {
  id: string;
  status: StaffStatus;
  cccdNumber: string | null;
  ethnicity: string | null;
  gender: string | null;
  currentAddress: string | null;
  cccdIssuedDate: Date | string | null;
  cccdIssuedPlace: string | null;
  birthDate: Date | string | null;
  university: string | null;
  highSchool: string | null;
  bankAccount: string | null;
  bankQrLink: string | null;
  _count?: { achievements: number };
  /** Thành tích nổi bật (lấy tối đa 1 dòng `isHighlight`). */
  achievements?: Array<{ id: string; imagePath: string | null }>;
};

type StudentProfileForAccess = {
  id: string;
  status: StudentStatus;
};

type StaffConsentForAccess = {
  dataProcessingConsentAcceptedAt: Date | string | null;
  dataProcessingConsentVersion: string | null;
};

function appendUniqueRole(roles: UserRole[], role: UserRole) {
  if (!roles.includes(role)) {
    roles.push(role);
  }
}

function isValidCccd(value: string | null | undefined) {
  return typeof value === 'string' && /^\d{12}$/.test(value.trim());
}

function hasText(value: string | Date | null | undefined) {
  if (value instanceof Date) {
    return true;
  }

  return typeof value === 'string' && value.trim().length > 0;
}

function isStaffProfileComplete(
  staff: StaffProfileForAccess | null,
  avatarPath: string | null | undefined,
) {
  if (!staff) {
    return false;
  }

  return (
    hasText(avatarPath) &&
    isValidCccd(staff.cccdNumber) &&
    hasText(staff.ethnicity) &&
    hasText(staff.gender) &&
    hasText(staff.currentAddress) &&
    hasText(staff.cccdIssuedDate) &&
    hasText(staff.cccdIssuedPlace) &&
    hasText(staff.birthDate) &&
    hasText(staff.university) &&
    hasText(staff.highSchool) &&
    hasText(staff.bankAccount) &&
    hasText(staff.bankQrLink)
  );
}

/**
 * Gia sư (`teacher`) phải có ít nhất 1 thành tích, đã chọn thành tích nổi bật
 * và thành tích nổi bật đã có ảnh minh chứng thì hồ sơ mới tính là đủ. Sao
 * gắn được trước khi có ảnh; gate này mới là chỗ đòi minh chứng
 * (ADR 2026-11-11-staff-achievement-star-first).
 */
export function hasRequiredStaffAchievements(
  staffRoles: StaffRole[],
  achievementCount: number,
  hasHighlightAchievement: boolean,
  hasHighlightAchievementProof: boolean,
) {
  return (
    !staffRoles.includes(StaffRole.teacher) ||
    (achievementCount > 0 &&
      hasHighlightAchievement &&
      hasHighlightAchievementProof)
  );
}

function hasCurrentStaffDataConsent(consent: StaffConsentForAccess) {
  return (
    hasText(consent.dataProcessingConsentAcceptedAt) &&
    consent.dataProcessingConsentVersion === STAFF_DATA_CONSENT_VERSION
  );
}

function resolveAdminTier(
  roleType: UserRole,
  staffRoles: StaffRole[],
): AdminAccessTier {
  if (roleType === UserRole.admin || staffRoles.includes(StaffRole.admin)) {
    return 'full';
  }

  if (hasSaleCsHeadAccess(staffRoles)) {
    return 'sale_customer_care_head';
  }

  if (
    staffRoles.includes(StaffRole.accountant_income) ||
    staffRoles.includes(StaffRole.accountant_expense)
  ) {
    return 'accountant';
  }

  if (staffRoles.includes(StaffRole.lesson_plan_head)) {
    return 'lesson_plan_head';
  }

  return null;
}

function resolveDefaultWorkspace(
  roleType: UserRole,
  hasStaffWorkspace: boolean,
  canAccessStudentWorkspace: boolean,
): AuthWorkspace | null {
  if (roleType === UserRole.admin) {
    return 'admin';
  }

  if (roleType === UserRole.student && canAccessStudentWorkspace) {
    return 'student';
  }

  if (hasStaffWorkspace) {
    return 'staff';
  }

  if (canAccessStudentWorkspace) {
    return 'student';
  }

  return null;
}

function resolvePreferredRedirect(
  roleType: UserRole,
  hasStaffProfile: boolean,
  canAccessStudentWorkspace: boolean,
  staffSelfReadOnly: boolean,
) {
  if (roleType === UserRole.admin) {
    return '/admin/dashboard';
  }

  if (roleType === UserRole.student) {
    return canAccessStudentWorkspace ? '/student' : '/user-profile';
  }

  if (hasStaffProfile) {
    return '/staff';
  }

  // Ngừng hoạt động: chỉ còn trang hồ sơ / thu nhập của chính mình.
  if (staffSelfReadOnly) {
    return '/staff/profile';
  }

  if (canAccessStudentWorkspace) {
    return '/student';
  }

  return '/';
}

@Injectable()
export class AuthAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authIdentityCacheService: AuthIdentityCacheService,
    @Optional() private readonly lmsProfile?: LmsProfileService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  /**
   * Gia sư phải có liên kết mentor OJ `linked`: chỉ instance IT + `UNIOJ_MENTOR_SYNC_ENABLED`
   * + `UNIOJ_MENTOR_LINK_REQUIRED` (bật đồng bộ thôi thì liên kết vẫn là tuỳ chọn).
   */
  get uniojMentorLinkRequired(): boolean {
    return Boolean(
      this.lmsProfile?.isIt &&
      this.config &&
      isUniojMentorLinkRequiredSwitchOn(this.config),
    );
  }

  async resolveForUserId(
    userId: string,
    request?: RequestWithResolvedAuthContext,
  ): Promise<ResolvedAuthAccess | null> {
    if (request?.resolvedAuthAccess) {
      return request.resolvedAuthAccess;
    }

    const user = await this.authIdentityCacheService.getAuthIdentity(
      userId,
      request,
    );

    if (!user) {
      if (request) {
        request.resolvedAuthAccess = null;
      }
      return null;
    }

    return this.resolveForIdentity(user, request);
  }

  async resolveForIdentity(
    user: CachedAuthIdentity,
    request?: RequestWithResolvedAuthContext,
  ): Promise<ResolvedAuthAccess> {
    if (request?.resolvedAuthAccess) {
      return request.resolvedAuthAccess;
    }

    const profileLinks = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: {
        dataProcessingConsentAcceptedAt: true,
        dataProcessingConsentVersion: true,
        staffInfo: {
          select: {
            id: true,
            status: true,
            cccdNumber: true,
            ethnicity: true,
            gender: true,
            currentAddress: true,
            cccdIssuedDate: true,
            cccdIssuedPlace: true,
            birthDate: true,
            university: true,
            highSchool: true,
            bankAccount: true,
            bankQrLink: true,
            _count: { select: { achievements: true } },
            achievements: {
              where: { isHighlight: true },
              select: { id: true, imagePath: true },
              take: 1,
            },
            uniojMentorLink: { select: { status: true } },
          },
        },
        studentInfo: { select: { id: true, status: true } },
      },
    });

    const staffProfile = profileLinks?.staffInfo ?? null;
    const studentProfile =
      (profileLinks?.studentInfo as StudentProfileForAccess | null) ?? null;
    const hasStaffProfile = Boolean(
      staffProfile?.id && isActiveStaffProfile(staffProfile.status),
    );
    const hasStudentProfile = Boolean(
      studentProfile?.id && isActiveStudentProfile(studentProfile.status),
    );
    const isExplicitlyInactiveStudent = Boolean(
      studentProfile?.id && !isActiveStudentProfile(studentProfile.status),
    );
    const canAccessStudentWorkspace =
      hasStudentProfile ||
      (user.roleType === UserRole.student && !isExplicitlyInactiveStudent);
    // 24/12/2026: ngừng hoạt động ≠ khoá tài khoản. Người có hồ sơ nhân sự
    // inactive vẫn vào Trang nhân sự chỉ để xem phần của mình; không role nào.
    const staffSelfReadOnly =
      Boolean(staffProfile?.id && !isActiveStaffProfile(staffProfile.status)) &&
      user.roleType !== UserRole.admin &&
      user.roleType !== UserRole.guest;
    const staffRoles = hasStaffProfile
      ? await this.authIdentityCacheService.getStaffRoles(user.id, request)
      : [];
    const adminTier = resolveAdminTier(user.roleType, staffRoles);
    const canBypassStaffWorkspaceProfile = adminTier === 'full';
    const effectiveRoleTypes: UserRole[] = [];

    if (user.roleType !== UserRole.guest) {
      appendUniqueRole(effectiveRoleTypes, user.roleType);
      if (hasStaffProfile) {
        appendUniqueRole(effectiveRoleTypes, UserRole.staff);
      }
      if (hasStudentProfile) {
        appendUniqueRole(effectiveRoleTypes, UserRole.student);
      }
      if (adminTier === 'full') {
        appendUniqueRole(effectiveRoleTypes, UserRole.admin);
      }
    } else {
      appendUniqueRole(effectiveRoleTypes, UserRole.guest);
    }

    const availableWorkspaces: AuthWorkspace[] = [];
    if (adminTier !== null) {
      availableWorkspaces.push('admin');
    }
    if (
      hasStaffProfile ||
      canBypassStaffWorkspaceProfile ||
      staffSelfReadOnly
    ) {
      availableWorkspaces.push('staff');
    }
    if (canAccessStudentWorkspace) {
      availableWorkspaces.push('student');
    }

    const defaultWorkspace = resolveDefaultWorkspace(
      user.roleType,
      hasStaffProfile || staffSelfReadOnly,
      canAccessStudentWorkspace,
    );
    const preferredRedirect = resolvePreferredRedirect(
      user.roleType,
      hasStaffProfile,
      canAccessStudentWorkspace,
      staffSelfReadOnly,
    );
    const staffProfileComplete =
      hasStaffProfile &&
      isStaffProfileComplete(staffProfile, user.avatarPath) &&
      hasRequiredStaffAchievements(
        staffRoles,
        staffProfile?._count?.achievements ?? 0,
        (staffProfile?.achievements?.length ?? 0) > 0,
        Boolean(staffProfile?.achievements?.[0]?.imagePath),
      ) &&
      hasRequiredUniojMentorLink(
        this.uniojMentorLinkRequired,
        staffRoles,
        staffProfile?.uniojMentorLink?.status,
      ) &&
      hasCurrentStaffDataConsent({
        dataProcessingConsentAcceptedAt:
          profileLinks?.dataProcessingConsentAcceptedAt ?? null,
        dataProcessingConsentVersion:
          profileLinks?.dataProcessingConsentVersion ?? null,
      });

    const access: ResolvedAuthAccess = {
      effectiveRoleTypes,
      staffRoles,
      hasStaffProfile,
      hasStudentProfile,
      staffProfileComplete,
      availableWorkspaces,
      defaultWorkspace,
      preferredRedirect,
      access: {
        admin: {
          canAccess: adminTier !== null,
          tier: adminTier,
        },
        staff: {
          canAccess:
            hasStaffProfile ||
            canBypassStaffWorkspaceProfile ||
            staffSelfReadOnly,
          profileComplete: staffProfileComplete,
          selfReadOnly: staffSelfReadOnly,
        },
        student: {
          canAccess: canAccessStudentWorkspace,
        },
      },
    };

    if (request) {
      request.resolvedAuthAccess = access;
    }

    return access;
  }
}
