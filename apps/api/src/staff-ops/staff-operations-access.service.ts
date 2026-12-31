import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { StaffRole, UserRole } from '../../generated/enums';
import { PrismaService } from '../prisma/prisma.service';
import { hasAnyStaffRole } from '../common/staff-role-policy';
import { hasTrainingAccess } from '../common/training-access';
import {
  assertClassContentManage,
  assertClassContentView,
  resolveClassContentAccessLevel,
  type ClassContentAccessLevel,
} from '../common/class-content-access';
import {
  ACTIVE_CLASS_TEACHER_ASSIGNMENT,
  FormerClassTeacherForbiddenException,
  resolveClassTeacherStanding,
  type ClassTeacherStanding,
} from '../class/standing-teacher-filter';

export interface StaffOperationsActor {
  id: string;
  roles: StaffRole[];
}

export type StaffClassViewAccessMode =
  | 'admin'
  | 'teacher'
  | 'customer_care'
  | 'training_manager'
  /**
   * #277: Trưởng ban Đào tạo xem lớp không do mình dạy / quản lý — chỉ xem
   * (thông tin lớp, gia sư, lương gia sư theo lớp, lịch, lịch sử buổi không
   * tiền). Không phải quyền thao tác buổi: việc của gia sư đi qua
   * `resolveClassWorkAccess`, chấm bài / in đề chỉ nhận admin/teacher/
   * training_manager.
   */
  | 'training_head'
  /**
   * Gia sư đã nghỉ dạy lớp (CONTEXT «Nghỉ dạy theo lớp», 24/12/2026): còn dòng
   * `class_teachers` không active và không có role nào khác cho xem lớp. Chỉ
   * xem thông tin lớp + buổi do chính mình dạy; mọi thao tác → 403
   * `FORMER_CLASS_TEACHER_READONLY_MESSAGE`. Xét sau cùng nên người kiêm
   * Quản lý lớp / Trưởng ban / CSKH giữ mode của role đó (hợp quyền).
   */
  | 'former_teacher';

/**
 * 24/12/2026 — phạm vi **Trang Lịch** (`/staff/calendar`) theo hợp quyền:
 * lớp mình dạy ∪ lớp mình quản lý; Trưởng ban Đào tạo / Admin → mọi lớp.
 * Không còn chọn một "mode" duy nhất (ADR hợp quyền theo chức năng).
 */
export interface StaffCalendarScope {
  /** User admin hoặc staff role `admin`: mọi lớp, thấy học sinh. */
  isAdmin: boolean;
  /** Trưởng ban Đào tạo (hoặc Admin): mọi lớp đang chạy. */
  seesAllClasses: boolean;
  /** Mang role gia sư → lớp mình đang dạy (slot / buổi bù của mình). */
  teacherStaffId: string | null;
  /** Ban Đào tạo → lớp mình là Quản lý lớp (mọi slot của lớp). */
  trainingManagerStaffId: string | null;
}

export interface StaffClassAccess {
  mode: StaffClassViewAccessMode;
  /** Admin hệ thống hoặc staff mang role admin. */
  isAdmin: boolean;
  /**
   * Mang role gia sư và **đang** được giao dạy lớp (phân công active —
   * `ACTIVE_CLASS_TEACHER_ASSIGNMENT`). Gia sư đã nghỉ dạy lớp → `false`.
   */
  isClassTeacher: boolean;
  /** Ban Đào tạo được giao làm Quản lý lớp của lớp. */
  isClassManager: boolean;
  /**
   * #277: mang role Trưởng ban Đào tạo — xem mọi lớp (không học phí, không
   * trợ cấp từng buổi) và thấy lương mọi gia sư theo lớp. Admin → `false`.
   */
  isTrainingHead: boolean;
  /**
   * Mang role gia sư và còn dòng phân công **không active** trên lớp (đã nghỉ
   * dạy lớp). Chỉ để chọn cách redact; không cấp quyền thao tác.
   */
  isFormerClassTeacher?: boolean;
}

/**
 * #277 — Trưởng ban Đào tạo (biên bản 12/11/2026 mục 7). Admin không tính
 * (đã toàn quyền) để các nhánh redact không đụng góc nhìn Admin.
 */
export function isTrainingHeadActor(
  roles: readonly StaffRole[] | null | undefined,
): boolean {
  return (
    Boolean(roles?.includes(StaffRole.training_head)) &&
    !roles?.includes(StaffRole.admin)
  );
}

