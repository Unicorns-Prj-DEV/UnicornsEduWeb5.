import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from 'generated/enums';
import { CourseAccessService } from 'src/class/course-access.service';
import { FormerClassTeacherForbiddenException } from 'src/class/standing-teacher-filter';
import { resolveClassContentAccess } from 'src/common/class-content-access';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  StaffOperationsAccessService,
  canWorkOnClassSession,
} from 'src/staff-ops/staff-operations-access.service';
import { extractYouTubeId } from './youtube-id';

export interface ProtectedVideoSyncActor {
  userId: string;
  roleType: UserRole;
}

/** Tiết / buổi đang giữ link — bắt buộc khi xem trạng thái hay Thử lại (24/12/2026). */
export type ProtectedVideoSyncSource =
  | { kind: 'lesson'; lessonId: string }
  | { kind: 'session'; sessionId: string };

export const PROTECTED_VIDEO_SOURCE_REQUIRED_MESSAGE =
  'Cần đúng một trong lessonId hoặc sessionId: trạng thái đồng bộ chỉ xem theo link đang gắn với một tiết hoặc buổi.';
export const PROTECTED_VIDEO_LESSON_NOT_FOUND_MESSAGE = 'Lesson not found';
export const PROTECTED_VIDEO_SESSION_NOT_FOUND_MESSAGE = 'Session not found';
export const PROTECTED_VIDEO_COURSE_LESSON_FORBIDDEN_MESSAGE =
  'Tiết này thuộc khoá: chỉ Admin và đội chuyên môn của khoá lưu link video, xem trạng thái đồng bộ và bấm Thử lại.';
export const PROTECTED_VIDEO_CLASS_LESSON_FORBIDDEN_MESSAGE =
  'Bạn chỉ xem được nội dung lớp này. Xem trạng thái đồng bộ và Thử lại video cần Admin, gia sư của lớp, Quản lý lớp hoặc Trưởng ban Đào tạo.';
export const PROTECTED_VIDEO_SESSION_FORBIDDEN_MESSAGE =
  'Chỉ người sửa được buổi này (Admin, gia sư dạy buổi, Quản lý lớp) mới xem trạng thái đồng bộ recording và bấm Thử lại.';
export const PROTECTED_VIDEO_LINK_NOT_ATTACHED_MESSAGE =
  'Link này không phải link video đang lưu ở tiết / buổi đã chọn. Lưu link trước rồi mới xem trạng thái đồng bộ.';
export const PROTECTED_VIDEO_RECORDING_DISABLED_MESSAGE =
  'Khoá của lớp không bật «Ghi hình buổi học»: link chỉ lưu ở buổi, không đồng bộ kho video.';

/** Số lớp tối đa dò khi xét «xem được tiết khoá qua nội dung lớp» (chỉ ở nhánh bị chặn). */
const COURSE_LESSON_VIEW_CLASS_PROBE_LIMIT = 50;

/**
 * Ai xem được trạng thái Đồng bộ video và bấm «Thử lại» (CONTEXT «Đồng bộ video»,
 * 24/12/2026): người **lưu được link** ở tiết / buổi đó.
 * - Tiết của khoá: Admin + đội chuyên môn của khoá (`canManageCourse`).
 * - Tiết riêng của lớp (cũ): người quản lý nội dung lớp (`manage`).
 * - Recording buổi: người sửa được buổi qua staff-ops — Admin, gia sư dạy buổi
 *   (phân công active), Quản lý lớp (mọi buổi của lớp). Kế toán chi / Trưởng ban
 *   Đào tạo không sửa nội dung buổi nên không có quyền này.
 * Chỉ nhận link đang gắn với tiết / buổi đó (không nhận link tuỳ ý).
 * Ngoài phạm vi xem → 404; xem được tiết / buổi nhưng không lưu được link → 403.
 */
