jest.mock('./attempt.service', () => ({
  AttemptService: class AttemptServiceMock {},
}));

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { StaffRole, UserRole } from 'generated/enums';
import { CLASS_CONTENT_GRADE_FORBIDDEN_MESSAGE } from 'src/common/class-content-access';
import { StaffOperationsAccessService } from 'src/staff-ops/staff-operations-access.service';
import {
  StaffAttemptGradingController,
  StaffAttemptStatsController,
} from './staff-attempt.controller';

/**
 * 24/12/2026 (`src/common/class-content-access.ts`): chấm tự luận = phạm vi
 * quản lý nội dung lớp — Admin, gia sư active của lớp, Quản lý lớp, Trưởng ban
 * Đào tạo (mọi lớp). Kết quả / Bài làm = phạm vi xem = quản lý + Trưởng phòng
 * Sale & CSKH (chế độ Xem, `canGrade` / `gradable` false). Ngoài phạm vi xem
 * (Kế toán, CSKH, gia sư lớp khác) → 404; Trưởng phòng chấm → 403 kèm lý do.
 * Dùng service thật với Prisma giả để chạm đúng logic hợp quyền.
 */
describe('StaffAttempt controllers — quyền theo lớp', () => {
  const attemptService = {
    gradeEssayAnswer: jest.fn(),
    getPracticeStats: jest.fn(),
    listStudentAttemptsForStaff: jest.fn(),
    getAttemptForStaff: jest.fn(),
  };
  const prisma = {
    staffInfo: { findFirst: jest.fn() },
    classTeacher: { findFirst: jest.fn(), findUnique: jest.fn() },
    class: { findFirst: jest.fn(), findUnique: jest.fn() },
    customerCareService: { findFirst: jest.fn() },
  };
  const access = new StaffOperationsAccessService(prisma as never);
  const grading = new StaffAttemptGradingController(
    attemptService as never,
    access,
  );
  const stats = new StaffAttemptStatsController(
    attemptService as never,
    access,
  );

  const staffUser: {
    id: string;
    email: string;
    accountHandle: string;
    roleType: UserRole;
  } = {
    id: 'user-1',
    email: 'u@example.com',
    accountHandle: 'u',
    roleType: UserRole.staff,
  };
  const adminUser = { ...staffUser, roleType: UserRole.admin };

  function asStaff(
    roles: StaffRole[],
    { teaches = false, manages = false } = {},
  ) {
    prisma.staffInfo.findFirst.mockResolvedValue({ id: 'staff-1', roles });
    prisma.classTeacher.findFirst.mockResolvedValue(
      teaches ? { teacherId: 'staff-1' } : null,
    );
    prisma.class.findUnique.mockResolvedValue({
      id: 'class-1',
      trainingManagerStaffId: manages ? 'staff-1' : 'staff-other',
    });
  }

  const grade = (user = staffUser) =>
    grading.grade(user as never, 'class-1', 'assignment-1', 'answer-1', {
      score: 1,
    } as never);
  const readStats = (user = staffUser) =>
    stats.getStats(user as never, 'class-1', 'assignment-1');
  const readAttempts = (user = staffUser) =>
    stats.listStudentAttempts(
      user as never,
      'class-1',
      'assignment-1',
      'UNIST-1',
    );
  const readAttempt = (user = staffUser) =>
    stats.getAttempt(user as never, 'class-1', 'assignment-1', 'attempt-1');
  const reads = (user = staffUser) => [
    readStats(user),
    readAttempts(user),
    readAttempt(user),
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    attemptService.getPracticeStats.mockResolvedValue({ students: [] });
    attemptService.listStudentAttemptsForStaff.mockResolvedValue({
      attempts: [{ id: 'attempt-1', gradable: true }],
    });
    attemptService.getAttemptForStaff.mockResolvedValue({
      id: 'attempt-1',
      gradable: true,
    });
  });

  it('user admin chấm + xem được, canGrade true', async () => {
    await expect(grade(adminUser)).resolves.toEqual({ ok: true });
    await expect(readStats(adminUser)).resolves.toMatchObject({
      canGrade: true,
    });
    await expect(readAttempts(adminUser)).resolves.toMatchObject({
      canGrade: true,
      attempts: [{ gradable: true }],
    });
    await expect(readAttempt(adminUser)).resolves.toMatchObject({
      gradable: true,
    });
    expect(prisma.staffInfo.findFirst).not.toHaveBeenCalled();
  });

  it.each<[string, StaffRole[], { teaches?: boolean; manages?: boolean }]>([
    ['staff.admin', [StaffRole.admin], {}],
    ['gia sư của lớp', [StaffRole.teacher], { teaches: true }],
    ['Quản lý lớp', [StaffRole.training], { manages: true }],
    [
      'Trưởng ban Đào tạo (không dạy, không quản lý lớp)',
      [StaffRole.training_head],
      {},
    ],
    [
      'Kế toán thu kiêm gia sư lớp',
      [StaffRole.accountant_income, StaffRole.teacher],
      { teaches: true },
    ],
    [
      'Trưởng phòng kiêm gia sư lớp',
      [StaffRole.sale_customer_care_head, StaffRole.teacher],
      { teaches: true },
    ],
  ])('%s chấm + xem được', async (_label, roles, opts) => {
    asStaff(roles, opts);
    await expect(grade()).resolves.toEqual({ ok: true });
    await expect(readStats()).resolves.toMatchObject({ canGrade: true });
    await expect(readAttempts()).resolves.toMatchObject({
      canGrade: true,
      attempts: [{ gradable: true }],
    });
    await expect(readAttempt()).resolves.toMatchObject({ gradable: true });
    expect(attemptService.gradeEssayAnswer).toHaveBeenCalled();
  });

  it('Trưởng phòng Sale & CSKH: xem Kết quả / Bài làm (chế độ Xem), chấm → 403 kèm lý do', async () => {
    asStaff([StaffRole.sale_customer_care_head]);
    await expect(grade()).rejects.toThrow(
      new ForbiddenException(CLASS_CONTENT_GRADE_FORBIDDEN_MESSAGE),
    );
    expect(attemptService.gradeEssayAnswer).not.toHaveBeenCalled();

    await expect(readStats()).resolves.toMatchObject({ canGrade: false });
    await expect(readAttempts()).resolves.toMatchObject({
      canGrade: false,
      attempts: [{ gradable: false }],
    });
    await expect(readAttempt()).resolves.toMatchObject({ gradable: false });
  });

  it.each<[string, StaffRole[]]>([
    ['Kế toán thu', [StaffRole.accountant_income]],
    ['Kế toán chi', [StaffRole.accountant_expense]],
    ['CSKH', [StaffRole.customer_care]],
    ['gia sư lớp khác', [StaffRole.teacher]],
    ['Ban Đào tạo không quản lý lớp', [StaffRole.training]],
  ])('%s → 404 chấm và xem (ngoài phạm vi xem)', async (_label, roles) => {
    asStaff(roles);
    await expect(grade()).rejects.toBeInstanceOf(NotFoundException);
    await Promise.all(
      reads().map((p) => expect(p).rejects.toBeInstanceOf(NotFoundException)),
    );
    expect(attemptService.gradeEssayAnswer).not.toHaveBeenCalled();
    expect(attemptService.getPracticeStats).not.toHaveBeenCalled();
    expect(attemptService.listStudentAttemptsForStaff).not.toHaveBeenCalled();
    expect(attemptService.getAttemptForStaff).not.toHaveBeenCalled();
  });
});
