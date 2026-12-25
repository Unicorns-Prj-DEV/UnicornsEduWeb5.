jest.mock('uuid', () => ({
  v4: jest.fn(() => 'mock-uuid'),
}));

import { ForbiddenException } from '@nestjs/common';
import { StaffRole, UserRole } from '../../generated/enums';
import type { StaffCalendarScope } from '../staff-ops/staff-operations-access.service';
import {
  CalendarController,
  toCalendarScope,
  toCalendarStudentFilterScope,
} from './calendar.controller';

const ADMIN_SCOPE: StaffCalendarScope = {
  isAdmin: true,
  seesAllClasses: true,
  teacherStaffId: null,
  trainingManagerStaffId: null,
};

function staffScope(
  overrides: Partial<StaffCalendarScope>,
): StaffCalendarScope {
  return {
    isAdmin: false,
    seesAllClasses: false,
    teacherStaffId: null,
    trainingManagerStaffId: null,
    ...overrides,
  };
}

describe('CalendarController', () => {
  const calendarService = {
    getClasses: jest.fn(),
    getTeachers: jest.fn(),
    getStudentsForCalendar: jest.fn(),
    getStaffScheduleEvents: jest.fn(),
  };
  const staffOperationsAccess = {
    resolveCalendarActor: jest.fn(),
  };
  const staffUser = { id: 'user-1', roleType: UserRole.staff } as never;
  const week = { startDate: '2026-05-29', endDate: '2026-05-29' };
  const emptyPage = { data: [], total: 0, page: 1, limit: 20 };
  const emptyEvents = { success: true, data: [], total: 0 };

  let controller: CalendarController;

  function mockActor(calendarScope: StaffCalendarScope, roles: StaffRole[]) {
    staffOperationsAccess.resolveCalendarActor.mockResolvedValue({
      id: 'staff-1',
      roles,
      calendarScope,
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    calendarService.getClasses.mockResolvedValue(emptyPage);
    calendarService.getTeachers.mockResolvedValue(emptyPage);
    calendarService.getStudentsForCalendar.mockResolvedValue(emptyPage);
    calendarService.getStaffScheduleEvents.mockResolvedValue(emptyEvents);
    controller = new CalendarController(
      calendarService as never,
      staffOperationsAccess as never,
    );
  });

  describe('toCalendarScope (hợp quyền 24/12/2026)', () => {
    it('Admin → scope rỗng (mọi lớp, thấy học sinh)', () => {
      expect(toCalendarScope(ADMIN_SCOPE)).toEqual({});
    });

    it('gia sư → lớp mình dạy, chỉ thấy học sinh lớp mình dạy', () => {
      expect(
        toCalendarScope(staffScope({ teacherStaffId: 'staff-1' })),
      ).toEqual({ teacherId: 'staff-1', redactStudentFields: true });
    });

    it('Quản lý lớp → lớp mình quản lý, ẩn học sinh', () => {
      expect(
        toCalendarScope(staffScope({ trainingManagerStaffId: 'staff-1' })),
      ).toEqual({
        trainingManagerStaffId: 'staff-1',
        redactStudentFields: true,
      });
    });

    it('gia sư kiêm Quản lý lớp → hợp hai nhóm lớp', () => {
      expect(
        toCalendarScope(
          staffScope({
            teacherStaffId: 'staff-1',
            trainingManagerStaffId: 'staff-1',
          }),
        ),
      ).toEqual({
        teacherId: 'staff-1',
        trainingManagerStaffId: 'staff-1',
        redactStudentFields: true,
      });
    });

    it('Trưởng ban Đào tạo → mọi lớp, ẩn học sinh; kiêm gia sư giữ học sinh lớp mình dạy', () => {
      expect(
        toCalendarScope(
          staffScope({
            seesAllClasses: true,
            trainingManagerStaffId: 'staff-1',
          }),
        ),
      ).toEqual({ allClasses: true, redactStudentFields: true });
      expect(
        toCalendarScope(
          staffScope({
            seesAllClasses: true,
            teacherStaffId: 'staff-1',
            trainingManagerStaffId: 'staff-1',
          }),
        ),
      ).toEqual({
        allClasses: true,
        teacherId: 'staff-1',
        redactStudentFields: true,
      });
    });
  });

  describe('toCalendarStudentFilterScope', () => {
    it('Admin lọc học sinh không giới hạn', () => {
      expect(toCalendarStudentFilterScope(ADMIN_SCOPE)).toEqual({});
    });

    it('gia sư (kể cả kiêm Ban Đào tạo) chỉ lọc trong lớp mình dạy', () => {
      expect(
        toCalendarStudentFilterScope(
          staffScope({
            seesAllClasses: true,
            teacherStaffId: 'staff-1',
            trainingManagerStaffId: 'staff-1',
          }),
        ),
      ).toEqual({ teacherId: 'staff-1', redactStudentFields: true });
    });

    it('Ban Đào tạo không kiêm gia sư → 403', () => {
      expect(() =>
        toCalendarStudentFilterScope(
          staffScope({
            seesAllClasses: true,
            trainingManagerStaffId: 'staff-1',
          }),
        ),
      ).toThrow(ForbiddenException);
    });
  });

  it('gia sư: filter lớp theo lớp mình dạy', async () => {
    mockActor(staffScope({ teacherStaffId: 'staff-1' }), [StaffRole.teacher]);

    await controller.getClasses(
      staffUser,
      { page: 1, limit: 20 } as never,
      'math',
    );

    expect(staffOperationsAccess.resolveCalendarActor).toHaveBeenCalledWith(
      'user-1',
      UserRole.staff,
    );
    expect(calendarService.getClasses).toHaveBeenCalledWith(1, 20, 'math', {
      teacherId: 'staff-1',
      redactStudentFields: true,
    });
  });

  it('role không có trang Lịch (Trưởng phòng, kế toán) → 403 ở mọi endpoint', async () => {
    staffOperationsAccess.resolveCalendarActor.mockRejectedValue(
      new ForbiddenException(
        'Trang Lịch chỉ mở cho gia sư, Ban Đào tạo hoặc Admin.',
      ),
    );
    const pagination = { page: 1, limit: 20 } as never;

    await expect(
      controller.getClasses(staffUser, pagination),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.getTeachers(staffUser, pagination),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.getStudentsForFilter(staffUser, pagination),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.getStaffEvents(staffUser, week as never),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(calendarService.getClasses).not.toHaveBeenCalled();
    expect(calendarService.getTeachers).not.toHaveBeenCalled();
    expect(calendarService.getStudentsForCalendar).not.toHaveBeenCalled();
    expect(calendarService.getStaffScheduleEvents).not.toHaveBeenCalled();
  });

  it('user admin: filter lớp không giới hạn', async () => {
    mockActor(ADMIN_SCOPE, []);

    await controller.getClasses(
      { id: 'admin-1', roleType: UserRole.admin } as never,
      { page: 1, limit: 20 } as never,
      'physics',
    );

    expect(calendarService.getClasses).toHaveBeenCalledWith(
      1,
      20,
      'physics',
      {},
    );
  });

  it('Quản lý lớp: filter lớp theo lớp mình quản lý', async () => {
    mockActor(staffScope({ trainingManagerStaffId: 'staff-1' }), [
      StaffRole.training,
    ]);

    await controller.getClasses(
      staffUser,
      { page: 1, limit: 20 } as never,
      'math',
    );

    expect(calendarService.getClasses).toHaveBeenCalledWith(1, 20, 'math', {
      trainingManagerStaffId: 'staff-1',
      redactStudentFields: true,
    });
  });

  it('Quản lý lớp: lịch ẩn học sinh, chỉ lớp mình quản lý', async () => {
    mockActor(staffScope({ trainingManagerStaffId: 'staff-1' }), [
      StaffRole.training,
    ]);

    await controller.getStaffEvents(staffUser, week as never);

    expect(calendarService.getStaffScheduleEvents).toHaveBeenCalledWith(week, {
      redactStudentFields: true,
      trainingManagerStaffId: 'staff-1',
    });
  });

  it('gia sư kiêm Quản lý lớp: lịch = lớp dạy ∪ lớp quản lý', async () => {
    mockActor(
      staffScope({
        teacherStaffId: 'staff-1',
        trainingManagerStaffId: 'staff-1',
      }),
      [StaffRole.teacher, StaffRole.training],
    );

    await controller.getStaffEvents(staffUser, week as never);

    expect(calendarService.getStaffScheduleEvents).toHaveBeenCalledWith(week, {
      teacherId: 'staff-1',
      trainingManagerStaffId: 'staff-1',
      redactStudentFields: true,
    });
  });

  it('Trưởng ban Đào tạo: lịch mọi lớp, ẩn học sinh, không lọc được theo học sinh', async () => {
    mockActor(
      staffScope({ seesAllClasses: true, trainingManagerStaffId: 'staff-1' }),
      [StaffRole.training_head],
    );

    await controller.getStaffEvents(staffUser, week as never);
    expect(calendarService.getStaffScheduleEvents).toHaveBeenCalledWith(week, {
      allClasses: true,
      redactStudentFields: true,
    });

    await expect(
      controller.getStaffEvents(staffUser, {
        ...week,
        studentId: 'student-1',
      } as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.getStudentsForFilter(staffUser, {
        page: 1,
        limit: 20,
      } as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(calendarService.getStudentsForCalendar).not.toHaveBeenCalled();
  });

  it('gia sư kiêm Quản lý lớp lọc học sinh → thu về lớp mình dạy', async () => {
    mockActor(
      staffScope({
        teacherStaffId: 'staff-1',
        trainingManagerStaffId: 'staff-1',
      }),
      [StaffRole.teacher, StaffRole.training],
    );
    const filters = { ...week, studentId: 'student-1' };

    await controller.getStaffEvents(staffUser, filters as never);
    await controller.getStudentsForFilter(
      staffUser,
      { page: 1, limit: 20 } as never,
      'An',
    );

    expect(calendarService.getStaffScheduleEvents).toHaveBeenCalledWith(
      filters,
      { teacherId: 'staff-1', redactStudentFields: true },
    );
    expect(calendarService.getStudentsForCalendar).toHaveBeenCalledWith(
      1,
      20,
      'An',
      'staff-1',
    );
  });

  it('staff role admin xem mọi lớp/lịch, không redact (24/12/2026)', async () => {
    mockActor(ADMIN_SCOPE, [StaffRole.admin]);

    await controller.getClasses(
      staffUser,
      { page: 1, limit: 20 } as never,
      'math',
    );
    await controller.getStaffEvents(staffUser, week as never);

    expect(calendarService.getClasses).toHaveBeenCalledWith(1, 20, 'math', {});
    expect(calendarService.getStaffScheduleEvents).toHaveBeenCalledWith(
      week,
      {},
    );
  });

  it('gia sư: lịch theo lớp mình dạy', async () => {
    mockActor(staffScope({ teacherStaffId: 'staff-1' }), [StaffRole.teacher]);

    await controller.getStaffEvents(staffUser, week as never);

    expect(calendarService.getStaffScheduleEvents).toHaveBeenCalledWith(week, {
      teacherId: 'staff-1',
      redactStudentFields: true,
    });
  });

  it('filter gia sư: truyền từ khoá + phạm vi Lịch', async () => {
    mockActor(staffScope({ trainingManagerStaffId: 'staff-1' }), [
      StaffRole.training,
    ]);

    await controller.getTeachers(
      staffUser,
      { page: 1, limit: 12 } as never,
      'an',
    );

    expect(calendarService.getTeachers).toHaveBeenCalledWith(1, 12, 'an', {
      trainingManagerStaffId: 'staff-1',
      redactStudentFields: true,
    });
  });
});
