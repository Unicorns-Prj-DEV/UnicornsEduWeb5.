import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { LessonKind } from 'generated/enums';
import {
  ModuleCreateDto,
  ModuleUpdateDto,
  ModuleResponseDto,
} from 'src/dtos/course-content.dto';
import {
  ActionHistoryActor,
  CourseContentSupportService,
} from './course-content-support.service';
import { reconcileClassModuleRowsAfterMove } from './class-course-module-sync';
import { loadLmsProfile } from 'src/lms-profile/lms-profile';
import { assertValidModuleParent } from './module-tree';

const MODULE_MOVE_TRANSACTION_TIMEOUT_MS = 30_000;

/**
 * Chuyên đề con chỉ bật ở hồ sơ có `nestedModules` (JP). Đưa về gốc (`parentId` null)
 * luôn cho phép, để dữ liệu lỡ có vẫn dọn được ở hồ sơ khác.
 */
function assertNestedModulesEnabled(parentId: string | null): void {
  if (parentId !== null && !loadLmsProfile(process.env).nestedModules) {
    throw new BadRequestException(
      'Hồ sơ môn của hệ thống không dùng chuyên đề con.',
    );
  }
}

@Injectable()
export class CourseModuleService extends CourseContentSupportService {
  protected readonly logger = new Logger(CourseModuleService.name);

  async createModule(
    dto: ModuleCreateDto & { courseId: string },
    actor: ActionHistoryActor,
  ): Promise<ModuleResponseDto> {
    await this.validateCourseExists(dto.courseId);
    await this.assertCanManageCourseContent(actor, dto.courseId);

    const parentId = dto.parentId || null;
    assertNestedModulesEnabled(parentId);
    assertValidModuleParent({
      moduleId: null,
      courseId: dto.courseId,
      childCount: 0,
      parent: parentId ? await this.findParentCandidate(parentId) : null,
    });

    // Chuyên đề mới đứng cuối danh sách cùng cha.
    const last = await this.prisma.module.aggregate({
      where: { courseId: dto.courseId, parentId },
      _max: { sortOrder: true },
    });
    const courseModule = await this.prisma.module.create({
      data: {
        courseId: dto.courseId,
        parentId,
        title: dto.title,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
      },
    });

    this.logger.log(
      `Module created: ${courseModule.id} for course ${dto.courseId}${parentId ? ` under ${parentId}` : ''} by ${actor.userEmail}`,
    );

    return courseModule;
  }

  /**
   * Đổi tên và/hoặc chuyển chuyên đề (`parentId`: id gốc = thành con, `null` = về gốc).
   * Chuyển xong, dòng thứ tự nhóm của các lớp (`class_modules`, chỉ giữ cho chuyên đề gốc)
   * được gom lại theo chuyên đề gốc mới trong cùng transaction.
   */
  async updateModule(
    moduleId: string,
    dto: ModuleUpdateDto,
    actor: ActionHistoryActor,
  ): Promise<ModuleResponseDto> {
    const existing = await this.prisma.module.findUnique({
      where: { id: moduleId },
      include: { _count: { select: { children: true } } },
    });
    if (!existing) {
      throw new NotFoundException(`Module ${moduleId} not found`);
    }
    await this.assertCanManageCourseContent(actor, existing.courseId);

    const nextParentId =
      dto.parentId === undefined ? existing.parentId : dto.parentId || null;
    const moving = nextParentId !== existing.parentId;
    if (moving) {
      assertNestedModulesEnabled(nextParentId);
      assertValidModuleParent({
        moduleId,
        courseId: existing.courseId,
        childCount: existing._count.children,
        parent: nextParentId
          ? await this.findParentCandidate(nextParentId)
          : null,
      });
    }

    const courseModule = await this.prisma.$transaction(
      async (tx) => {
        let sortOrder: number | undefined;
        if (moving) {
          // Vào cha mới → đứng cuối danh sách cùng cha.
          const last = await tx.module.aggregate({
            where: { courseId: existing.courseId, parentId: nextParentId },
            _max: { sortOrder: true },
          });
          sortOrder = (last._max.sortOrder ?? -1) + 1;
        }
        const updated = await tx.module.update({
          where: { id: moduleId },
          data: {
            ...(dto.title !== undefined && { title: dto.title }),
            ...(moving && { parentId: nextParentId, sortOrder }),
          },
        });
        if (moving) {
          await reconcileClassModuleRowsAfterMove(tx, {
            moduleId,
            oldParentId: existing.parentId,
            newParentId: nextParentId,
          });
        }
        return updated;
      },
      { timeout: MODULE_MOVE_TRANSACTION_TIMEOUT_MS },
    );

    this.logger.log(
      `Module updated: ${moduleId}${moving ? ` (parent ${existing.parentId ?? 'root'} → ${nextParentId ?? 'root'})` : ''} by ${actor.userEmail}`,
    );
    return courseModule;
  }

