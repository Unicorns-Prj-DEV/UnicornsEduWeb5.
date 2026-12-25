import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from 'generated/client';
import { StaffRole, StaffStatus, UserRole } from 'generated/enums';
import {
  ActionHistoryService,
  type ActionHistoryActor,
} from 'src/action-history/action-history.service';
import { AuthIdentityCacheService } from 'src/auth/auth-identity-cache.service';
import type { JwtPayload } from 'src/auth/decorators/current-user.decorator';
import { PRIVILEGED_STAFF_ROLES } from 'src/common/staff-role-policy';
import { getUserFullNameFromParts } from 'src/common/user-name.util';
import { releaseCustomerCareAssignmentsOnRoleRemovalInTx } from 'src/customer-care/customer-care-role-release';
import type {
  LessonPlanTeamCandidatePageDto,
  LessonPlanTeamCandidateQueryDto,
  LessonPlanTeamListQueryDto,
  LessonPlanTeamPageDto,
  LessonPlanTeamRolesResultDto,
  UpdateLessonPlanTeamRolesDto,
} from 'src/dtos/lesson-plan-team.dto';
import { FixedSalarySettingsService } from 'src/fixed-salary-settings/fixed-salary-settings.service';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  LESSON_PLAN_HEAD_MANAGEABLE_ROLES,
  pickLessonPlanTeamRoles,
  planLessonPlanHeadRoleChange,
} from 'src/staff/lesson-plan-head-role-policy';
import { buildNameSearchWhere } from 'src/staff/staff-name-search';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export const LESSON_PLAN_TEAM_FORBIDDEN_MESSAGE =
  'Chỉ Trưởng ban Chuyên môn đang hoạt động (hoặc Admin) được xem đội Ban Chuyên môn.';

/**
 * Bật/tắt role Ban Chuyên môn (25/12/2026): chỉ Trưởng ban Chuyên môn đang
 * hoạt động — Admin không có role trưởng bị từ chối như Trưởng ban Đào tạo /
 * Trưởng phòng Sale & CSKH (Admin chỉnh role ở form nhân sự Admin).
 */
export const LESSON_PLAN_TEAM_ROLE_EDIT_FORBIDDEN_MESSAGE =
  'Chỉ Trưởng ban Chuyên môn đang hoạt động được bật/tắt role Ban Chuyên môn.';

type LessonPlanTeamViewer = Pick<JwtPayload, 'id' | 'email' | 'roleType'>;

/**
 * Ứng viên bật role: đang hoạt động, chưa có `lesson_plan`, không Admin / role
 * trưởng (cùng luật `ROLE_CANDIDATE_WHERE` của Trưởng ban Đào tạo).
 */
const ROLE_CANDIDATE_WHERE: Prisma.StaffInfoWhereInput = {
  status: StaffStatus.active,
  NOT: [
    { roles: { hasSome: [...LESSON_PLAN_HEAD_MANAGEABLE_ROLES] } },
    { roles: { hasSome: [...PRIVILEGED_STAFF_ROLES] } },
    { user: { is: { roleType: UserRole.admin } } },
  ],
};

function clampPaging(query: { page?: number; limit?: number }) {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(MAX_LIMIT, Math.max(1, query.limit ?? DEFAULT_LIMIT));
  return { page, limit, skip: (page - 1) * limit };
}

function toAuditActor(viewer: LessonPlanTeamViewer): ActionHistoryActor {
  return {
    userId: viewer.id,
    userEmail: viewer.email,
    roleType: viewer.roleType,
  };
}

/**
 * Cấp dưới của Trưởng ban Chuyên môn dưới dạng Prisma where (khớp
 * `isLessonPlanHeadSubordinate`): có `lesson_plan`, không Admin / role trưởng,
 * không phải tài khoản admin hệ thống, không phải chính người xem.
 */
export function buildLessonPlanHeadSubordinateWhere(
  actorStaffId: string | null,
): Prisma.StaffInfoWhereInput {
  return {
    roles: { hasSome: [...LESSON_PLAN_HEAD_MANAGEABLE_ROLES] },
    NOT: [
      { roles: { hasSome: [...PRIVILEGED_STAFF_ROLES] } },
      { user: { is: { roleType: UserRole.admin } } },
      ...(actorStaffId ? [{ id: actorStaffId }] : []),
    ],
  };
}

