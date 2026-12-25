import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { StaffRole, UserRole } from 'generated/enums';
import {
  assertClassContentManage,
  assertClassContentView,
  CLASS_CONTENT_GRADE_FORBIDDEN_MESSAGE,
  CLASS_CONTENT_MANAGE_FORBIDDEN_MESSAGE,
  resolveClassContentAccessLevel,
} from './class-content-access';
import {
  FORMER_CLASS_TEACHER_READONLY_MESSAGE,
  FormerClassTeacherForbiddenException,
} from '../class/standing-teacher-filter';

const CLASS_ID = 'cls-1';
const STAFF_ID = 'staff-1';

type Scenario = {
  roles?: StaffRole[];
  /** Có hồ sơ staff không (mặc định có). */
  hasStaff?: boolean;
  /** Phân công gia sư active của lớp. */
  teaches?: boolean;
  /** `class_teachers.status` của dòng phân công khi `teaches` (mặc định `'active'`). */
  teacherStatus?: string | null;
  /** Còn dòng phân công nhưng đã nghỉ dạy lớp (`status = 'inactive'`). */
  formerTeacher?: boolean;
  /** Quản lý lớp (`class.trainingManagerStaffId`). */
  manages?: boolean;
  /** Lớp tồn tại (mặc định có). */
  classExists?: boolean;
};

function buildPrisma(scenario: Scenario) {
  const {
    roles = [],
    hasStaff = true,
    teaches = false,
    teacherStatus = 'active',
    formerTeacher = false,
    manages = false,
    classExists = true,
  } = scenario;
  const assignment = teaches
    ? { teacherId: STAFF_ID, status: teacherStatus }
    : formerTeacher
      ? { teacherId: STAFF_ID, status: 'inactive' }
      : null;
  return {
    staffInfo: {
      findFirst: jest
        .fn()
        .mockResolvedValue(hasStaff ? { id: STAFF_ID, roles } : null),
    },
    classTeacher: {
      findFirst: jest.fn().mockResolvedValue(assignment),
    },
    class: {
      findUnique: jest.fn().mockResolvedValue(
        classExists
          ? {
              id: CLASS_ID,
              trainingManagerStaffId: manages ? STAFF_ID : 'staff-other',
            }
          : null,
      ),
    },
  };
}

const staffActor = { userId: 'user-1', roleType: UserRole.staff };

async function levelOf(scenario: Scenario) {
  return resolveClassContentAccessLevel(
    buildPrisma(scenario) as never,
    CLASS_ID,
    staffActor,
  );
}