/**
 * Góc nhìn «quản lý» trên lớp (#276/#277): Quản lý lớp của lớp hoặc Trưởng ban
 * Đào tạo thấy lương mọi gia sư + mọi buổi (không tiền buổi, không học phí).
 */
export function seesClassAsTrainingManager(
  access: Pick<StaffClassAccess, 'isClassManager' | 'isTrainingHead'>,
): boolean {
  return access.isClassManager || access.isTrainingHead;
}

/**
 * Gia sư đã nghỉ dạy lớp chỉ xem thông tin lớp + buổi do mình dạy (CONTEXT
 * «Nghỉ dạy theo lớp»). Route xem dữ liệu khác của lớp (khảo sát, cảnh báo,
 * lịch bù, gia hạn…) gọi hàm này sau khi resolve view mode → 403 có lý do.
 */
export function assertNotFormerTeacherView(
  mode: StaffClassViewAccessMode,
): void {
  if (mode === 'former_teacher') {
    throw new FormerClassTeacherForbiddenException();
  }
}

export interface StaffClassWorkAccess {
  /** `staff_info.id` của actor; `null` với user admin không có hồ sơ staff. */
  staffId: string | null;
  isAdmin: boolean;
  isClassTeacher: boolean;
  isClassManager: boolean;
  /**
   * Actor mang role Trưởng ban Đào tạo (12/2026: được sửa ngày hiệu lực lịch
   * lớp như Admin). Không tự mở quyền vào lớp — vẫn phải là gia sư / Quản lý
   * lớp của lớp.
   */
  isTrainingHead?: boolean;
}

/** Admin hoặc Quản lý lớp làm được trên mọi buổi của lớp (#275). */
export function canWorkOnAllClassSessions(
  access: Pick<StaffClassWorkAccess, 'isAdmin' | 'isClassManager'>,
): boolean {
  return access.isAdmin || access.isClassManager;
}

/**
 * Phạm vi chỉnh gia sư + lương gia sư theo lớp (#276) — dùng cho thêm / cho
 * nghỉ gia sư và `PATCH /staff-ops/classes/:id/teacher-pay`.
 */
export interface StaffClassTeacherManagementScope {
  /**
   * `staff_info.id` của actor không phải Admin / Trưởng ban Đào tạo: không
   * được tự thêm / cho nghỉ chính mình. `null` với Admin và Trưởng ban
   * (01/01/2027). Lương dòng của chính mình thì sửa được
   * (đã bỏ khoá #276/#277 — 13/12/2026).
   */
  lockedTeacherId: string | null;
  isAdmin: boolean;
  /** Ban Đào tạo được giao làm Quản lý lớp của lớp. */
  isClassManager: boolean;
  /** #277: Trưởng ban Đào tạo — chỉnh gia sư + lương gia sư trên mọi lớp. */
  isTrainingHead: boolean;
}

/**
 * Ai được thêm / bớt gia sư và sửa lương gia sư theo lớp (biên bản 12/11/2026
 * mục 5.2 + 7): Admin, Quản lý lớp trên lớp mình (#276), Trưởng ban Đào tạo
 * trên **mọi lớp** (#277). «Không tự thêm / cho nghỉ chính mình» (trừ Trưởng
 * ban Đào tạo, 01/01/2027) đi qua `lockedTeacherId` (controller); lương của
 * chính mình không còn bị khoá.
 */
export function canManageClassTeachersAndPay(
  access: Pick<
    StaffClassTeacherManagementScope,
    'isAdmin' | 'isClassManager' | 'isTrainingHead'
  >,
): boolean {
  return access.isAdmin || access.isClassManager || access.isTrainingHead;
}

/** Gia sư chỉ buổi do mình dạy; Admin / Quản lý lớp mọi buổi của lớp. */
export function canWorkOnClassSession(
  access: StaffClassWorkAccess,
  sessionTeacherId: string | null | undefined,
): boolean {
  if (canWorkOnAllClassSessions(access)) {
    return true;
  }
  return (
    access.isClassTeacher &&
    access.staffId !== null &&
    sessionTeacherId === access.staffId
  );
}

/**
 * Hệ số / Dạy thử: Admin, hoặc gia sư trên buổi do chính mình dạy. Quản lý lớp
 * không đổi hệ số / dạy thử trên buổi của gia sư khác (#275).
 */
