import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { StaffRole, UserRole } from '../../generated/enums';
import {
  assertCanManageStudentAccount,
  assertCanMutateStudentProfileScope,
  assertCanViewStudentDetail,
  assertCanViewStudentGradebook,
  STUDENT_EDIT_NOT_CARED_MESSAGE,
  STUDENT_EDIT_VIEW_ONLY_MESSAGE,
  STUDENT_GRADEBOOK_VIEW_ONLY_MESSAGE,
  type StudentAccountScopeActor,
} from './student-account-scope';

describe('assertCanManageStudentAccount', () => {
  const db = {
    staffInfo: { findUnique: jest.fn() },
    customerCareService: { findUnique: jest.fn() },
    studentInfo: { findUnique: jest.fn() },
  };
  const staffActor: StudentAccountScopeActor = {
    userId: 'staff-user',
    roleType: UserRole.staff,
  };
  const check = (actor: StudentAccountScopeActor = staffActor) =>
    assertCanManageStudentAccount(db as never, actor, 'UNIST-1');

  beforeEach(() => jest.clearAllMocks());

  it('allows admin users without touching staff data', async () => {
    await expect(
      check({ userId: 'admin', roleType: UserRole.admin }),
    ).resolves.toBeUndefined();
    expect(db.staffInfo.findUnique).not.toHaveBeenCalled();
  });

  it('rejects students', async () => {
    await expect(
      check({ userId: 'student', roleType: UserRole.student }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each([StaffRole.admin, StaffRole.sale_customer_care_head])(
    'allows staff %s on any student',
    async (role) => {
      db.staffInfo.findUnique.mockResolvedValueOnce({ id: 's', roles: [role] });
      await expect(check()).resolves.toBeUndefined();
      expect(db.customerCareService.findUnique).not.toHaveBeenCalled();
    },
  );

  it('allows customer care on a student assigned to them', async () => {
    db.staffInfo.findUnique.mockResolvedValueOnce({
      id: 'cskh-1',
      roles: [StaffRole.customer_care],
    });
    db.customerCareService.findUnique.mockResolvedValueOnce({
      staffId: 'cskh-1',
    });
    await expect(check()).resolves.toBeUndefined();
  });

  it('hides unassigned or foreign students from customer care (404)', async () => {
    db.staffInfo.findUnique.mockResolvedValue({
      id: 'cskh-1',
      roles: [StaffRole.customer_care],
    });
    db.customerCareService.findUnique.mockResolvedValueOnce({
      staffId: 'cskh-2',
    });
    await expect(check()).rejects.toBeInstanceOf(NotFoundException);
    db.customerCareService.findUnique.mockResolvedValueOnce(null);
    await expect(check()).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([StaffRole.teacher, StaffRole.sale])(
    'rejects staff role %s (403)',
    async (role) => {
      db.staffInfo.findUnique.mockResolvedValueOnce({ id: 's', roles: [role] });
      await expect(check()).rejects.toBeInstanceOf(ForbiddenException);
    },
  );

  it('Kế toán thu: học sinh có thật → 403 có lý do; id không tồn tại → 404', async () => {
    db.staffInfo.findUnique.mockResolvedValue({
      id: 's',
      roles: [StaffRole.accountant_income],
    });
    db.studentInfo.findUnique.mockResolvedValueOnce({ id: 'UNIST-1' });
    await expect(check()).rejects.toThrow(
      new ForbiddenException(STUDENT_EDIT_VIEW_ONLY_MESSAGE),
    );
    db.studentInfo.findUnique.mockResolvedValueOnce(null);
    await expect(check()).rejects.toBeInstanceOf(NotFoundException);
  });

  it('nhân sự ngừng hoạt động mất quyền theo role (403)', async () => {
    db.staffInfo.findUnique.mockResolvedValueOnce({
      id: 's',
      roles: [StaffRole.sale_customer_care_head],
      status: 'inactive',
    });
    await expect(check()).rejects.toThrow(
      'Nhân sự đang ở trạng thái ngừng hoạt động.',
    );
  });
});

describe('assertCanViewStudentDetail / assertCanMutateStudentProfileScope', () => {
  const db = {
    staffInfo: { findUnique: jest.fn() },
    customerCareService: { findUnique: jest.fn() },
    studentInfo: { findUnique: jest.fn() },
  };
  const staffActor: StudentAccountScopeActor = {
    userId: 'staff-user',
    roleType: UserRole.staff,
  };
  const view = () =>
    assertCanViewStudentDetail(db as never, staffActor, 'UNIST-1');
  const mutate = () =>
    assertCanMutateStudentProfileScope(db as never, staffActor, 'UNIST-1');
  const withRoles = (roles: StaffRole[]) =>
    db.staffInfo.findUnique.mockResolvedValue({ id: 'cskh-1', roles });

  beforeEach(() => jest.clearAllMocks());

  it.each([StaffRole.admin, StaffRole.sale_customer_care_head])(
    'staff %s xem và sửa mọi học sinh',
    async (role) => {
      withRoles([role]);
      await expect(view()).resolves.toBeUndefined();
      await expect(mutate()).resolves.toBeUndefined();
      expect(db.customerCareService.findUnique).not.toHaveBeenCalled();
    },
  );

  it('Kế toán thu xem mọi học sinh nhưng không sửa (403 có lý do)', async () => {
    withRoles([StaffRole.accountant_income]);
    db.studentInfo.findUnique.mockResolvedValue({ id: 'UNIST-1' });
    await expect(view()).resolves.toBeUndefined();
    await expect(mutate()).rejects.toThrow(
      new ForbiddenException(STUDENT_EDIT_VIEW_ONLY_MESSAGE),
    );
  });

  it('kiêm CSKH + Kế toán thu: xem mọi học sinh, sửa học sinh không chăm sóc → 403 có lý do (không phải 404)', async () => {
    withRoles([StaffRole.customer_care, StaffRole.accountant_income]);
    db.customerCareService.findUnique.mockResolvedValue({ staffId: 'cskh-2' });
    db.studentInfo.findUnique.mockResolvedValue({ id: 'UNIST-1' });
    await expect(view()).resolves.toBeUndefined();
    await expect(mutate()).rejects.toThrow(
      new ForbiddenException(STUDENT_EDIT_NOT_CARED_MESSAGE),
    );

    // Học sinh chưa có CSKH cũng vẫn trong phạm vi xem (Kế toán thu) → 403.
    db.customerCareService.findUnique.mockResolvedValue(null);
    await expect(mutate()).rejects.toBeInstanceOf(ForbiddenException);

    db.customerCareService.findUnique.mockResolvedValue({ staffId: 'cskh-1' });
    await expect(mutate()).resolves.toBeUndefined();
  });

  it('kiêm CSKH + Kế toán thu: id học sinh không tồn tại → 404', async () => {
    withRoles([StaffRole.customer_care, StaffRole.accountant_income]);
    db.customerCareService.findUnique.mockResolvedValue(null);
    db.studentInfo.findUnique.mockResolvedValue(null);
    await expect(mutate()).rejects.toBeInstanceOf(NotFoundException);
  });

  it('CSKH thuần sửa học sinh không chăm sóc → 404 (ngoài phạm vi xem)', async () => {
    withRoles([StaffRole.customer_care]);
    db.customerCareService.findUnique.mockResolvedValue({ staffId: 'cskh-2' });
    await expect(mutate()).rejects.toBeInstanceOf(NotFoundException);
    expect(db.studentInfo.findUnique).not.toHaveBeenCalled();
  });

  it('CSKH chỉ xem học sinh mình chăm sóc', async () => {
    withRoles([StaffRole.customer_care]);
    db.customerCareService.findUnique.mockResolvedValueOnce({
      staffId: 'cskh-2',
    });
    await expect(view()).rejects.toBeInstanceOf(NotFoundException);
    db.customerCareService.findUnique.mockResolvedValueOnce({
      staffId: 'cskh-1',
    });
    await expect(view()).resolves.toBeUndefined();
  });

  it.each([StaffRole.teacher, StaffRole.accountant_expense, StaffRole.sale])(
    'staff %s không xem hồ sơ học sinh (403)',
    async (role) => {
      withRoles([role]);
      await expect(view()).rejects.toBeInstanceOf(ForbiddenException);
    },
  );

  it('roleType lạ / student → 403', async () => {
    await expect(
      assertCanViewStudentDetail(
        db as never,
        { userId: 'u', roleType: 'guest' },
        'UNIST-1',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      assertCanMutateStudentProfileScope(
        db as never,
        { userId: 'u', roleType: UserRole.student },
        'UNIST-1',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('assertCanViewStudentGradebook (Bảng điểm học sinh)', () => {
  const db = {
    staffInfo: { findUnique: jest.fn() },
    customerCareService: { findUnique: jest.fn() },
    studentInfo: { findUnique: jest.fn() },
  };
  const staffActor: StudentAccountScopeActor = {
    userId: 'staff-user',
    roleType: UserRole.staff,
  };
  const view = (actor: StudentAccountScopeActor = staffActor) =>
    assertCanViewStudentGradebook(db as never, actor, 'UNIST-1');
  const withRoles = (roles: StaffRole[]) =>
    db.staffInfo.findUnique.mockResolvedValue({ id: 'cskh-1', roles });

  beforeEach(() => jest.clearAllMocks());

  it('Admin (role_type) xem mọi học sinh', async () => {
    await expect(
      view({ userId: 'a', roleType: UserRole.admin }),
    ).resolves.toBeUndefined();
  });

  it.each([StaffRole.admin, StaffRole.sale_customer_care_head])(
    'staff %s xem bảng điểm mọi học sinh',
    async (role) => {
      withRoles([role]);
      await expect(view()).resolves.toBeUndefined();
      expect(db.customerCareService.findUnique).not.toHaveBeenCalled();
    },
  );

  it('CSKH đang chăm sóc xem được; CSKH cũ / khác → 404', async () => {
    withRoles([StaffRole.customer_care]);
    db.customerCareService.findUnique.mockResolvedValueOnce({
      staffId: 'cskh-1',
    });
    await expect(view()).resolves.toBeUndefined();
    db.customerCareService.findUnique.mockResolvedValueOnce({
      staffId: 'cskh-2',
    });
    await expect(view()).rejects.toBeInstanceOf(NotFoundException);
  });

  it('Kế toán thu (xem được hồ sơ) → 403 có lý do', async () => {
    withRoles([StaffRole.accountant_income]);
    db.studentInfo.findUnique.mockResolvedValue({ id: 'UNIST-1' });
    await expect(view()).rejects.toThrow(
      new ForbiddenException(STUDENT_GRADEBOOK_VIEW_ONLY_MESSAGE),
    );
  });

  it('CSKH kiêm Kế toán thu: học sinh mình chăm sóc → được; học sinh khác → 403', async () => {
    withRoles([StaffRole.customer_care, StaffRole.accountant_income]);
    db.studentInfo.findUnique.mockResolvedValue({ id: 'UNIST-1' });
    db.customerCareService.findUnique.mockResolvedValueOnce({
      staffId: 'cskh-1',
    });
    await expect(view()).resolves.toBeUndefined();
    db.customerCareService.findUnique.mockResolvedValueOnce({
      staffId: 'cskh-2',
    });
    await expect(view()).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each([StaffRole.teacher, StaffRole.accountant_expense, StaffRole.sale])(
    'staff %s → 403',
    async (role) => {
      withRoles([role]);
      await expect(view()).rejects.toBeInstanceOf(ForbiddenException);
    },
  );

  it('học sinh → 403', async () => {
    await expect(
      view({ userId: 'u', roleType: UserRole.student }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
