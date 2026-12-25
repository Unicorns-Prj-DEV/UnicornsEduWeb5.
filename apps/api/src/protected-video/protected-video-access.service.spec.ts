import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { StaffRole, UserRole } from 'generated/enums';
import {
  resolveClassContentAccess,
  type ClassContentAccessLevel,
} from 'src/common/class-content-access';
import { FormerClassTeacherForbiddenException } from 'src/class/standing-teacher-filter';
import {
  PROTECTED_VIDEO_CLASS_LESSON_FORBIDDEN_MESSAGE,
  PROTECTED_VIDEO_COURSE_LESSON_FORBIDDEN_MESSAGE,
  PROTECTED_VIDEO_LINK_NOT_ATTACHED_MESSAGE,
  PROTECTED_VIDEO_RECORDING_DISABLED_MESSAGE,
  PROTECTED_VIDEO_SESSION_FORBIDDEN_MESSAGE,
  ProtectedVideoAccessService,
} from './protected-video-access.service';
import { ProtectedVideoController } from './protected-video.controller';

jest.mock('src/common/class-content-access', () => ({
  resolveClassContentAccess: jest.fn(),
}));

const mockedClassContentAccess = jest.mocked(resolveClassContentAccess);
const access = (level: ClassContentAccessLevel, isFormerTeacher = false) => ({
  level,
  isFormerTeacher,
});

const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const SAME_VIDEO_OTHER_FORM = 'https://youtu.be/dQw4w9WgXcQ?si=x';
const OTHER_VIDEO = 'https://youtu.be/aaaaaaaaaaa';

const staffActor = { userId: 'user-staff', roleType: UserRole.staff };
const adminActor = { userId: 'user-admin', roleType: UserRole.admin };

function buildService() {
  const prisma = {
    lesson: { findUnique: jest.fn() },
    session: { findUnique: jest.fn() },
    class: { findUnique: jest.fn() },
    classContentItem: { findMany: jest.fn().mockResolvedValue([]) },
    staffInfo: { findFirst: jest.fn() },
  };
  const courseAccess = {
    resolveActor: jest.fn().mockResolvedValue({
      userId: 'user-staff',
      staffId: 'staff-1',
      roles: [],
      isAdminUser: false,
    }),
    canManageCourse: jest.fn().mockResolvedValue(false),
  };
  const staffOps = {
    resolveClassWorkAccess: jest.fn(),
    resolveClassAccess: jest.fn(),
  };
  const service = new ProtectedVideoAccessService(
    prisma as never,
    courseAccess as never,
    staffOps as never,
  );
  return { service, prisma, courseAccess, staffOps };
}

