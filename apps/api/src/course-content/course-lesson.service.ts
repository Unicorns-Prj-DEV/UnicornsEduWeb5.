import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Lesson } from 'generated/client';
import { LessonKind } from 'generated/enums';
import { redactLessonVideo } from 'src/protected-video/redact-video-url';
import {
  LessonCreateDto,
  LessonUpdateDto,
  LessonResponseDto,
} from 'src/dtos/course-content.dto';
import {
  ActionHistoryActor,
  ARCHIVED_LESSON_READ_ONLY_MESSAGE,
  CourseContentSupportService,
} from './course-content-support.service';

/** Sửa / xoá tiết của khoá qua route lớp bị chặn: tab nội dung lớp chỉ đọc tiết khoá. */
export const CLASS_LESSON_EDIT_IN_COURSE_MESSAGE =
  'Tiết này thuộc khoá — sửa trong khoá (Kiến thức), không sửa từ nội dung lớp.';

@Injectable()
export class CourseLessonService extends CourseContentSupportService {
  protected readonly logger = new Logger(CourseLessonService.name);

  async createLesson(
    dto: LessonCreateDto,
    actor: ActionHistoryActor,
  ): Promise<LessonResponseDto> {
    await this.validateLessonOwnership(dto);
    const durationMinutes = this.resolveCreateDurationMinutes(dto);

    if (dto.courseId) {
      await this.validateCourseExists(dto.courseId);
      await this.assertCanManageCourseContent(actor, dto.courseId);
      if (dto.moduleId) {
        await this.validateModuleExists(dto.moduleId);
      }
    }

    if (dto.classId) {
      await this.validateClassExists(dto.classId);
      await this.assertClassContentManage(dto.classId, actor);
    }

    // Tiết mới không tự hiện trên lớp nào: nội dung lớp là tập tiết gia sư đã thêm
    // (ADR 2026-10-18-class-content-as-lesson-set).
    const lesson = await this.prisma.lesson.create({
      data: {
        kind: dto.kind,
        courseId: dto.courseId ?? null,
        moduleId: dto.moduleId ?? null,
        classId: dto.classId ?? null,
        title: dto.title,
        videoUrl: dto.videoUrl ?? null,
        content: dto.content ?? null,
        durationMinutes,
        createdBy: actor.userId,
        updatedBy: actor.userId,
      },
    });

    this.logger.log(
      `Lesson created: ${lesson.id} (${dto.kind}) by ${actor.userEmail}`,
    );
    this.protectedVideos?.track(lesson.videoUrl);

    return lesson;
  }

  /** Tiết thực hành bắt buộc có thời lượng; tiết lý thuyết không lưu thời lượng. */
  private resolveCreateDurationMinutes(dto: LessonCreateDto): number | null {
    if (dto.kind !== LessonKind.practice) return null;
    if (dto.durationMinutes == null) {
      throw new BadRequestException(
        'Tiết thực hành phải đặt thời lượng làm bài (phút).',
      );
    }
    return dto.durationMinutes;
  }

