import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { StaffRole, UserRole } from 'generated/enums';
import { PrismaService } from 'src/prisma/prisma.service';
import { ACTIVE_CLASS_TEACHER_ASSIGNMENT } from './standing-teacher-filter';

export interface CourseActor {
  userId: string;
  staffId: string | null;
  roles: StaffRole[];
  /** User tài khoản admin đầy đủ (roleType = admin). */
  isAdminUser: boolean;
}

/**
 * Phạm vi ghi ngân hàng câu hỏi: `all` = mọi câu của khoá; `own` = thêm câu mới,
 * sửa / xoá câu mình là tác giả (`questions.created_by_staff_id`).
 */
export type CourseQuestionWriteScope = 'all' | 'own';

/**
 * Các staff role được coi là cấp quản lý nội dung khoá (như admin).
 * #267: Trợ lí không còn quản lý khoá học / ngân hàng câu hỏi.
 */
const COURSE_MANAGER_STAFF_ROLES = [StaffRole.admin] as const;

/** Role thuộc đội giáo án: chỉ thấy khoá được gán qua `CourseLessonPlanMember`. */
const LESSON_PLAN_TEAM_STAFF_ROLES = [
  StaffRole.lesson_plan,
  StaffRole.lesson_plan_head,
] as const;

/**
 * Guard phân quyền nội dung Khoá học — dùng lại cho mọi ticket nội dung khoá về sau
 * (cây Chuyên đề/Tiết học, Ngân hàng câu hỏi, tiết thực hành cấp khoá...).
 *
 * Quy tắc:
 * - Chỉ Admin quản lý được nội dung của MỌI khoá (manager); Trưởng phòng Sale & CSKH thì không (#267).
 * - `lesson_plan` và Trưởng ban Chuyên môn (`lesson_plan_head`) chỉ thấy/sửa khoá mình được
 *   gán vào đội giáo án (qua `CourseLessonPlanMember`). Trưởng ban Chuyên môn không có quyền
 *   mặc định vào mọi khoá; quyền riêng của trưởng (tạo khoá, gán đội) cũng chỉ trên
 *   khoá được gán. Hoa hồng chia doanh thu không phụ thuộc việc gán khoá.
 * - Gia sư đang dạy lớp thuộc khoá X KHÔNG vì thế mà sửa được nội dung cấp khoá của X
 *   — muốn sửa phải là manager hoặc thành viên đội giáo án của khoá đó.
 */