describe('ProtectedVideoAccessService (Đồng bộ video — ai lưu được link, 24/12/2026)', () => {
  beforeEach(() => {
    mockedClassContentAccess.mockReset();
    mockedClassContentAccess.mockResolvedValue(access('none'));
  });

  describe('tiết của khoá: Admin + đội chuyên môn khoá', () => {
    const courseLesson = {
      id: 'lesson-1',
      courseId: 'course-1',
      classId: null,
      videoUrl: VIDEO,
    };

    it.each([
      ['Admin', adminActor],
      ['Ban Chuyên môn / Trưởng ban Chuyên môn được gán khoá', staffActor],
    ])('%s → được (trả youtube_id)', async (_label, actor) => {
      const { service, prisma, courseAccess } = buildService();
      prisma.lesson.findUnique.mockResolvedValue(courseLesson);
      courseAccess.canManageCourse.mockResolvedValue(true);

      await expect(
        service.assertCanSyncLink(
          actor,
          { kind: 'lesson', lessonId: 'lesson-1' },
          SAME_VIDEO_OTHER_FORM,
        ),
      ).resolves.toBe('dQw4w9WgXcQ');
      expect(courseAccess.canManageCourse).toHaveBeenCalledWith(
        expect.anything(),
        'course-1',
      );
    });

    it('gia sư / Quản lý lớp / Trưởng ban Đào tạo thấy tiết trong nội dung lớp → 403 kèm lý do', async () => {
      const { service, prisma } = buildService();
      prisma.lesson.findUnique.mockResolvedValue(courseLesson);
      prisma.classContentItem.findMany.mockResolvedValue([
        { classId: 'class-a' },
        { classId: 'class-b' },
      ]);
      mockedClassContentAccess
        .mockResolvedValueOnce(access('none'))
        .mockResolvedValueOnce(access('manage'));

      await expect(
        service.assertCanSyncLink(
          staffActor,
          { kind: 'lesson', lessonId: 'lesson-1' },
          VIDEO,
        ),
      ).rejects.toThrow(
        new ForbiddenException(PROTECTED_VIDEO_COURSE_LESSON_FORBIDDEN_MESSAGE),
      );
      expect(mockedClassContentAccess).toHaveBeenCalledTimes(2);
    });

    it('Trưởng phòng Sale & CSKH (chỉ xem nội dung lớp) → 403', async () => {
      const { service, prisma } = buildService();
      prisma.lesson.findUnique.mockResolvedValue(courseLesson);
      prisma.classContentItem.findMany.mockResolvedValue([
        { classId: 'class-a' },
      ]);
      mockedClassContentAccess.mockResolvedValue(access('view'));

      await expect(
        service.assertCanSyncLink(
          staffActor,
          { kind: 'lesson', lessonId: 'lesson-1' },
          VIDEO,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    // 25/12/2026: chỉ thấy tiết qua lớp mình đã nghỉ dạy → 403 lý do nghỉ dạy.
    it('gia sư đã nghỉ dạy mọi lớp có tiết → 403 «đã nghỉ dạy lớp này»', async () => {
      const { service, prisma } = buildService();
      prisma.lesson.findUnique.mockResolvedValue(courseLesson);
      prisma.classContentItem.findMany.mockResolvedValue([
        { classId: 'class-a' },
        { classId: 'class-b' },
      ]);
      mockedClassContentAccess
        .mockResolvedValueOnce(access('none', true))
        .mockResolvedValueOnce(access('none'));

      await expect(
        service.assertCanSyncLink(
          staffActor,
          { kind: 'lesson', lessonId: 'lesson-1' },
          VIDEO,
        ),
      ).rejects.toThrow(new FormerClassTeacherForbiddenException());
    });

    it('đã nghỉ dạy lớp A nhưng còn xem lớp B → 403 «chỉ xem» (lý do xem thắng)', async () => {
      const { service, prisma } = buildService();
      prisma.lesson.findUnique.mockResolvedValue(courseLesson);
      prisma.classContentItem.findMany.mockResolvedValue([
        { classId: 'class-a' },
        { classId: 'class-b' },
      ]);
      mockedClassContentAccess
        .mockResolvedValueOnce(access('none', true))
        .mockResolvedValueOnce(access('manage'));

      await expect(
        service.assertCanSyncLink(
          staffActor,
          { kind: 'lesson', lessonId: 'lesson-1' },
          VIDEO,
        ),
      ).rejects.toThrow(
        new ForbiddenException(PROTECTED_VIDEO_COURSE_LESSON_FORBIDDEN_MESSAGE),
      );
    });

    it('Ban Chuyên môn khoá khác / Kế toán (ngoài phạm vi xem) → 404', async () => {
      const { service, prisma } = buildService();
      prisma.lesson.findUnique.mockResolvedValue(courseLesson);
      prisma.classContentItem.findMany.mockResolvedValue([
        { classId: 'class-a' },
      ]);

      await expect(
        service.assertCanSyncLink(
          staffActor,
          { kind: 'lesson', lessonId: 'lesson-1' },
          VIDEO,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('tiết không tồn tại → 404', async () => {
      const { service, prisma } = buildService();
      prisma.lesson.findUnique.mockResolvedValue(null);

      await expect(
        service.assertCanSyncLink(
          adminActor,
          { kind: 'lesson', lessonId: 'missing' },
          VIDEO,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('link tuỳ ý (không phải link đang lưu ở tiết) → 400', async () => {
      const { service, prisma, courseAccess } = buildService();
      prisma.lesson.findUnique.mockResolvedValue(courseLesson);
      courseAccess.canManageCourse.mockResolvedValue(true);

      await expect(
        service.assertCanSyncLink(
          adminActor,
          { kind: 'lesson', lessonId: 'lesson-1' },
          OTHER_VIDEO,
        ),
      ).rejects.toThrow(
        new BadRequestException(PROTECTED_VIDEO_LINK_NOT_ATTACHED_MESSAGE),
      );
    });

    it('link không phải YouTube → null (không có gì để đồng bộ), vẫn kiểm quyền trước', async () => {
      const { service, prisma, courseAccess } = buildService();
      prisma.lesson.findUnique.mockResolvedValue({
        ...courseLesson,
        videoUrl: 'https://drive.google.com/file/d/abc',
      });
      courseAccess.canManageCourse.mockResolvedValue(true);

      await expect(
        service.assertCanSyncLink(
          adminActor,
          { kind: 'lesson', lessonId: 'lesson-1' },
          'https://drive.google.com/file/d/abc',
        ),
      ).resolves.toBeNull();
      expect(courseAccess.canManageCourse).toHaveBeenCalled();
    });
  });

  describe('tiết riêng của lớp (cũ): người quản lý nội dung lớp', () => {
    const classLesson = {
      id: 'lesson-c',
      courseId: null,
      classId: 'class-1',
      videoUrl: VIDEO,
    };

    it('manage (Admin, gia sư lớp, Quản lý lớp, Trưởng ban Đào tạo) → được', async () => {
      const { service, prisma, courseAccess } = buildService();
      prisma.lesson.findUnique.mockResolvedValue(classLesson);
      mockedClassContentAccess.mockResolvedValue(access('manage'));

      await expect(
        service.assertCanSyncLink(
          staffActor,
          { kind: 'lesson', lessonId: 'lesson-c' },
          VIDEO,
        ),
      ).resolves.toBe('dQw4w9WgXcQ');
      expect(courseAccess.canManageCourse).not.toHaveBeenCalled();
    });

    it('view (Trưởng phòng Sale & CSKH) → 403', async () => {
      const { service, prisma } = buildService();
      prisma.lesson.findUnique.mockResolvedValue(classLesson);
      mockedClassContentAccess.mockResolvedValue(access('view'));

      await expect(
        service.assertCanSyncLink(
          staffActor,
          { kind: 'lesson', lessonId: 'lesson-c' },
          VIDEO,
        ),
      ).rejects.toThrow(
        new ForbiddenException(PROTECTED_VIDEO_CLASS_LESSON_FORBIDDEN_MESSAGE),
      );
    });

    it('gia sư đã nghỉ dạy lớp → 403 «đã nghỉ dạy lớp này» (25/12/2026)', async () => {
      const { service, prisma } = buildService();
      prisma.lesson.findUnique.mockResolvedValue(classLesson);
      mockedClassContentAccess.mockResolvedValue(access('none', true));

      await expect(
        service.assertCanSyncLink(
          staffActor,
          { kind: 'lesson', lessonId: 'lesson-c' },
          VIDEO,
        ),
      ).rejects.toThrow(new FormerClassTeacherForbiddenException());
    });

    it('none (gia sư lớp khác, Kế toán) → 404', async () => {
      const { service, prisma } = buildService();
      prisma.lesson.findUnique.mockResolvedValue(classLesson);

      await expect(
        service.assertCanSyncLink(
          staffActor,
          { kind: 'lesson', lessonId: 'lesson-c' },
          VIDEO,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('recording buổi: người sửa được buổi', () => {
    const session = {
      id: 'session-1',
      classId: 'class-1',
      teacherId: 'staff-teacher',
      recordingUrl: VIDEO,
    };

    function withSession(
      ctx: ReturnType<typeof buildService>,
      recordSessions = true,
    ) {
      ctx.prisma.session.findUnique.mockResolvedValue(session);
      ctx.prisma.class.findUnique.mockResolvedValue({
        course: { recordSessions },
      });
    }

    it.each([
      [
        'Admin',
        {
          staffId: null,
          isAdmin: true,
          isClassTeacher: false,
          isClassManager: false,
        },
      ],
      [
        'gia sư dạy buổi',
        {
          staffId: 'staff-teacher',
          isAdmin: false,
          isClassTeacher: true,
          isClassManager: false,
        },
      ],
      [
        'Quản lý lớp (buổi của gia sư khác)',
        {
          staffId: 'staff-manager',
          isAdmin: false,
          isClassTeacher: false,
          isClassManager: true,
        },
      ],
    ])('%s → được', async (_label, work) => {
      const ctx = buildService();
      withSession(ctx);
      ctx.staffOps.resolveClassWorkAccess.mockResolvedValue(work);

      await expect(
        ctx.service.assertCanSyncLink(
          staffActor,
          { kind: 'session', sessionId: 'session-1' },
          VIDEO,
        ),
      ).resolves.toBe('dQw4w9WgXcQ');
    });

    it('gia sư cùng lớp, buổi của gia sư khác → 403', async () => {
      const ctx = buildService();
      withSession(ctx);
      ctx.staffOps.resolveClassWorkAccess.mockResolvedValue({
        staffId: 'staff-other',
        isAdmin: false,
        isClassTeacher: true,
        isClassManager: false,
      });
      ctx.prisma.staffInfo.findFirst.mockResolvedValue({
        id: 'staff-other',
        roles: [StaffRole.teacher],
      });
      ctx.staffOps.resolveClassAccess.mockResolvedValue({ mode: 'teacher' });

      await expect(
        ctx.service.assertCanSyncLink(
          staffActor,
          { kind: 'session', sessionId: 'session-1' },
          VIDEO,
        ),
      ).rejects.toThrow(
        new ForbiddenException(PROTECTED_VIDEO_SESSION_FORBIDDEN_MESSAGE),
      );
    });

    it.each([
      ['Trưởng ban Đào tạo (lớp không quản lý)', StaffRole.training_head],
      [
        'Kế toán chi (chỉ đổi thanh toán / Dạy thử)',
        StaffRole.accountant_expense,
      ],
    ])(
      '%s → 403 (xem được lớp, không sửa nội dung buổi)',
      async (_label, role) => {
        const ctx = buildService();
        withSession(ctx);
        ctx.staffOps.resolveClassWorkAccess.mockRejectedValue(
          new ForbiddenException('no work access'),
        );
        ctx.prisma.staffInfo.findFirst.mockResolvedValue({
          id: 'staff-x',
          roles: [role],
        });
        ctx.staffOps.resolveClassAccess.mockResolvedValue({ mode: 'admin' });

        await expect(
          ctx.service.assertCanSyncLink(
            staffActor,
            { kind: 'session', sessionId: 'session-1' },
            VIDEO,
          ),
        ).rejects.toBeInstanceOf(ForbiddenException);
      },
    );

    it('CSKH không chăm học sinh lớp / gia sư lớp khác → 404', async () => {
      const ctx = buildService();
      withSession(ctx);
      ctx.staffOps.resolveClassWorkAccess.mockRejectedValue(
        new ForbiddenException('no work access'),
      );
      ctx.prisma.staffInfo.findFirst.mockResolvedValue({
        id: 'staff-cs',
        roles: [StaffRole.customer_care],
      });
      ctx.staffOps.resolveClassAccess.mockRejectedValue(
        new NotFoundException('Class not found'),
      );

      await expect(
        ctx.service.assertCanSyncLink(
          staffActor,
          { kind: 'session', sessionId: 'session-1' },
          VIDEO,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('staff không có role nào → 404 (không coi là admin)', async () => {
      const ctx = buildService();
      withSession(ctx);
      ctx.staffOps.resolveClassWorkAccess.mockRejectedValue(
        new ForbiddenException('no work access'),
      );
      ctx.prisma.staffInfo.findFirst.mockResolvedValue({
        id: 'staff-empty',
        roles: [],
      });

      await expect(
        ctx.service.assertCanSyncLink(
          staffActor,
          { kind: 'session', sessionId: 'session-1' },
          VIDEO,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(ctx.staffOps.resolveClassAccess).not.toHaveBeenCalled();
    });

    it('khoá tắt «Ghi hình buổi học» → 400', async () => {
      const ctx = buildService();
      withSession(ctx, false);
      ctx.staffOps.resolveClassWorkAccess.mockResolvedValue({
        staffId: null,
        isAdmin: true,
        isClassTeacher: false,
        isClassManager: false,
      });

      await expect(
        ctx.service.assertCanSyncLink(
          adminActor,
          { kind: 'session', sessionId: 'session-1' },
          VIDEO,
        ),
      ).rejects.toThrow(
        new BadRequestException(PROTECTED_VIDEO_RECORDING_DISABLED_MESSAGE),
      );
    });

    it('buổi không tồn tại → 404', async () => {
      const ctx = buildService();
      ctx.prisma.session.findUnique.mockResolvedValue(null);

      await expect(
        ctx.service.assertCanSyncLink(
          adminActor,
          { kind: 'session', sessionId: 'missing' },
          VIDEO,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});

describe('ProtectedVideoController (gắn tiết / buổi)', () => {
  function buildController() {
    const protectedVideos = {
      getStatus: jest.fn().mockResolvedValue({ status: 'ready' }),
      retry: jest.fn().mockResolvedValue({ status: 'queued' }),
    };
    const access = { assertCanSyncLink: jest.fn() };
    const controller = new ProtectedVideoController(
      protectedVideos as never,
      access as never,
    );
    return { controller, protectedVideos, access };
  }
  const user = {
    id: 'user-1',
    email: 'u@example.com',
    roleType: UserRole.staff,
  } as never;

  it.each([
    ['thiếu cả hai', undefined, undefined],
    ['có cả hai', 'lesson-1', 'session-1'],
  ])(
    '%s lessonId / sessionId → 400, không gọi kho video',
    async (_l, lessonId, sessionId) => {
      const { controller, protectedVideos, access } = buildController();

      await expect(
        controller.getStatus(user, VIDEO, lessonId, sessionId),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        controller.retry(user, { url: VIDEO, lessonId, sessionId }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(access.assertCanSyncLink).not.toHaveBeenCalled();
      expect(protectedVideos.getStatus).not.toHaveBeenCalled();
      expect(protectedVideos.retry).not.toHaveBeenCalled();
    },
  );

  it('kiểm quyền theo tiết rồi mới đọc trạng thái', async () => {
    const { controller, protectedVideos, access } = buildController();
    access.assertCanSyncLink.mockResolvedValue('dQw4w9WgXcQ');

    await expect(
      controller.getStatus(user, VIDEO, 'lesson-1', undefined),
    ).resolves.toEqual({ status: 'ready' });
    expect(access.assertCanSyncLink).toHaveBeenCalledWith(
      { userId: 'user-1', roleType: UserRole.staff },
      { kind: 'lesson', lessonId: 'lesson-1' },
      VIDEO,
    );
    expect(protectedVideos.getStatus).toHaveBeenCalledWith(VIDEO);
  });

  it('bị chặn (403/404) → không gửi lại UNIOJ', async () => {
    const { controller, protectedVideos, access } = buildController();
    access.assertCanSyncLink.mockRejectedValue(new ForbiddenException('x'));

    await expect(
      controller.retry(user, { url: VIDEO, sessionId: 'session-1' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(protectedVideos.retry).not.toHaveBeenCalled();
  });

  it('link không phải YouTube → null, không gọi kho video', async () => {
    const { controller, protectedVideos, access } = buildController();
    access.assertCanSyncLink.mockResolvedValue(null);

    await expect(
      controller.retry(user, {
        url: 'https://drive.google.com/x',
        sessionId: 'session-1',
      }),
    ).resolves.toBeNull();
    expect(protectedVideos.retry).not.toHaveBeenCalled();
  });
});