  async deleteModule(
    moduleId: string,
    actor: ActionHistoryActor,
  ): Promise<void> {
    const existing = await this.prisma.module.findUnique({
      where: { id: moduleId },
    });
    if (!existing) {
      throw new NotFoundException(`Module ${moduleId} not found`);
    }
    await this.assertCanManageCourseContent(actor, existing.courseId);

    // FK parent_id là Restrict: báo rõ thay vì để DB ném lỗi.
    const childCount = await this.prisma.module.count({
      where: { parentId: moduleId },
    });
    if (childCount > 0) {
      throw new BadRequestException(
        `Chuyên đề còn ${childCount} chuyên đề con. Xoá hoặc chuyển chuyên đề con ra ngoài trước.`,
      );
    }

    const moduleLessons = await this.prisma.lesson.findMany({
      where: { moduleId },
      select: { id: true, kind: true },
    });
    // Chặn khi còn lần giao tiết thực hành; tiết lý thuyết trên lớp mất theo chuyên đề.
    await this.assertLessonsNotUsedByClasses(
      moduleLessons
        .filter((lesson) => lesson.kind === LessonKind.practice)
        .map((lesson) => lesson.id),
      'Chuyên đề',
    );

    await this.prisma.$transaction([
      this.prisma.classContentItem.deleteMany({
        where: { lessonId: { in: moduleLessons.map((lesson) => lesson.id) } },
      }),
      this.prisma.module.delete({ where: { id: moduleId } }),
    ]);
    this.logger.log(`Module deleted: ${moduleId} by ${actor.userEmail}`);
  }

  async getModulesByCourseId(courseId: string): Promise<ModuleResponseDto[]> {
    await this.validateCourseExists(courseId);

    const modules = await this.prisma.module.findMany({
      where: { courseId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: { _count: { select: { lessons: true, children: true } } },
    });
    return modules.map(({ _count, ...courseModule }) => ({
      ...courseModule,
      lessonCount: _count.lessons,
      childCount: _count.children,
    }));
  }

  async getModuleById(moduleId: string): Promise<ModuleResponseDto> {
    const courseModule = await this.prisma.module.findUnique({
      where: { id: moduleId },
    });
    if (!courseModule) {
      throw new NotFoundException(`Module ${moduleId} not found`);
    }
    return courseModule;
  }

  /** Sắp lại các chuyên đề **cùng cha** (cùng gốc, hoặc cùng là con của một chuyên đề). */
  async reorderModules(
    courseId: string,
    moduleIds: string[],
    actor: ActionHistoryActor,
  ): Promise<void> {
    await this.validateCourseExists(courseId);
    await this.assertCanManageCourseContent(actor, courseId);

    const modules = await this.prisma.module.findMany({
      where: { id: { in: moduleIds }, courseId },
      select: { parentId: true },
    });
    const parentIds = new Set(modules.map((m) => m.parentId));
    if (modules.length !== new Set(moduleIds).size || parentIds.size > 1) {
      throw new BadRequestException(
        'Chỉ sắp xếp được các chuyên đề cùng cấp, cùng chuyên đề cha. Tải lại trang rồi thử lại.',
      );
    }

    const updates = moduleIds.map((id, index) =>
      this.prisma.module.update({
        where: { id, courseId },
        data: { sortOrder: index },
      }),
    );

    await this.prisma.$transaction(updates);
  }

  /** Chuyên đề định làm cha; 400 khi không tồn tại (id do client gửi). */
  private async findParentCandidate(parentId: string) {
    const parent = await this.prisma.module.findUnique({
      where: { id: parentId },
      select: { id: true, courseId: true, parentId: true },
    });
    if (!parent) {
      throw new BadRequestException('Chuyên đề cha không tồn tại.');
    }
    return parent;
  }
}
