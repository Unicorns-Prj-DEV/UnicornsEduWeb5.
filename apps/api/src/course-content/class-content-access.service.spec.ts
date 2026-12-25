/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaServiceMock {},
}));

jest.mock('../../generated/client', () => ({}));

jest.mock('../action-history/action-history.service', () => ({
  ActionHistoryService: class ActionHistoryServiceMock {},
}));

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { StaffRole, UserRole } from 'generated/enums';
import { CLASS_CONTENT_MANAGE_FORBIDDEN_MESSAGE } from 'src/common/class-content-access';
import { FormerClassTeacherForbiddenException } from 'src/class/standing-teacher-filter';
import { CourseAccessService } from '../class/course-access.service';
import { ClassContentService } from './class-content.service';

/**
 * 24/12/2026 — `GET /class/:classId/content/access` (web ẩn / hiện nút cho
 * khớp API) và các route ghi của tab nội dung lớp theo cấp xem / quản lý.
 */
describe('ClassContentService — quyền xem / quản lý nội dung lớp', () => {
  let service: ClassContentService;
  let mockPrisma: Record<string, any>;

  const staffActor = {
    userId: 'user-staff-1',
    userEmail: 'staff@test.com',
    roleType: UserRole.staff,
  };
  const adminActor = { ...staffActor, roleType: UserRole.admin };

  function asStaff(
    roles: StaffRole[],
    { teaches = false, manages = false, lessonPlanMember = false } = {},
  ) {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({ id: 'staff-1', roles });
    mockPrisma.staffInfo.findUnique.mockResolvedValue({
      id: 'staff-1',
      roles,
    });
    mockPrisma.classTeacher.findFirst.mockResolvedValue(
      teaches ? { teacherId: 'staff-1' } : null,
    );
    mockPrisma.class.findUnique.mockResolvedValue({
      id: 'cls-1',
      courseId: 'course-1',
      trainingManagerStaffId: manages ? 'staff-1' : 'staff-other',
    });
    mockPrisma.courseLessonPlanMember.findUnique.mockResolvedValue(
      lessonPlanMember ? { id: 'm-1' } : null,
    );
  }

  beforeEach(() => {
    mockPrisma = {
      class: { findUnique: jest.fn() },
      staffInfo: { findFirst: jest.fn(), findUnique: jest.fn() },
      classTeacher: { findFirst: jest.fn() },
      courseLessonPlanMember: { findUnique: jest.fn() },
      classContentItem: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
      },
    };
    service = new ClassContentService(
      mockPrisma as any,
      {} as any,
      new CourseAccessService(mockPrisma as any),
    );
  });

  describe('getClassContentAccess', () => {
    it('user Admin: quản lý + sửa được khoá', async () => {
      mockPrisma.class.findUnique.mockResolvedValue({ courseId: 'course-1' });
      mockPrisma.staffInfo.findUnique.mockResolvedValue(null);
      await expect(
        service.getClassContentAccess('cls-1', adminActor),
      ).resolves.toEqual({
        canView: true,
        canManage: true,
        canGrade: true,
        courseId: 'course-1',
        canEditCourseContent: true,
      });
    });

    it('user Admin, lớp không tồn tại → 404', async () => {
      mockPrisma.class.findUnique.mockResolvedValue(null);
      await expect(
        service.getClassContentAccess('cls-x', adminActor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each<
      [
        string,
        StaffRole[],
        { teaches?: boolean; manages?: boolean; lessonPlanMember?: boolean },
        { canManage: boolean; canEditCourseContent: boolean },
      ]
    >([
      [
        'gia sư của lớp',
        [StaffRole.teacher],
        { teaches: true },
        { canManage: true, canEditCourseContent: false },
      ],
      [
        'Quản lý lớp',
        [StaffRole.training],
        { manages: true },
        { canManage: true, canEditCourseContent: false },
      ],
      [
        'Trưởng ban Đào tạo',
        [StaffRole.training_head],
        {},
        { canManage: true, canEditCourseContent: false },
      ],
      [
        'Trưởng phòng Sale & CSKH',
        [StaffRole.sale_customer_care_head],
        {},
        { canManage: false, canEditCourseContent: false },
      ],
      [
        'gia sư kiêm giáo án được gán khoá',
        [StaffRole.teacher, StaffRole.lesson_plan],
        { teaches: true, lessonPlanMember: true },
        { canManage: true, canEditCourseContent: true },
      ],
      [
        'staff role Admin',
        [StaffRole.admin],
        {},
        { canManage: true, canEditCourseContent: true },
      ],
    ])('%s', async (_label, roles, opts, expected) => {
      asStaff(roles, opts);
      await expect(
        service.getClassContentAccess('cls-1', staffActor),
      ).resolves.toEqual({
        canView: true,
        canManage: expected.canManage,
        canGrade: expected.canManage,
        courseId: 'course-1',
        canEditCourseContent: expected.canEditCourseContent,
      });
    });

    it.each<[string, StaffRole[]]>([
      ['Kế toán thu', [StaffRole.accountant_income]],
      ['CSKH', [StaffRole.customer_care]],
      ['gia sư lớp khác', [StaffRole.teacher]],
    ])('%s → 404 (ngoài phạm vi xem)', async (_label, roles) => {
      asStaff(roles);
      await expect(
        service.getClassContentAccess('cls-1', staffActor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    // 25/12/2026: lớp vẫn trong phạm vi xem của gia sư đã nghỉ dạy → 403 có
    // lý do, không phải 404 (web dựa vào đây để biết vì sao ẩn tab).
    it('gia sư đã nghỉ dạy lớp → 403 «đã nghỉ dạy lớp này»', async () => {
      asStaff([StaffRole.teacher]);
      mockPrisma.classTeacher.findFirst.mockResolvedValue({
        teacherId: 'staff-1',
        status: 'inactive',
      });
      await expect(
        service.getClassContentAccess('cls-1', staffActor),
      ).rejects.toThrow(new FormerClassTeacherForbiddenException());
    });

    it('gia sư đã nghỉ dạy nhưng là Quản lý lớp → vẫn quản lý', async () => {
      asStaff([StaffRole.teacher, StaffRole.training], { manages: true });
      mockPrisma.classTeacher.findFirst.mockResolvedValue({
        teacherId: 'staff-1',
        status: 'inactive',
      });
      await expect(
        service.getClassContentAccess('cls-1', staffActor),
      ).resolves.toMatchObject({ canView: true, canManage: true });
    });
  });

  describe('route ghi tab nội dung lớp', () => {
    it('Trưởng phòng đọc được danh sách nhưng ẩn / gỡ / đổi lịch → 403 kèm lý do', async () => {
      asStaff([StaffRole.sale_customer_care_head]);
      mockPrisma.classContentItem.findMany.mockResolvedValue([]);
      await expect(
        service.listClassContentItems('cls-1', staffActor),
      ).resolves.toEqual([]);

      const forbidden = new ForbiddenException(
        CLASS_CONTENT_MANAGE_FORBIDDEN_MESSAGE,
      );
      await expect(
        service.deleteClassContentItem('cls-1', 'cci-1', staffActor),
      ).rejects.toThrow(forbidden);
      await expect(
        service.restoreClassContentItem('cls-1', 'cci-1', staffActor),
      ).rejects.toThrow(forbidden);
      await expect(
        service.removeClassContentItem('cls-1', 'cci-1', staffActor),
      ).rejects.toThrow(forbidden);
      await expect(
        service.reorderClassContentItems('cls-1', ['cci-1'], staffActor),
      ).rejects.toThrow(forbidden);
      await expect(
        service.listCourseLessonsForClass('cls-1', staffActor),
      ).rejects.toThrow(forbidden);
      expect(mockPrisma.classContentItem.findUnique).not.toHaveBeenCalled();
    });

    it('Trưởng ban Đào tạo qua kiểm quyền ghi (lỗi tiếp theo là dữ liệu, không phải quyền)', async () => {
      asStaff([StaffRole.training_head]);
      mockPrisma.classContentItem.findUnique.mockResolvedValue(null);
      await expect(
        service.deleteClassContentItem('cls-1', 'cci-x', staffActor),
      ).rejects.toThrow('Class content item not found');
      expect(mockPrisma.classContentItem.findUnique).toHaveBeenCalled();
    });
  });
});
