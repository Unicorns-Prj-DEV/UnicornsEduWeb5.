jest.mock('./exam-pdf-renderer.service', () => ({
  ExamPdfRendererService: class ExamPdfRendererServiceMock {},
}));
jest.mock('src/course-content/course-content.service', () => ({
  CourseContentService: class CourseContentServiceMock {},
}));
jest.mock('src/course-content/practice-question-link.service', () => ({
  PracticeQuestionLinkService: class PracticeQuestionLinkServiceMock {},
}));
jest.mock('src/lms-profile/lms-profile.service', () => ({
  LmsProfileService: class LmsProfileServiceMock {},
}));

import { NotFoundException } from '@nestjs/common';
import { StaffRole, UserRole } from 'generated/enums';
import { CLASS_CONTENT_NOT_FOUND_MESSAGE } from 'src/common/class-content-access';
import { StaffOperationsAccessService } from 'src/staff-ops/staff-operations-access.service';
import { ExamPrintService } from './exam-print.service';

/**
 * 24/12/2026 (CONTEXT «Đề in»): in Đề in lần giao phía dạy = phạm vi xem nội
 * dung lớp — Admin, gia sư active, Quản lý lớp, Trưởng ban Đào tạo, Trưởng
 * phòng Sale & CSKH (cả bản có đáp án). Ngoài phạm vi → 404 «Class not found».
 * Qua được kiểm quyền thì lần giao không tồn tại → 404 «Assignment not found»
 * (dùng để phân biệt hai nhánh mà không phải dựng PDF).
 */
describe('ExamPrintService.printClassAssignment — quyền theo lớp', () => {
  const prisma = {
    staffInfo: { findFirst: jest.fn() },
    classTeacher: { findFirst: jest.fn() },
    class: { findUnique: jest.fn() },
    classContentItem: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const access = new StaffOperationsAccessService(prisma as never);
  const service = new ExamPrintService(
    prisma as never,
    { config: { examPrint: true } } as never,
    {} as never,
    {} as never,
    access,
    {} as never,
  );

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

  const print = (withAnswers: boolean, roleType: UserRole = UserRole.staff) =>
    service.printClassAssignment(
      { id: 'user-1', roleType },
      'class-1',
      'assignment-1',
      withAnswers,
    );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.classContentItem.findFirst.mockResolvedValue(null);
  });

  it('user Admin qua kiểm quyền', async () => {
    await expect(print(true, UserRole.admin)).rejects.toThrow(
      'Assignment not found',
    );
  });

  it.each<[string, StaffRole[], { teaches?: boolean; manages?: boolean }]>([
    ['gia sư của lớp', [StaffRole.teacher], { teaches: true }],
    ['Quản lý lớp', [StaffRole.training], { manages: true }],
    ['Trưởng ban Đào tạo', [StaffRole.training_head], {}],
    ['Trưởng phòng Sale & CSKH', [StaffRole.sale_customer_care_head], {}],
  ])('%s in được cả bản Đề và bản có đáp án', async (_label, roles, opts) => {
    asStaff(roles, opts);
    await expect(print(false)).rejects.toThrow('Assignment not found');
    await expect(print(true)).rejects.toThrow('Assignment not found');
    expect(prisma.classContentItem.findFirst).toHaveBeenCalledTimes(2);
  });

  it.each<[string, StaffRole[]]>([
    ['Kế toán thu', [StaffRole.accountant_income]],
    ['Kế toán chi', [StaffRole.accountant_expense]],
    ['CSKH', [StaffRole.customer_care]],
    ['gia sư lớp khác', [StaffRole.teacher]],
  ])('%s → 404 ngoài phạm vi, không đọc lần giao', async (_label, roles) => {
    asStaff(roles);
    await expect(print(true)).rejects.toThrow(
      new NotFoundException(CLASS_CONTENT_NOT_FOUND_MESSAGE),
    );
    expect(prisma.classContentItem.findFirst).not.toHaveBeenCalled();
  });
});