  async updateLesson(
    lessonId: string,
    dto: LessonUpdateDto,
    actor: ActionHistoryActor,
  ): Promise<LessonResponseDto> {
    const existing = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
    });
    if (!existing) {
      throw new NotFoundException(`Lesson ${lessonId} not found`);
    }
    if (existing.archivedAt) {
      throw new BadRequestException(ARCHIVED_LESSON_READ_ONLY_MESSAGE);
    }

    if (existing.classId) {
      await this.assertClassContentManage(existing.classId, actor);
    } else if (existing.courseId) {
      await this.assertCanManageCourseContent(actor, existing.courseId);
    }

    return this.writeLessonUpdate(existing, dto, actor);
  }

  private async writeLessonUpdate(
    existing: Lesson,
    dto: LessonUpdateDto,
    actor: ActionHistoryActor,
  ): Promise<LessonResponseDto> {
    const lessonId = existing.id;
    const nextVideo =
      dto.videoUrl !== undefined ? dto.videoUrl : existing.videoUrl;
    const nextContent =
      dto.content !== undefined ? dto.content : existing.content;
    this.assertPracticeHasNoMedia(existing.kind, nextVideo, nextContent);
    if (
      dto.durationMinutes !== undefined &&
      existing.kind !== LessonKind.practice
    ) {
      throw new BadRequestException(
        'Chỉ tiết thực hành có thời lượng làm bài.',
      );
    }

    const lesson = await this.prisma.lesson.update({
      where: { id: lessonId },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.videoUrl !== undefined && { videoUrl: dto.videoUrl }),
        ...(dto.content !== undefined && { content: dto.content }),
        ...(dto.elective1Name !== undefined && {
          elective1Name: dto.elective1Name?.trim() || null,
        }),
        ...(dto.elective2Name !== undefined && {
          elective2Name: dto.elective2Name?.trim() || null,
        }),
        // Lượt đang làm giữ snapshot `attempts.duration_minutes`; lượt mới đọc giá trị này.
        ...(dto.durationMinutes !== undefined && {
          durationMinutes: dto.durationMinutes,
        }),
        updatedBy: actor.userId,
      },
    });

    this.logger.log(`Lesson updated: ${lessonId} by ${actor.userEmail}`);
    if (dto.videoUrl !== undefined && dto.videoUrl !== existing.videoUrl) {
      this.protectedVideos?.track(lesson.videoUrl);
    }
    return lesson;
  }

  async deleteLesson(
    lessonId: string,
    actor: ActionHistoryActor,
  ): Promise<void> {
    const existing = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
    });
    if (!existing) {
      throw new NotFoundException(`Lesson ${lessonId} not found`);
    }
    if (existing.archivedAt) {
      throw new BadRequestException(ARCHIVED_LESSON_READ_ONLY_MESSAGE);
    }

    if (existing.classId) {
      await this.assertClassContentManage(existing.classId, actor);
    } else if (existing.courseId) {
      await this.assertCanManageCourseContent(actor, existing.courseId);
    }

    await this.writeLessonDelete(existing, actor);
  }

  private async writeLessonDelete(
    existing: Lesson,
    actor: ActionHistoryActor,
  ): Promise<void> {
    const lessonId = existing.id;
    // Tiết thực hành còn lần giao (kể cả đang ẩn) → 409 để không mất bài làm.
    // Tiết lý thuyết gỡ khỏi chuyên đề thì mất khỏi mọi lớp: xoá item lớp (lượt xem + timeline cascade).
    if (existing.kind === LessonKind.practice) {
      await this.assertLessonsNotUsedByClasses([lessonId], 'Tiết học');
    }

    await this.prisma.$transaction([
      this.prisma.classContentItem.deleteMany({ where: { lessonId } }),
      this.prisma.lesson.delete({ where: { id: lessonId } }),
    ]);
    this.logger.log(`Lesson deleted: ${lessonId} by ${actor.userEmail}`);
  }

  async getLessonsByCourseId(
    courseId: string,
    moduleId?: string,
  ): Promise<LessonResponseDto[]> {
    await this.validateCourseExists(courseId);

    const lessons = await this.prisma.lesson.findMany({
      where: {
        courseId,
        ...(moduleId ? { moduleId } : { moduleId: null }),
      },
      orderBy: { order: 'asc' },
      include: {
        _count: { select: { quizzes: true, questionLinks: true } },
      },
    });
    return lessons.map(({ _count, ...lesson }) => ({
      ...lesson,
      quizCount: _count.quizzes,
      questionCount: _count.questionLinks,
    }));
  }

  /**
   * Route đọc tiết theo lớp (`GET /class/:classId/lessons…`): phạm vi xem nội
   * dung lớp (`src/common/class-content-access.ts`) — Admin, gia sư active,
   * Quản lý lớp, Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH. Ngoài phạm vi →
   * 404 như lớp không tồn tại (24/12/2026).
   */
  async assertStaffCanReadClassLessons(
    classId: string,
    actor: ActionHistoryActor,
  ): Promise<void> {
    await this.validateClassExists(classId);
    await this.assertClassContentView(classId, actor);
  }

  /**
   * Tiết thuộc nội dung lớp `classId`: tiết riêng cũ của lớp (`lesson.classId`)
   * hoặc tiết khoá đang nằm trong tập tiết của lớp (item chưa gỡ, kể cả đang
   * Ẩn). Tiết của lớp / khoá khác → 404 — đóng IDOR đọc / sửa tiết bất kỳ qua
   * URL của một lớp mình có quyền.
   */
  private async findLessonInClassContent(
    classId: string,
    lessonId: string,
  ): Promise<Lesson> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
    });
    if (!lesson) {
      throw new NotFoundException(`Lesson ${lessonId} not found`);
    }
    if (lesson.classId === classId) return lesson;
    const item = await this.prisma.classContentItem.findFirst({
      where: { classId, lessonId, removedAt: null },
      select: { id: true },
    });
    if (!item) {
      throw new NotFoundException(`Lesson ${lessonId} not found`);
    }
    return lesson;
  }

  /**
   * `PATCH` / `DELETE /class/:classId/lessons/:lessonId`: chỉ tiết riêng cũ
   * của lớp. Tiết của khoá → 403 (sửa trong khoá; tab nội dung lớp chỉ đọc
   * tiết khoá). Thứ tự: ngoài phạm vi xem → 404; tiết không thuộc lớp → 404;
   * tiết khoá → 403; thiếu quyền quản lý (Trưởng phòng) → 403.
   */
  private async findClassOwnedLessonForWrite(
    classId: string,
    lessonId: string,
    actor: ActionHistoryActor,
  ): Promise<Lesson> {
    await this.assertClassContentView(classId, actor);
    const lesson = await this.findLessonInClassContent(classId, lessonId);
    if (lesson.classId !== classId) {
      throw new ForbiddenException(CLASS_LESSON_EDIT_IN_COURSE_MESSAGE);
    }
    await this.assertClassContentManage(classId, actor);
    if (lesson.archivedAt) {
      throw new BadRequestException(ARCHIVED_LESSON_READ_ONLY_MESSAGE);
    }
    return lesson;
  }

  /** `GET /class/:classId/lessons/:lessonId` (staff): phạm vi xem + tiết thuộc lớp. */
  async getClassLesson(
    classId: string,
    lessonId: string,
    actor: ActionHistoryActor,
  ): Promise<LessonResponseDto> {
    await this.assertStaffCanReadClassLessons(classId, actor);
    return this.findLessonInClassContent(classId, lessonId);
  }

  async updateClassLesson(
    classId: string,
    lessonId: string,
    dto: LessonUpdateDto,
    actor: ActionHistoryActor,
  ): Promise<LessonResponseDto> {
    const existing = await this.findClassOwnedLessonForWrite(
      classId,
      lessonId,
      actor,
    );
    return this.writeLessonUpdate(existing, dto, actor);
  }

  async deleteClassLesson(
    classId: string,
    lessonId: string,
    actor: ActionHistoryActor,
  ): Promise<void> {
    const existing = await this.findClassOwnedLessonForWrite(
      classId,
      lessonId,
      actor,
    );
    await this.writeLessonDelete(existing, actor);
  }

  async getLessonsByClassId(
    classId: string,
    page = 1,
    limit = 20,
  ): Promise<{
    data: LessonResponseDto[];
    total: number;
    page: number;
    limit: number;
  }> {
    await this.validateClassExists(classId);

    const [data, total] = await Promise.all([
      this.prisma.lesson.findMany({
        where: { classId },
        orderBy: { order: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.lesson.count({ where: { classId } }),
    ]);

    return { data, total, page, limit };
  }

  async getLessonById(lessonId: string): Promise<LessonResponseDto> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
    });
    if (!lesson) {
      throw new NotFoundException(`Lesson ${lessonId} not found`);
    }
    return lesson;
  }

  async getCourseLesson(
    courseId: string,
    moduleId: string,
    lessonId: string,
  ): Promise<LessonResponseDto> {
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, courseId, moduleId },
    });
    if (!lesson) {
      throw new NotFoundException(`Lesson ${lessonId} not found`);
    }
    return lesson;
  }

  async getLessonsForStudent(
    classId: string,
    studentId: string,
    page = 1,
    limit = 20,
  ): Promise<{
    data: LessonResponseDto[];
    total: number;
    page: number;
    limit: number;
  }> {
    await this.validateClassExists(classId);
    await this.validateStudentClassAccess(classId, studentId);

    const [data, total] = await Promise.all([
      this.prisma.lesson.findMany({
        where: { classId },
        orderBy: { order: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.lesson.count({ where: { classId } }),
    ]);

    return { data: data.map(redactLessonVideo), total, page, limit };
  }

  async reorderLessons(
    lessonIds: string[],
    opts: { moduleId?: string; classId?: string },
    actor: ActionHistoryActor,
  ): Promise<void> {
    if (opts.moduleId) {
      const courseModule = await this.validateModuleExists(opts.moduleId);
      await this.assertCanManageCourseContent(actor, courseModule.courseId);
    }
    if (opts.classId) {
      await this.validateClassExists(opts.classId);
      await this.assertClassContentManage(opts.classId, actor);
    }

    const updates = lessonIds.map((id, index) =>
      this.prisma.lesson.update({
        where: {
          id,
          ...(opts.moduleId ? { moduleId: opts.moduleId } : {}),
          ...(opts.classId ? { classId: opts.classId } : {}),
        },
        data: { order: index },
      }),
    );

    await this.prisma.$transaction(updates);
  }
}