export function canEditClassSessionCoefficient(
  access: StaffClassWorkAccess,
  sessionTeacherId: string | null | undefined,
): boolean {
  if (access.isAdmin) {
    return true;
  }
  return (
    access.isClassTeacher &&
    access.staffId !== null &&
    sessionTeacherId === access.staffId
  );
}

const ELEVATED_CLASS_ACCESS_ROLES = [
  StaffRole.admin,
  StaffRole.accountant_income,
  StaffRole.accountant_expense,
] as const;

@Injectable()
export class StaffOperationsAccessService {
  constructor(private readonly prisma: PrismaService) {}

  hasElevatedClassAccess(roles: StaffRole[]) {
    return hasAnyStaffRole(roles, ELEVATED_CLASS_ACCESS_ROLES);
  }

  private async resolveStaffActor(
    userId: string,
  ): Promise<StaffOperationsActor> {
    const staff = await this.prisma.staffInfo.findFirst({
      where: { userId },
      select: {
        id: true,
        roles: true,
      },
    });

    if (!staff) {
      throw new ForbiddenException(
        'Chỉ nhân sự có hồ sơ staff mới được dùng màn vận hành lớp học.',
      );
    }

    return staff;
  }

  async resolveActor(
    userId: string,
    roleType: UserRole,
  ): Promise<StaffOperationsActor> {
    if (roleType === UserRole.admin) {
      return {
        id: userId,
        roles: [],
      };
    }

    const staff = await this.resolveStaffActor(userId);

    if (
      !staff.roles.includes(StaffRole.teacher) &&
      !hasTrainingAccess(staff.roles) &&
      !this.hasElevatedClassAccess(staff.roles)
    ) {
      throw new ForbiddenException(
        'Màn /staff hiện chỉ mở cho teacher, Đào Tạo, kế toán, hoặc staff admin.',
      );
    }

    return staff;
  }

  async resolveCalendarActor(
    userId: string,
    roleType: UserRole,
  ): Promise<StaffOperationsActor & { calendarScope: StaffCalendarScope }> {
    const adminScope: StaffCalendarScope = {
      isAdmin: true,
      seesAllClasses: true,
      teacherStaffId: null,
      trainingManagerStaffId: null,
    };

    if (roleType === UserRole.admin) {
      return { id: userId, roles: [], calendarScope: adminScope };
    }

    const staff = await this.resolveStaffActor(userId);

    // 24/12/2026: nhân sự mang staff role `admin` = Admin toàn quyền (ADR hợp
    // quyền) → xem mọi lịch như user admin.
    if (staff.roles.includes(StaffRole.admin)) {
      return { ...staff, calendarScope: adminScope };
    }

    // 24/12/2026: hợp quyền — gia sư kiêm Quản lý lớp thấy cả lớp mình dạy
    // lẫn lớp mình quản lý (trước đó Ban Đào tạo mất nhóm lớp đang dạy).
    // Trưởng ban Đào tạo thấy mọi lớp. Trưởng phòng Sale & CSKH, kế toán và
    // role khác không có trang Lịch (trừ khi kiêm gia sư / Ban Đào tạo).
    const teacherStaffId = staff.roles.includes(StaffRole.teacher)
      ? staff.id
      : null;
    const trainingManagerStaffId = hasTrainingAccess(staff.roles)
      ? staff.id
      : null;

    if (!teacherStaffId && !trainingManagerStaffId) {
      throw new ForbiddenException(
        'Trang Lịch chỉ mở cho gia sư, Ban Đào tạo hoặc Admin.',
      );
    }

    return {
      ...staff,
      calendarScope: {
        isAdmin: false,
        seesAllClasses: staff.roles.includes(StaffRole.training_head),
        teacherStaffId,
        trainingManagerStaffId,
      },
    };
  }

  async resolveClassViewerActor(
    userId: string,
    roleType: UserRole,
  ): Promise<StaffOperationsActor> {
    if (roleType === UserRole.admin) {
      return {
        id: userId,
        roles: [],
      };
    }

    const staff = await this.resolveStaffActor(userId);

    if (
      !staff.roles.includes(StaffRole.teacher) &&
      !staff.roles.includes(StaffRole.customer_care) &&
      !hasTrainingAccess(staff.roles) &&
      !this.hasElevatedClassAccess(staff.roles)
    ) {
      throw new ForbiddenException(
        'Màn chi tiết lớp chỉ mở cho teacher, CSKH, Đào Tạo, kế toán, hoặc staff admin.',
      );
    }

    return staff;
  }