@Injectable()
export class CourseAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** Resolve actor từ userId + roleType (đọc staff profile + roles). */
  async resolveActor(userId: string, roleType: UserRole): Promise<CourseActor> {
    const staff = await this.prisma.staffInfo.findUnique({
      where: { userId },
      select: { id: true, roles: true },
    });
    return {
      userId,
      staffId: staff?.id ?? null,
      roles: staff?.roles ?? [],
      isAdminUser: roleType === UserRole.admin,
    };
  }

  isManager(actor: CourseActor): boolean {
    if (actor.isAdminUser) return true;
    return COURSE_MANAGER_STAFF_ROLES.some((role) =>
      actor.roles.includes(role),
    );
  }

  /** Có role đội giáo án (`lesson_plan` hoặc `lesson_plan_head`). */
  isLessonPlanMember(actor: CourseActor): boolean {
    return LESSON_PLAN_TEAM_STAFF_ROLES.some((role) =>
      actor.roles.includes(role),
    );
  }

  /**
   * Phạm vi khoá mà actor được xem nội dung.
   * Trả `null` = mọi khoá (manager). Trả mảng rỗng = không khoá nào.
   * Đội giáo án (không phải manager) chỉ được các khoá được gán.
   */
  async resolveViewableCourseIds(actor: CourseActor): Promise<string[] | null> {
    if (this.isManager(actor)) {
      return null;
    }
    if (!actor.staffId || !this.isLessonPlanMember(actor)) {
      return [];
    }
    const memberships = await this.prisma.courseLessonPlanMember.findMany({
      where: { staffId: actor.staffId },
      select: { courseId: true },
    });
    return memberships.map((m) => m.courseId);
  }

  /** Kiểm tra actor có quyền xem nội dung một khoá cụ thể. */
  async canViewCourse(actor: CourseActor, courseId: string): Promise<boolean> {
    if (this.isManager(actor)) {
      return true;
    }
    if (!actor.staffId || !this.isLessonPlanMember(actor)) {
      return false;
    }
    const membership = await this.prisma.courseLessonPlanMember.findUnique({
      where: {
        courseId_staffId: { courseId, staffId: actor.staffId },
      },
      select: { id: true },
    });
    return Boolean(membership);
  }

  /** Kiểm tra actor có quyền SỬA nội dung (cấu hình) một khoá. */
  async canManageCourse(
    actor: CourseActor,
    courseId: string,
  ): Promise<boolean> {
    return this.canViewCourse(actor, courseId);
  }

  async assertCanManageCourse(
    actor: CourseActor,
    courseId: string,
    courseName?: string,
  ): Promise<void> {
    if (await this.canManageCourse(actor, courseId)) {
      return;
    }
    const label = courseName ? `của khoá "${courseName}"` : 'của khoá này';
    throw new ForbiddenException(
      `Bạn không có quyền sửa nội dung ${label}. Chỉ admin hoặc thành viên đội chuyên môn của khoá (kể cả trưởng ban Chuyên môn) mới được sửa.`,
    );
  }

  /**
   * Phạm vi GHI ngân hàng câu hỏi của khoá (CONTEXT.md «Tác giả câu hỏi»):
   * - `all`: Admin + đội chuyên môn gán khoá (như canManageCourse) — sửa / xoá mọi câu.
   * - `own`: gia sư đang dạy lớp của khoá (class_teachers active) và Trưởng ban Đào tạo
   *   trên khoá có lớp (24/12/2026) — thêm câu mới, sửa / xoá câu mình là tác giả.
   * - `null`: không ghi được.
   * Kiêm nhiệm: lấy phạm vi rộng nhất trong các role đang mang.
   */
  async resolveCourseQuestionWriteScope(
    actor: CourseActor,
    courseId: string,
  ): Promise<CourseQuestionWriteScope | null> {
    if (await this.canManageCourse(actor, courseId)) {
      return 'all';
    }
    if (!actor.staffId) {
      return null;
    }
    if (actor.roles.includes(StaffRole.teacher)) {
      const teaching = await this.prisma.classTeacher.findFirst({
        where: {
          teacherId: actor.staffId,
          // Phân công còn hiệu lực (null/active); đã nghỉ dạy lớp → không.
          ...ACTIVE_CLASS_TEACHER_ASSIGNMENT,
          class: { courseId },
        },
        select: { id: true },
      });
      if (teaching) return 'own';
    }
    if (actor.roles.includes(StaffRole.training_head)) {
      const anyClass = await this.prisma.class.findFirst({
        where: { courseId },
        select: { id: true },
      });
      if (anyClass) return 'own';
    }
    return null;
  }

  /** Quyền GHI (ít nhất thêm câu) vào ngân hàng câu hỏi của khoá. */
  async canWriteCourseQuestions(
    actor: CourseActor,
    courseId: string,
  ): Promise<boolean> {
    return (
      (await this.resolveCourseQuestionWriteScope(actor, courseId)) !== null
    );
  }

  async assertCanWriteCourseQuestions(
    actor: CourseActor,
    courseId: string,
  ): Promise<CourseQuestionWriteScope> {
    const scope = await this.resolveCourseQuestionWriteScope(actor, courseId);
    if (scope) {
      return scope;
    }
    throw new ForbiddenException(
      'Chỉ Admin, đội chuyên môn của khoá, gia sư đang dạy lớp của khoá hoặc Trưởng ban Đào tạo (khoá đã có lớp) mới ghi được vào ngân hàng câu hỏi của khoá này.',
    );
  }

  /** Kiểm tra khoá tồn tại — ném NotFound nếu không. */
  async assertCourseExists(courseId: string): Promise<void> {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true },
    });
    if (!course) {
      throw new NotFoundException('Không tìm thấy khoá học.');
    }
  }
}