@Injectable()
export class ProtectedVideoAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courseAccess: CourseAccessService,
    private readonly staffOperationsAccess: StaffOperationsAccessService,
  ) {}

  /**
   * Kiểm quyền rồi trả `youtube_id` của link đang lưu; `null` khi link không phải
   * YouTube (không có gì để đồng bộ). Ném 400 / 403 / 404 theo luật ở trên.
   */
  async assertCanSyncLink(
    actor: ProtectedVideoSyncActor,
    source: ProtectedVideoSyncSource,
    url: string,
  ): Promise<string | null> {
    const savedUrl =
      source.kind === 'lesson'
        ? await this.assertCanSaveLessonVideo(actor, source.lessonId)
        : await this.assertCanSaveSessionRecording(actor, source.sessionId);

    const youtubeId = extractYouTubeId(url);
    if (!youtubeId) return null;
    if (extractYouTubeId(savedUrl) !== youtubeId) {
      throw new BadRequestException(PROTECTED_VIDEO_LINK_NOT_ATTACHED_MESSAGE);
    }
    return youtubeId;
  }

  private async assertCanSaveLessonVideo(
    actor: ProtectedVideoSyncActor,
    lessonId: string,
  ): Promise<string | null> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: { id: true, courseId: true, classId: true, videoUrl: true },
    });
    if (!lesson) {
      throw new NotFoundException(PROTECTED_VIDEO_LESSON_NOT_FOUND_MESSAGE);
    }

    if (lesson.classId) {
      const { level, isFormerTeacher } = await resolveClassContentAccess(
        this.prisma,
        lesson.classId,
        actor,
      );
      if (level === 'none') {
        // Gia sư đã nghỉ dạy lớp: lớp vẫn trong phạm vi xem → 403 lý do
        // (25/12/2026), không phải 404.
        if (isFormerTeacher) throw new FormerClassTeacherForbiddenException();
        throw new NotFoundException(PROTECTED_VIDEO_LESSON_NOT_FOUND_MESSAGE);
      }
      if (level !== 'manage') {
        throw new ForbiddenException(
          PROTECTED_VIDEO_CLASS_LESSON_FORBIDDEN_MESSAGE,
        );
      }
      return lesson.videoUrl;
    }

    if (!lesson.courseId) {
      throw new NotFoundException(PROTECTED_VIDEO_LESSON_NOT_FOUND_MESSAGE);
    }
    const courseActor = await this.courseAccess.resolveActor(
      actor.userId,
      actor.roleType,
    );
    if (await this.courseAccess.canManageCourse(courseActor, lesson.courseId)) {
      return lesson.videoUrl;
    }
    // Gia sư / Quản lý lớp… thấy tiết khoá trong nội dung lớp (chỉ đọc) → 403.
    // Chỉ thấy qua lớp mình đã nghỉ dạy → 403 lý do nghỉ dạy (25/12/2026).
    const classView = await this.resolveLessonViewThroughClassContent(
      actor,
      lesson.id,
    );
    if (classView === 'view') {
      throw new ForbiddenException(
        PROTECTED_VIDEO_COURSE_LESSON_FORBIDDEN_MESSAGE,
      );
    }
    if (classView === 'former_teacher') {
      throw new FormerClassTeacherForbiddenException();
    }
    throw new NotFoundException(PROTECTED_VIDEO_LESSON_NOT_FOUND_MESSAGE);
  }

  /**
   * Tiết khoá có trong nội dung lớp nào actor xem được không. `view` thắng
   * `former_teacher`: còn một lớp xem được thì lý do 403 là «chỉ xem», không
   * phải «đã nghỉ dạy».
   */
  private async resolveLessonViewThroughClassContent(
    actor: ProtectedVideoSyncActor,
    lessonId: string,
  ): Promise<'view' | 'former_teacher' | 'none'> {
    const items = await this.prisma.classContentItem.findMany({
      where: { lessonId },
      select: { classId: true },
      distinct: ['classId'],
      take: COURSE_LESSON_VIEW_CLASS_PROBE_LIMIT,
    });
    let formerTeacher = false;
    for (const { classId } of items) {
      const { level, isFormerTeacher } = await resolveClassContentAccess(
        this.prisma,
        classId,
        actor,
      );
      if (level !== 'none') return 'view';
      formerTeacher ||= isFormerTeacher;
    }
    return formerTeacher ? 'former_teacher' : 'none';
  }

  private async assertCanSaveSessionRecording(
    actor: ProtectedVideoSyncActor,
    sessionId: string,
  ): Promise<string | null> {
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      select: { id: true, classId: true, teacherId: true, recordingUrl: true },
    });
    if (!session) {
      throw new NotFoundException(PROTECTED_VIDEO_SESSION_NOT_FOUND_MESSAGE);
    }

    let canEdit = false;
    try {
      const work = await this.staffOperationsAccess.resolveClassWorkAccess(
        actor.userId,
        actor.roleType,
        session.classId,
      );
      canEdit = canWorkOnClassSession(work, session.teacherId);
    } catch (error) {
      // Gia sư đã nghỉ dạy lớp: giữ lý do «chỉ xem» thay vì 403 chung.
      if (error instanceof FormerClassTeacherForbiddenException) throw error;
      if (!(error instanceof ForbiddenException)) throw error;
    }

    if (!canEdit) {
      if (await this.canViewClass(actor, session.classId)) {
        throw new ForbiddenException(PROTECTED_VIDEO_SESSION_FORBIDDEN_MESSAGE);
      }
      throw new NotFoundException(PROTECTED_VIDEO_SESSION_NOT_FOUND_MESSAGE);
    }

    const recording = await this.prisma.class.findUnique({
      where: { id: session.classId },
      select: { course: { select: { recordSessions: true } } },
    });
    if (!recording?.course.recordSessions) {
      throw new BadRequestException(PROTECTED_VIDEO_RECORDING_DISABLED_MESSAGE);
    }
    return session.recordingUrl;
  }

  /** Phạm vi xem lớp của staff-ops (`resolveClassAccess`): ném 404 khi ngoài phạm vi. */
  private async canViewClass(
    actor: ProtectedVideoSyncActor,
    classId: string,
  ): Promise<boolean> {
    if (actor.roleType === UserRole.admin) return true;
    const staff = await this.prisma.staffInfo.findFirst({
      where: { userId: actor.userId },
      select: { id: true, roles: true },
    });
    // `resolveClassAccess` coi roles rỗng là admin — staff không role thì không xem gì.
    if (!staff || staff.roles.length === 0) return false;
    try {
      await this.staffOperationsAccess.resolveClassAccess(staff, classId);
      return true;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ForbiddenException
      ) {
        return false;
      }
      throw error;
    }
  }
}