  /**
   * Quyền chỉnh gia sư / lương gia sư của lớp từ staff workspace (#276).
   * Admin (user hoặc staff role): toàn quyền (#267: Trợ lí không còn quyền này).
   * Quản lý lớp: chỉ lớp có `training_manager_staff_id` là chính mình.
   * #277: Trưởng ban Đào tạo: mọi lớp. Quản lý lớp không được tự thêm / cho
   * nghỉ chính mình (`lockedTeacherId`); Trưởng ban được (01/01/2027). Predicate quyền nằm ở
   * `canManageClassTeachersAndPay`.
   */
  async resolveClassTeacherManagerScope(
    userId: string,
    roleType: UserRole,
    classId: string,
  ): Promise<StaffClassTeacherManagementScope> {
    if (roleType === UserRole.admin) {
      return {
        lockedTeacherId: null,
        isAdmin: true,
        isClassManager: false,
        isTrainingHead: false,
      };
    }

    const staff = await this.resolveStaffActor(userId);
    const isAdmin = staff.roles.includes(StaffRole.admin);
    const isTrainingHead = isTrainingHeadActor(staff.roles);
    const isClassManager =
      !isAdmin && (await this.isManagerOfClass(staff, classId));

    if (
      !canManageClassTeachersAndPay({ isAdmin, isClassManager, isTrainingHead })
    ) {
      throw new ForbiddenException(
        'Chỉ Admin, Trưởng ban Đào tạo hoặc Quản lý lớp (Đào Tạo) mới được chỉnh gia sư và lương gia sư của lớp này.',
      );
    }

    return {
      // Trưởng ban Đào tạo tự thêm / cho nghỉ chính mình được (01/01/2027,
      // «Role trưởng tự chỉnh mức của mình»); Quản lý lớp thì không.
      lockedTeacherId: isAdmin || isTrainingHead ? null : staff.id,
      isAdmin,
      isClassManager,
      isTrainingHead,
    };
  }