describe('class-content-access (24/12/2026: view vs manage nội dung lớp)', () => {
  describe('resolveClassContentAccessLevel', () => {
    it('user Admin → manage, không truy vấn staff / lớp', async () => {
      const prisma = buildPrisma({});
      await expect(
        resolveClassContentAccessLevel(prisma as never, CLASS_ID, {
          userId: 'admin-1',
          roleType: UserRole.admin,
        }),
      ).resolves.toBe('manage');
      expect(prisma.staffInfo.findFirst).not.toHaveBeenCalled();
      expect(prisma.class.findUnique).not.toHaveBeenCalled();
    });

    it('staff role admin → manage, không cần lớp', async () => {
      const prisma = buildPrisma({ roles: [StaffRole.admin] });
      await expect(
        resolveClassContentAccessLevel(prisma as never, CLASS_ID, staffActor),
      ).resolves.toBe('manage');
      expect(prisma.classTeacher.findFirst).not.toHaveBeenCalled();
    });

    it('gia sư active của lớp → manage (đọc status phân công)', async () => {
      const prisma = buildPrisma({ roles: [StaffRole.teacher], teaches: true });
      await expect(
        resolveClassContentAccessLevel(prisma as never, CLASS_ID, staffActor),
      ).resolves.toBe('manage');
      expect(prisma.classTeacher.findFirst).toHaveBeenCalledWith({
        where: { classId: CLASS_ID, teacherId: STAFF_ID },
        select: { teacherId: true, status: true },
      });
    });

    it('phân công status null (coi như active) → manage', async () => {
      await expect(
        levelOf({
          roles: [StaffRole.teacher],
          teaches: true,
          teacherStatus: null,
        }),
      ).resolves.toBe('manage');
    });

    it('gia sư đã nghỉ dạy lớp → none (không quản lý nội dung)', async () => {
      await expect(
        levelOf({ roles: [StaffRole.teacher], formerTeacher: true }),
      ).resolves.toBe('none');
    });

    it('đã nghỉ dạy + Quản lý lớp → manage (hợp quyền)', async () => {
      await expect(
        levelOf({
          roles: [StaffRole.teacher, StaffRole.training],
          formerTeacher: true,
          manages: true,
        }),
      ).resolves.toBe('manage');
    });

    it('đã nghỉ dạy + Trưởng phòng Sale & CSKH → view (hợp quyền)', async () => {
      await expect(
        levelOf({
          roles: [StaffRole.teacher, StaffRole.sale_customer_care_head],
          formerTeacher: true,
        }),
      ).resolves.toBe('view');
    });

    it('gia sư lớp khác → none', async () => {
      await expect(levelOf({ roles: [StaffRole.teacher] })).resolves.toBe(
        'none',
      );
    });

    it('phân công còn sót nhưng đã bỏ role gia sư → none', async () => {
      const prisma = buildPrisma({
        roles: [StaffRole.accountant_income],
        teaches: true,
      });
      await expect(
        resolveClassContentAccessLevel(prisma as never, CLASS_ID, staffActor),
      ).resolves.toBe('none');
      expect(prisma.classTeacher.findFirst).not.toHaveBeenCalled();
    });

    it('Quản lý lớp (Ban Đào tạo được giao lớp) → manage', async () => {
      await expect(
        levelOf({ roles: [StaffRole.training], manages: true }),
      ).resolves.toBe('manage');
    });

    it('Ban Đào tạo không quản lý lớp → none', async () => {
      await expect(levelOf({ roles: [StaffRole.training] })).resolves.toBe(
        'none',
      );
    });

    it('Trưởng ban Đào tạo → manage trên mọi lớp (không dạy, không quản lý)', async () => {
      await expect(levelOf({ roles: [StaffRole.training_head] })).resolves.toBe(
        'manage',
      );
    });

    it('Trưởng ban Đào tạo, lớp không tồn tại → none (404)', async () => {
      await expect(
        levelOf({ roles: [StaffRole.training_head], classExists: false }),
      ).resolves.toBe('none');
    });

    it('Trưởng phòng Sale & CSKH → view trên mọi lớp', async () => {
      await expect(
        levelOf({ roles: [StaffRole.sale_customer_care_head] }),
      ).resolves.toBe('view');
    });

    it('Trưởng phòng kiêm gia sư lớp → manage (hợp quyền)', async () => {
      await expect(
        levelOf({
          roles: [StaffRole.sale_customer_care_head, StaffRole.teacher],
          teaches: true,
        }),
      ).resolves.toBe('manage');
    });

    it('Trưởng phòng kiêm Quản lý lớp → manage (hợp quyền)', async () => {
      await expect(
        levelOf({
          roles: [StaffRole.sale_customer_care_head, StaffRole.training],
          manages: true,
        }),
      ).resolves.toBe('manage');
    });

    it('Trưởng phòng kiêm gia sư lớp khác → view (cấp cao nhất là xem)', async () => {
      await expect(
        levelOf({
          roles: [StaffRole.sale_customer_care_head, StaffRole.teacher],
        }),
      ).resolves.toBe('view');
    });

    it('Trưởng phòng, lớp không tồn tại → none', async () => {
      await expect(
        levelOf({
          roles: [StaffRole.sale_customer_care_head],
          classExists: false,
        }),
      ).resolves.toBe('none');
    });

    it.each([
      ['Kế toán thu', [StaffRole.accountant_income]],
      ['Kế toán chi', [StaffRole.accountant_expense]],
      ['CSKH', [StaffRole.customer_care]],
      ['Giáo án', [StaffRole.lesson_plan]],
    ])('%s → none', async (_label, roles) => {
      await expect(levelOf({ roles })).resolves.toBe('none');
    });

    it('kế toán kiêm gia sư lớp → manage', async () => {
      await expect(
        levelOf({
          roles: [StaffRole.accountant_income, StaffRole.teacher],
          teaches: true,
        }),
      ).resolves.toBe('manage');
    });

    it('không có hồ sơ staff → none', async () => {
      await expect(levelOf({ hasStaff: false })).resolves.toBe('none');
    });
  });

  describe('assertClassContentView / assertClassContentManage', () => {
    it('ngoài phạm vi xem → 404 cho cả xem lẫn sửa', async () => {
      const prisma = buildPrisma({ roles: [StaffRole.teacher] });
      await expect(
        assertClassContentView(prisma as never, CLASS_ID, staffActor),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        assertClassContentManage(prisma as never, CLASS_ID, staffActor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('Trưởng phòng: xem được, sửa → 403 kèm lý do', async () => {
      const prisma = buildPrisma({
        roles: [StaffRole.sale_customer_care_head],
      });
      await expect(
        assertClassContentView(prisma as never, CLASS_ID, staffActor),
      ).resolves.toBe('view');
      await expect(
        assertClassContentManage(prisma as never, CLASS_ID, staffActor),
      ).rejects.toThrow(
        new ForbiddenException(CLASS_CONTENT_MANAGE_FORBIDDEN_MESSAGE),
      );
    });

    it('Trưởng phòng chấm bài → 403 với lý do riêng của chấm', async () => {
      const prisma = buildPrisma({
        roles: [StaffRole.sale_customer_care_head],
      });
      await expect(
        assertClassContentManage(
          prisma as never,
          CLASS_ID,
          staffActor,
          CLASS_CONTENT_GRADE_FORBIDDEN_MESSAGE,
        ),
      ).rejects.toThrow(CLASS_CONTENT_GRADE_FORBIDDEN_MESSAGE);
    });

    it('gia sư đã nghỉ dạy lớp → 403 lý do nghỉ dạy cho cả xem lẫn sửa', async () => {
      const prisma = buildPrisma({
        roles: [StaffRole.teacher],
        formerTeacher: true,
      });
      await expect(
        assertClassContentView(prisma as never, CLASS_ID, staffActor),
      ).rejects.toBeInstanceOf(FormerClassTeacherForbiddenException);
      await expect(
        assertClassContentManage(
          prisma as never,
          CLASS_ID,
          staffActor,
          CLASS_CONTENT_GRADE_FORBIDDEN_MESSAGE,
        ),
      ).rejects.toThrow(FORMER_CLASS_TEACHER_READONLY_MESSAGE);
    });

    it('đã nghỉ dạy + Trưởng phòng: xem được, sửa → 403 lý do Trưởng phòng', async () => {
      const prisma = buildPrisma({
        roles: [StaffRole.teacher, StaffRole.sale_customer_care_head],
        formerTeacher: true,
      });
      await expect(
        assertClassContentManage(prisma as never, CLASS_ID, staffActor),
      ).rejects.toThrow(CLASS_CONTENT_MANAGE_FORBIDDEN_MESSAGE);
    });

    it('Trưởng ban Đào tạo sửa được', async () => {
      const prisma = buildPrisma({ roles: [StaffRole.training_head] });
      await expect(
        assertClassContentManage(prisma as never, CLASS_ID, staffActor),
      ).resolves.toBeUndefined();
    });
  });
});
