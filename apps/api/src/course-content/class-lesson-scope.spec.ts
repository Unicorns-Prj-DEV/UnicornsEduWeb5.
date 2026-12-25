/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaServiceMock {},
}));

jest.mock('../../generated/client', () => ({}));

jest.mock('../action-history/action-history.service', () => ({
  ActionHistoryService: class ActionHistoryServiceMock {},
}));

import 'reflect-metadata';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { StaffRole, UserRole } from 'generated/enums';
import { ALLOW_STAFF_ROLES_ON_ADMIN_KEY } from 'src/auth/decorators/allow-staff-roles-on-admin.decorator';
import { CLASS_CONTENT_MANAGE_FORBIDDEN_MESSAGE } from 'src/common/class-content-access';
import { CourseAccessService } from '../class/course-access.service';
import { ClassLessonController } from './class-lesson.controller';
import {
  CLASS_LESSON_EDIT_IN_COURSE_MESSAGE,
  CourseLessonService,
} from './course-lesson.service';
import { CLASS_CONTENT_STAFF_ROLES } from './course-tree-roles';

/**
 * 24/12/2026 — route tiết theo lớp (`/class/:classId/lessons`) cùng role với
 * tab Chuyên đề (`CLASS_CONTENT_STAFF_ROLES`). Đọc = phạm vi xem nội dung lớp
 * (thêm Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH); ngoài phạm vi → 404.
 * Tiết phải thuộc nội dung lớp trên URL (đóng IDOR); sửa / xoá chỉ tiết riêng
 * cũ của lớp, tiết khoá → 403 «sửa trong khoá».
 */
