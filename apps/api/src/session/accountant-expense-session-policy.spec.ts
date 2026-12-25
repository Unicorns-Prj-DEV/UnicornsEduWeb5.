import { ForbiddenException } from '@nestjs/common';
import {
  assertAdminRouteSessionChangesAllowed,
  findForbiddenAdminRouteSessionChanges,
  resolveAdminRouteSessionChanges,
  type AdminRouteStoredSession,
} from './accountant-expense-session-policy';

const stored = (
  overrides: Partial<AdminRouteStoredSession> = {},
): AdminRouteStoredSession => ({
  classId: 'class-1',
  teacherId: 'teacher-1',
  allowanceAmount: null,
  teacherOperatingDeductionRatePercent: '5.00',
  teacherPaymentStatus: 'deposite',
  coefficient: '1.0',
  date: new Date('2026-12-20T00:00:00.000Z'),
  startTime: null,
  endTime: null,
  notes: null,
  lessonContent: null,
  homework: null,
  tutorial: null,
  recordingUrl: null,
  progressStatus: 'on_track',
  progressDone: 'Xong bài 1',
  progressRemaining: null,
  hasInClassTest: false,
  inClassTestContent: null,
  inClassTestTotal: null,
  homeworkDueAt: new Date('2026-12-21T13:00:00.000Z'),
  nextSessionPlan: null,
  hasRetest: false,
  retestContent: null,
  attendance: [
    {
      studentId: 'student-1',
      status: 'present',
      notes: null,
      tuitionFee: 200_000,
      testCorrectCount: null,
      testComment: null,
      strengths: null,
      improvements: null,
      homeworkQuality: null,
      homeworkComment: null,
    },
  ],
  ...overrides,
});

describe('resolveAdminRouteSessionChanges', () => {
  it('coi giá trị gửi lại tương đương là không đổi (null/"", giờ HH:mm, offset ISO, biến thể cọc)', () => {
    const changes = resolveAdminRouteSessionChanges(
      {
        allowanceAmount: null,
        includeTeacherOperatingDeduction: true,
        teacherPaymentStatus: 'deposit',
        coefficient: 1,
        date: '2026-12-20',
        startTime: '',
        notes: '',
        progressStatus: 'on_track',
        progressDone: ' Xong bài 1 ',
        homeworkDueAt: '2026-12-21T20:00:00+07:00',
        attendance: [{ studentId: 'student-1', status: 'present' }],
      },
      stored(),
    );
    expect([...changes]).toEqual([]);
  });

  it('nhận ra đổi nhận xét, giờ, thêm / bớt học sinh điểm danh', () => {
    const changes = resolveAdminRouteSessionChanges(
      {
        startTime: '19:00',
        hasInClassTest: true,
        attendance: [],
      },
      stored(),
    );
    expect([...changes].sort()).toEqual(['attendance', 'review', 'startTime']);
  });

  it('tắt khấu trừ vận hành đang có → đổi', () => {
    expect([
      ...resolveAdminRouteSessionChanges(
        { includeTeacherOperatingDeduction: false },
        stored(),
      ),
    ]).toEqual(['includeTeacherOperatingDeduction']);
  });
});

describe('findForbiddenAdminRouteSessionChanges', () => {
  const pureAccountant = {
    canEditPaymentStatus: true,
    canToggleTrialTeaching: true,
    canEditSessionDetails: false,
  };

  it('Kế toán chi thuần: chỉ thanh toán + Dạy thử', () => {
    expect(
      findForbiddenAdminRouteSessionChanges(
        ['teacherPaymentStatus', 'coefficient', 'notes', 'allowanceAmount'],
        pureAccountant,
      ),
    ).toEqual(['notes', 'allowanceAmount']);
  });

  it('hợp quyền gia sư / Quản lý lớp mở phần việc gia sư, không mở phần chỉ Admin', () => {
    expect(
      findForbiddenAdminRouteSessionChanges(
        ['date', 'review', 'attendance', 'attendanceTuitionFee', 'teacherId'],
        { ...pureAccountant, canEditSessionDetails: true },
      ),
    ).toEqual(['attendanceTuitionFee', 'teacherId']);
  });

  it('403 nêu tên field bị chặn', () => {
    expect(() =>
      assertAdminRouteSessionChangesAllowed(
        ['allowanceAmount', 'date'],
        pureAccountant,
        { isOwnSession: false },
      ),
    ).toThrow(
      new ForbiddenException(
        'Kế toán chi chỉ đổi được trạng thái thanh toán gia sư và Dạy thử của buổi học; không đổi được: trợ cấp buổi, ngày học.',
      ),
    );
  });
});