/**
 * `/staff/staffs` của Trưởng ban Chuyên môn (12/2026): danh sách cấp dưới.
 * Sản phẩm từng người đọc qua `GET /lesson-output-stats/staff/:staffId` (đã
 * thu hẹp về cấp dưới cho Trưởng ban Chuyên môn, tổng chưa thanh toán `null`).
 */
@Injectable()
export class LessonPlanTeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly actionHistoryService: ActionHistoryService,
    private readonly authIdentityCacheService: AuthIdentityCacheService,
    private readonly fixedSalarySettingsService: FixedSalarySettingsService,
  ) {}

  async resolveViewer(
    viewer: Pick<JwtPayload, 'id' | 'roleType'>,
  ): Promise<{ staffId: string | null }> {
    if (viewer.roleType === UserRole.admin) {
      const staff = await this.prisma.staffInfo.findUnique({
        where: { userId: viewer.id },
        select: { id: true },
      });
      return { staffId: staff?.id ?? null };
    }
    const staff = await this.prisma.staffInfo.findUnique({
      where: { userId: viewer.id },
      select: { id: true, roles: true, status: true },
    });
    if (staff?.roles.includes(StaffRole.admin)) {
      return { staffId: staff.id };
    }
    if (
      !staff ||
      staff.status !== StaffStatus.active ||
      !staff.roles.includes(StaffRole.lesson_plan_head)
    ) {
      throw new ForbiddenException(LESSON_PLAN_TEAM_FORBIDDEN_MESSAGE);
    }
    return { staffId: staff.id };
  }

  async listMembers(
    viewer: Pick<JwtPayload, 'id' | 'roleType'>,
    query: LessonPlanTeamListQueryDto = {},
  ): Promise<LessonPlanTeamPageDto> {
    const { staffId } = await this.resolveViewer(viewer);
    const { page, limit, skip } = clampPaging(query);
    const where: Prisma.StaffInfoWhereInput = {
      AND: [
        buildLessonPlanHeadSubordinateWhere(staffId),
        query.status ? { status: query.status } : {},
        buildNameSearchWhere(query.search),
      ],
    };

    const [total, rows] = await Promise.all([
      this.prisma.staffInfo.count({ where }),
      this.prisma.staffInfo.findMany({
        where,
        select: {
          id: true,
          status: true,
          roles: true,
          user: { select: { first_name: true, last_name: true } },
          _count: { select: { lessonOutputs: true } },
        },
        orderBy: [{ status: 'asc' }, { user: { first_name: 'asc' } }],
        skip,
        take: limit,
      }),
    ]);

    return {
      data: rows.map((row) => ({
        id: row.id,
        fullName: getUserFullNameFromParts(row.user) ?? row.id,
        status: row.status,
        outputCount: row._count.lessonOutputs,
        // Chỉ một bit — không lộ role khác là gì.
        hasOtherRoles: row.roles.some(
          (role) => !LESSON_PLAN_HEAD_MANAGEABLE_ROLES.includes(role),
        ),
      })),
      meta: { total, page, limit },
    };
  }

  /** Người bật/tắt role: staff đang hoạt động mang `lesson_plan_head`. */
  private async resolveRoleEditor(
    viewer: Pick<JwtPayload, 'id'>,
  ): Promise<string> {
    const staff = await this.prisma.staffInfo.findUnique({
      where: { userId: viewer.id },
      select: { id: true, roles: true, status: true },
    });
    if (
      !staff ||
      staff.status !== StaffStatus.active ||
      !staff.roles.includes(StaffRole.lesson_plan_head)
    ) {
      throw new ForbiddenException(
        LESSON_PLAN_TEAM_ROLE_EDIT_FORBIDDEN_MESSAGE,
      );
    }
    return staff.id;
  }

  /**
   * `GET /lesson-plan-team/role-candidates` (25/12/2026): nhân sự có thể bật
   * role Ban Chuyên môn. Chỉ id + họ tên.
   */
  async listRoleCandidates(
    viewer: Pick<JwtPayload, 'id'>,
    query: LessonPlanTeamCandidateQueryDto = {},
  ): Promise<LessonPlanTeamCandidatePageDto> {
    const actorStaffId = await this.resolveRoleEditor(viewer);
    const { page, limit, skip } = clampPaging(query);
    const where: Prisma.StaffInfoWhereInput = {
      AND: [
        ROLE_CANDIDATE_WHERE,
        { id: { not: actorStaffId } },
        buildNameSearchWhere(query.search),
      ],
    };

    const [total, rows] = await Promise.all([
      this.prisma.staffInfo.count({ where }),
      this.prisma.staffInfo.findMany({
        where,
        select: {
          id: true,
          user: { select: { first_name: true, last_name: true } },
        },
        orderBy: [{ user: { first_name: 'asc' } }, { id: 'asc' }],
        skip,
        take: limit,
      }),
    ]);

    return {
      data: rows.map((row) => ({
        id: row.id,
        fullName: getUserFullNameFromParts(row.user) ?? row.id,
      })),
      meta: { total, page, limit },
    };
  }

  /**
   * `PATCH /lesson-plan-team/members/:staffId/roles` (25/12/2026): Trưởng ban
   * Chuyên môn bật/tắt role `lesson_plan` (cùng khuôn
   * `StaffService.updateStaffTrainingRoles`). Tắt role: mức đè lương cứng /
   * % vận hành của role bị xoá + ghi action_history (dùng chung
   * `syncStaffRoleOverridesInTx`); khoản đã chốt/đã trả giữ nguyên; không
   * cascade công việc / sản phẩm giáo án.
   */
  async updateMemberRoles(
    viewer: LessonPlanTeamViewer,
    staffId: string,
    data: UpdateLessonPlanTeamRolesDto,
  ): Promise<LessonPlanTeamRolesResultDto> {
    const actorStaffId = await this.resolveRoleEditor(viewer);
    const target = await this.prisma.staffInfo.findUnique({
      where: { id: staffId },
      select: {
        id: true,
        roles: true,
        userId: true,
        user: {
          select: {
            first_name: true,
            last_name: true,
            accountHandle: true,
            email: true,
            roleType: true,
          },
        },
      },
    });
    if (!target) {
      throw new NotFoundException('Không tìm thấy nhân sự.');
    }

    const plan = planLessonPlanHeadRoleChange({
      actorStaffId,
      targetStaffId: target.id,
      targetRoles: target.roles,
      targetIsAdminAccount: target.user?.roleType === UserRole.admin,
      requestedRoles: data.roles,
    });
    if (plan.added.length === 0 && plan.removed.length === 0) {
      return { id: target.id, roles: pickLessonPlanTeamRoles(target.roles) };
    }

    const actor = toAuditActor(viewer);
    await this.prisma.$transaction(async (tx) => {
      await tx.staffInfo.update({
        where: { id: target.id },
        data: { roles: plan.nextRoles },
        select: { id: true },
      });

      // Plan chỉ đổi `lesson_plan` nên không chạm customer_care — gọi để mọi
      // đường ghi role đi chung một luật (như Trưởng ban Đào tạo).
      await releaseCustomerCareAssignmentsOnRoleRemovalInTx(tx, {
        staffId: target.id,
        previousRoles: target.roles,
        nextRoles: plan.nextRoles,
      });

      await this.actionHistoryService.recordUpdate(tx, {
        actor,
        entityType: 'staff',
        entityId: target.id,
        description: 'Trưởng ban Chuyên môn chỉnh role nhân sự',
        beforeValue: { roles: target.roles },
        afterValue: { roles: plan.nextRoles },
      });

      if (plan.removed.length > 0) {
        await this.fixedSalarySettingsService.syncStaffRoleOverridesInTx(tx, {
          staffId: target.id,
          nextRoles: plan.nextRoles,
          items: [],
          staff: target,
          actor,
        });
      }
    });

    if (target.userId) {
      this.authIdentityCacheService.invalidateUser(target.userId);
    }
    return { id: target.id, roles: pickLessonPlanTeamRoles(plan.nextRoles) };
  }
}