describe('ClassLessonController + CourseLessonService — phạm vi lớp', () => {
  let service: CourseLessonService;
  let mockPrisma: Record<string, any>;

  const staffActor = {
    userId: 'user-staff-1',
    userEmail: 'staff@test.com',
    roleType: UserRole.staff,
  };
  const adminActor = { ...staffActor, roleType: UserRole.admin };

  /** Tiết riêng cũ của lớp cls-1. */
  const classLesson = {
    id: 'lesson-class',
    kind: 'theory',
    classId: 'cls-1',
    courseId: null,
    archivedAt: null,
    videoUrl: null,
    content: '<p>a</p>',
  };
  /** Tiết của khoá, đang nằm trong nội dung lớp cls-1. */
  const courseLesson = {
    ...classLesson,
    id: 'lesson-course',
    classId: null,
    courseId: 'course-1',
  };

  function asStaff(
    roles: StaffRole[],
    { teaches = false, manages = false } = {},
  ) {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({ id: 'staff-1', roles });
    mockPrisma.classTeacher.findFirst.mockResolvedValue(
      teaches ? { teacherId: 'staff-1' } : null,
    );
    mockPrisma.class.findUnique.mockResolvedValue({
      id: 'cls-1',
      trainingManagerStaffId: manages ? 'staff-1' : 'staff-other',
    });
  }

  beforeEach(() => {
    mockPrisma = {
      class: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'cls-1',
          trainingManagerStaffId: 'staff-other',
        }),
      },
      staffInfo: { findFirst: jest.fn() },
      classTeacher: { findFirst: jest.fn().mockResolvedValue(null) },
      classContentItem: {
        findFirst: jest.fn().mockResolvedValue(null),
        deleteMany: jest.fn().mockReturnValue('deleteMany-op'),
      },
      lesson: {
        findUnique: jest.fn().mockResolvedValue(classLesson),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        update: jest
          .fn()
          .mockImplementation(
            ({ data }: { data: Record<string, unknown> }) => ({
              ...classLesson,
              ...data,
            }),
          ),
        delete: jest.fn().mockReturnValue('delete-op'),
      },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    service = new CourseLessonService(
      mockPrisma as any,
      {} as any,
      new CourseAccessService(mockPrisma as any),
    );
  });

  it.each([
    'createLesson',
    'updateLesson',
    'deleteLesson',
    'getTopics',
    'getTopic',
    'reorderLessons',
  ])('%s mở cho đúng CLASS_CONTENT_STAFF_ROLES', (methodName) => {
    const handler = (ClassLessonController.prototype as any)[methodName];
    expect(
      Reflect.getMetadata(ALLOW_STAFF_ROLES_ON_ADMIN_KEY, handler),
    ).toEqual([...CLASS_CONTENT_STAFF_ROLES]);
  });

  it('CLASS_CONTENT_STAFF_ROLES gồm Trưởng phòng Sale & CSKH (chỉ xem), không có Kế toán / CSKH', () => {
    expect(CLASS_CONTENT_STAFF_ROLES).toEqual(
      expect.arrayContaining([
        StaffRole.teacher,
        StaffRole.training,
        StaffRole.training_head,
        StaffRole.sale_customer_care_head,
      ]),
    );
    expect(CLASS_CONTENT_STAFF_ROLES).not.toContain(
      StaffRole.accountant_income,
    );
    expect(CLASS_CONTENT_STAFF_ROLES).not.toContain(StaffRole.customer_care);
  });

  describe('assertStaffCanReadClassLessons (phạm vi xem)', () => {
    it('Admin đọc được tiết của mọi lớp', async () => {
      await expect(
        service.assertStaffCanReadClassLessons('cls-1', adminActor),
      ).resolves.toBeUndefined();
      expect(mockPrisma.staffInfo.findFirst).not.toHaveBeenCalled();
    });

    it('lớp không tồn tại → 404', async () => {
      mockPrisma.class.findUnique.mockResolvedValue(null);
      await expect(
        service.assertStaffCanReadClassLessons('cls-x', staffActor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each<[string, StaffRole[], { teaches?: boolean; manages?: boolean }]>([
      ['gia sư active của lớp', [StaffRole.teacher], { teaches: true }],
      ['Quản lý lớp', [StaffRole.training], { manages: true }],
      ['Trưởng ban Đào tạo (mọi lớp)', [StaffRole.training_head], {}],
      [
        'Trưởng phòng Sale & CSKH (mọi lớp)',
        [StaffRole.sale_customer_care_head],
        {},
      ],
      ['staff role Admin', [StaffRole.admin], {}],
    ])('%s đọc được', async (_label, roles, opts) => {
      asStaff(roles, opts);
      await expect(
        service.assertStaffCanReadClassLessons('cls-1', staffActor),
      ).resolves.toBeUndefined();
    });

    it.each<[string, StaffRole[]]>([
      ['gia sư không dạy lớp', [StaffRole.teacher]],
      ['Ban Đào tạo không quản lý lớp', [StaffRole.training]],
      ['Kế toán thu', [StaffRole.accountant_income]],
      ['CSKH', [StaffRole.customer_care]],
    ])('%s → 404 (ngoài phạm vi xem)', async (_label, roles) => {
      asStaff(roles);
      await expect(
        service.assertStaffCanReadClassLessons('cls-1', staffActor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('getClassLesson — tiết phải thuộc nội dung lớp (IDOR)', () => {
    beforeEach(() => asStaff([StaffRole.teacher], { teaches: true }));

    it('tiết riêng cũ của lớp → trả tiết, không cần tra item', async () => {
      await expect(
        service.getClassLesson('cls-1', 'lesson-class', staffActor),
      ).resolves.toMatchObject({ id: 'lesson-class' });
      expect(mockPrisma.classContentItem.findFirst).not.toHaveBeenCalled();
    });

    it('tiết khoá đang có trong lớp (item chưa gỡ) → trả tiết', async () => {
      mockPrisma.lesson.findUnique.mockResolvedValue(courseLesson);
      mockPrisma.classContentItem.findFirst.mockResolvedValue({ id: 'cci-1' });
      await expect(
        service.getClassLesson('cls-1', 'lesson-course', staffActor),
      ).resolves.toMatchObject({ id: 'lesson-course' });
      expect(mockPrisma.classContentItem.findFirst).toHaveBeenCalledWith({
        where: { classId: 'cls-1', lessonId: 'lesson-course', removedAt: null },
        select: { id: true },
      });
    });

    it('tiết của lớp / khoá khác (không có trong lớp) → 404, kể cả Admin', async () => {
      mockPrisma.lesson.findUnique.mockResolvedValue({
        ...classLesson,
        classId: 'cls-other',
      });
      await expect(
        service.getClassLesson('cls-1', 'lesson-class', staffActor),
      ).rejects.toBeInstanceOf(NotFoundException);

      mockPrisma.lesson.findUnique.mockResolvedValue(courseLesson);
      await expect(
        service.getClassLesson('cls-1', 'lesson-course', adminActor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('tiết không tồn tại → 404', async () => {
      mockPrisma.lesson.findUnique.mockResolvedValue(null);
      await expect(
        service.getClassLesson('cls-1', 'lesson-x', staffActor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('ngoài phạm vi xem → 404 trước khi đọc tiết', async () => {
      asStaff([StaffRole.teacher]);
      await expect(
        service.getClassLesson('cls-1', 'lesson-class', staffActor),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockPrisma.lesson.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('updateClassLesson / deleteClassLesson', () => {
    it.each<[string, StaffRole[], { teaches?: boolean; manages?: boolean }]>([
      ['gia sư active của lớp', [StaffRole.teacher], { teaches: true }],
      ['Quản lý lớp', [StaffRole.training], { manages: true }],
      ['Trưởng ban Đào tạo', [StaffRole.training_head], {}],
    ])(
      '%s sửa / xoá được tiết riêng cũ của lớp',
      async (_label, roles, opts) => {
        asStaff(roles, opts);
        await expect(
          service.updateClassLesson(
            'cls-1',
            'lesson-class',
            { title: 'Mới' },
            staffActor,
          ),
        ).resolves.toMatchObject({ title: 'Mới' });
        expect(mockPrisma.lesson.update).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: 'lesson-class' } }),
        );

        await expect(
          service.deleteClassLesson('cls-1', 'lesson-class', staffActor),
        ).resolves.toBeUndefined();
        expect(mockPrisma.$transaction).toHaveBeenCalledWith([
          'deleteMany-op',
          'delete-op',
        ]);
      },
    );

    it('tiết khoá trong lớp → 403 «sửa trong khoá», kể cả Admin', async () => {
      mockPrisma.lesson.findUnique.mockResolvedValue(courseLesson);
      mockPrisma.classContentItem.findFirst.mockResolvedValue({ id: 'cci-1' });
      await expect(
        service.updateClassLesson(
          'cls-1',
          'lesson-course',
          { title: 'x' },
          adminActor,
        ),
      ).rejects.toThrow(
        new ForbiddenException(CLASS_LESSON_EDIT_IN_COURSE_MESSAGE),
      );
      await expect(
        service.deleteClassLesson('cls-1', 'lesson-course', adminActor),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockPrisma.lesson.update).not.toHaveBeenCalled();
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('tiết của lớp khác qua URL lớp mình dạy → 404, không sửa / xoá', async () => {
      asStaff([StaffRole.teacher], { teaches: true });
      mockPrisma.lesson.findUnique.mockResolvedValue({
        ...classLesson,
        classId: 'cls-other',
      });
      await expect(
        service.updateClassLesson(
          'cls-1',
          'lesson-class',
          { title: 'x' },
          staffActor,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.deleteClassLesson('cls-1', 'lesson-class', staffActor),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockPrisma.lesson.update).not.toHaveBeenCalled();
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('Trưởng phòng Sale & CSKH → 403 kèm lý do (chỉ xem)', async () => {
      asStaff([StaffRole.sale_customer_care_head]);
      await expect(
        service.updateClassLesson(
          'cls-1',
          'lesson-class',
          { title: 'x' },
          staffActor,
        ),
      ).rejects.toThrow(
        new ForbiddenException(CLASS_CONTENT_MANAGE_FORBIDDEN_MESSAGE),
      );
      await expect(
        service.deleteClassLesson('cls-1', 'lesson-class', staffActor),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockPrisma.lesson.update).not.toHaveBeenCalled();
    });

    it('ngoài phạm vi xem (Kế toán) → 404', async () => {
      asStaff([StaffRole.accountant_income]);
      await expect(
        service.updateClassLesson(
          'cls-1',
          'lesson-class',
          { title: 'x' },
          staffActor,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('tiết đã lưu trữ → 400', async () => {
      mockPrisma.lesson.findUnique.mockResolvedValue({
        ...classLesson,
        archivedAt: new Date(),
      });
      await expect(
        service.updateClassLesson(
          'cls-1',
          'lesson-class',
          { title: 'x' },
          adminActor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('controller nối classId vào service', () => {
    const user = {
      id: 'user-staff-1',
      email: 'staff@test.com',
      roleType: UserRole.staff,
    } as any;
    const actor = {
      userId: 'user-staff-1',
      userEmail: 'staff@test.com',
      roleType: 'staff',
    };

    it('getTopics không trả dữ liệu khi scope 404', async () => {
      const topicService = {
        assertStaffCanReadClassLessons: jest
          .fn()
          .mockRejectedValue(new NotFoundException()),
        getLessonsByClassId: jest.fn(),
      };
      const controller = new ClassLessonController(
        topicService as any,
        {} as any,
      );

      await expect(controller.getTopics(user, 'cls-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(topicService.assertStaffCanReadClassLessons).toHaveBeenCalledWith(
        'cls-1',
        actor,
      );
      expect(topicService.getLessonsByClassId).not.toHaveBeenCalled();
    });

    it('getTopic / updateLesson / deleteLesson dùng bản theo lớp', async () => {
      const topicService = {
        getClassLesson: jest.fn().mockResolvedValue({ id: 'lesson-1' }),
        updateClassLesson: jest.fn().mockResolvedValue({ id: 'lesson-1' }),
        deleteClassLesson: jest.fn().mockResolvedValue(undefined),
      };
      const controller = new ClassLessonController(
        topicService as any,
        {} as any,
      );

      await controller.getTopic(user, 'cls-1', 'lesson-1');
      await controller.updateLesson(user, 'cls-1', 'lesson-1', {
        title: 'x',
      } as any);
      await controller.deleteLesson(user, 'cls-1', 'lesson-1');

      expect(topicService.getClassLesson).toHaveBeenCalledWith(
        'cls-1',
        'lesson-1',
        actor,
      );
      expect(topicService.updateClassLesson).toHaveBeenCalledWith(
        'cls-1',
        'lesson-1',
        { title: 'x' },
        actor,
      );
      expect(topicService.deleteClassLesson).toHaveBeenCalledWith(
        'cls-1',
        'lesson-1',
        actor,
      );
    });
  });
});