  /** Chỉ kiểm tra tồn tại dòng phân công (kể cả đã nghỉ) — không cấp quyền. */
  async assertTeacherAssignedToClass(
    teacherId: string,
    classId: string,
  ): Promise<void> {
    const assignment = await this.prisma.classTeacher.findUnique({
      where: {
        classId_teacherId: {
          classId,
          teacherId,
        },
      },
      select: {
        teacherId: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException('Class not found');
    }
  }

  /**
   * Quyền xem lớp + các cờ hợp quyền (#275). `mode` giữ thứ tự cố định
   * admin → teacher → customer_care → training_manager → training_head và chỉ
   * dùng để chọn cách redact dữ liệu xem; quyền thao tác đọc từ các cờ
   * `isClassTeacher` / `isClassManager` nên người kiêm gia sư + Quản lý lớp
   * được hợp quyền. #277: Trưởng ban Đào tạo xem được mọi lớp (mode
   * `training_head` khi không khớp nhánh nào trước đó). Gia sư đã nghỉ dạy lớp
   * (không còn role nào khác cho xem) → mode `former_teacher`, xét cuối cùng.
   */
  async resolveClassAccess(
    actor: StaffOperationsActor,
    classId: string,
  ): Promise<StaffClassAccess> {
    if (actor.roles.length === 0) {
      return {
        mode: 'admin',
        isAdmin: true,
        isClassTeacher: false,
        isClassManager: false,
        isTrainingHead: false,
      };
    }

    const isAdmin = actor.roles.includes(StaffRole.admin);
    const isTrainingHead = isTrainingHeadActor(actor.roles);
    const [teacherStanding, isClassManager] = await Promise.all([
      this.resolveTeacherStandingOnClass(actor, classId),
      this.isManagerOfClass(actor, classId),
    ]);
    // Quyền gia sư chỉ khi phân công còn active; đã nghỉ dạy → chỉ xem.
    const isClassTeacher = teacherStanding === 'active';
    const isFormerClassTeacher = teacherStanding === 'former';
    const flags = {
      isAdmin,
      isClassTeacher,
      isClassManager,
      isTrainingHead,
      isFormerClassTeacher,
    };

    if (this.hasElevatedClassAccess(actor.roles)) {
      return { mode: 'admin', ...flags };
    }

    if (isClassTeacher) {
      return { mode: 'teacher', ...flags };
    }

    if (actor.roles.includes(StaffRole.customer_care)) {
      const customerCareAssignment =
        await this.prisma.customerCareService.findFirst({
          where: {
            staffId: actor.id,
            student: {
              studentClasses: {
                some: {
                  classId,
                },
              },
            },
          },
          select: {
            id: true,
          },
        });

      if (customerCareAssignment) {
        return { mode: 'customer_care', ...flags };
      }
    }

    if (isClassManager) {
      return { mode: 'training_manager', ...flags };
    }

    if (isTrainingHead) {
      // Lớp không tồn tại → 404 như các nhánh khác (không lộ lớp không có).
      const classExists = await this.prisma.class.findUnique({
        where: { id: classId },
        select: { id: true },
      });
      if (classExists) {
        return { mode: 'training_head', ...flags };
      }
    }

    if (isFormerClassTeacher) {
      return { mode: 'former_teacher', ...flags };
    }

    throw new NotFoundException('Class not found');
  }

  async resolveClassViewAccessMode(
    actor: StaffOperationsActor,
    classId: string,
  ): Promise<StaffClassViewAccessMode> {
    return (await this.resolveClassAccess(actor, classId)).mode;
  }

  /**
   * Quyền thao tác trên buổi học / việc của gia sư trong một lớp (#275):
   * Admin (user admin hoặc staff role admin), gia sư được giao lớp, hoặc Quản lý
   * lớp (Ban Đào tạo được giao làm quản lý lớp). Hợp quyền: người kiêm gia sư và
   * Quản lý lớp có cả hai cờ. Kế toán / CSKH / Ban Đào tạo không quản lý lớp → 403.
   */
  async resolveClassWorkAccess(
    userId: string,
    roleType: UserRole,
    classId: string,
  ): Promise<StaffClassWorkAccess> {
    if (roleType === UserRole.admin) {
      return {
        staffId: null,
        isAdmin: true,
        isClassTeacher: false,
        isClassManager: false,
      };
    }

    const staff = await this.resolveStaffActor(userId);

    if (staff.roles.includes(StaffRole.admin)) {
      return {
        staffId: staff.id,
        isAdmin: true,
        isClassTeacher: false,
        isClassManager: false,
      };
    }

    const [teacherStanding, isClassManager] = await Promise.all([
      this.resolveTeacherStandingOnClass(staff, classId),
      this.isManagerOfClass(staff, classId),
    ]);
    // Chỉ phân công active cho quyền gia sư; đã nghỉ dạy lớp → 403 có lý do
    // (trừ khi kiêm Quản lý lớp — hợp quyền).
    const isClassTeacher = teacherStanding === 'active';

    if (!isClassTeacher && !isClassManager) {
      if (teacherStanding === 'former') {
        throw new FormerClassTeacherForbiddenException();
      }
      throw new ForbiddenException(
        'Chỉ Admin, gia sư của lớp hoặc Quản lý lớp mới được thao tác trên lớp này.',
      );
    }

    return {
      staffId: staff.id,
      isAdmin: false,
      isClassTeacher,
      isClassManager,
      isTrainingHead: staff.roles.includes(StaffRole.training_head),
    };
  }

  /**
   * Việc dạy trên lần giao của lớp — chấm tự luận, xem kết quả / bài làm, in đề
   * (CONTEXT «Xem bài làm của học sinh», «Đề in», #275): Admin (user admin hoặc
   * staff role admin), gia sư phụ trách lớp, Quản lý lớp. Khác `resolveClassAccess`
   * (mode `admin` gồm cả Kế toán vì quyền xem lớp nâng cao) — trước 24/12/2026 các
   * route này kiểm theo `mode` nên Kế toán chấm / xem / in đáp án được mọi lớp.
   */
  async assertClassTeachingAccess(
    userId: string,
    roleType: UserRole,
    classId: string,
    forbiddenMessage: string,
  ): Promise<void> {
    try {
      await this.resolveClassWorkAccess(userId, roleType, classId);
    } catch (error) {
      // Gia sư đã nghỉ dạy lớp: giữ lý do riêng thay vì message 403 chung.
      if (error instanceof FormerClassTeacherForbiddenException) {
        throw error;
      }
      if (error instanceof ForbiddenException) {
        throw new ForbiddenException(forbiddenMessage);
      }
      throw error;
    }
  }

  /**
   * Phạm vi nội dung lớp (24/12/2026, `src/common/class-content-access.ts`):
   * `manage` = Admin, gia sư active của lớp, Quản lý lớp, Trưởng ban Đào tạo
   * (mọi lớp); `view` = Trưởng phòng Sale & CSKH (mọi lớp, chỉ xem); `none`.
   * Dùng cho Kết quả / Bài làm / chấm tự luận / in đề lần giao.
   */
  resolveClassContentAccessLevel(
    userId: string,
    roleType: UserRole,
    classId: string,
  ): Promise<ClassContentAccessLevel> {
    return resolveClassContentAccessLevel(this.prisma, classId, {
      userId,
      roleType,
    });
  }

  /** Ngoài phạm vi xem nội dung lớp → 404 «Class not found». */
  assertClassContentView(
    userId: string,
    roleType: UserRole,
    classId: string,
  ): Promise<ClassContentAccessLevel> {
    return assertClassContentView(this.prisma, classId, { userId, roleType });
  }

  /** Ngoài phạm vi xem → 404; trong phạm vi nhưng chỉ xem (Trưởng phòng) → 403 `forbiddenMessage`. */
  async assertClassContentManage(
    userId: string,
    roleType: UserRole,
    classId: string,
    forbiddenMessage?: string,
  ): Promise<void> {
    await assertClassContentManage(
      this.prisma,
      classId,
      { userId, roleType },
      forbiddenMessage,
    );
  }

  /**
   * Vị thế gia sư của actor trên lớp: `active` (đủ quyền gia sư), `former` (đã
   * nghỉ dạy lớp — chỉ xem), `none`. Không mang role `teacher` → `none` (phân
   * công còn sót sau khi bỏ role không còn quyền).
   *
   * CONTEXT «Nghỉ dạy theo lớp»: phân công `inactive` **hoặc không còn dòng**
   * phân công (vd. Admin thay toàn bộ gia sư, dạy thay vài buổi rồi bị gỡ) mà
   * vẫn có buổi do mình dạy trên lớp → `former`. Không dòng, không buổi → `none`.
   */
  private async resolveTeacherStandingOnClass(
    actor: StaffOperationsActor,
    classId: string,
  ): Promise<ClassTeacherStanding> {
    if (!actor.roles.includes(StaffRole.teacher)) {
      return 'none';
    }

    const teacherAssignment = await this.prisma.classTeacher.findUnique({
      where: {
        classId_teacherId: {
          classId,
          teacherId: actor.id,
        },
      },
      select: {
        teacherId: true,
        status: true,
      },
    });

    if (teacherAssignment) {
      return resolveClassTeacherStanding(teacherAssignment);
    }

    const taughtSession = await this.prisma.session.findFirst({
      where: { classId, teacherId: actor.id },
      select: { id: true },
    });
    return taughtSession ? 'former' : 'none';
  }

  private async isManagerOfClass(
    actor: StaffOperationsActor,
    classId: string,
  ): Promise<boolean> {
    if (!hasTrainingAccess(actor.roles)) {
      return false;
    }

    const managedClass = await this.prisma.class.findFirst({
      where: {
        id: classId,
        trainingManagerStaffId: actor.id,
      },
      select: { id: true },
    });

    return Boolean(managedClass);
  }

  /**
   * Gia sư mặc định khi Admin / Quản lý lớp tạo buổi không chọn gia sư: lớp phải
   * có đúng 1 gia sư **đang** phân công (gia sư đã nghỉ dạy lớp không tính —
   * ghi hộ buổi cũ của họ thì chọn gia sư tường minh).
   */
  async resolveSingleTeacherForClass(classId: string): Promise<string> {
    const classTeachers = await this.prisma.classTeacher.findMany({
      where: { classId, ...ACTIVE_CLASS_TEACHER_ASSIGNMENT },
      select: {
        teacherId: true,
      },
    });

    if (classTeachers.length !== 1) {
      throw new BadRequestException(
        'Lớp phải có đúng 1 gia sư phụ trách trước khi Staff có thể tạo buổi học.',
      );
    }

    return classTeachers[0].teacherId;
  }
}
