import { StaffRole } from 'generated/enums';
import { diffManagedRoles } from './managed-role-change';

describe('diffManagedRoles', () => {
  const manageableRoles = [StaffRole.teacher, StaffRole.lesson_plan];

  it('giữ role ngoài phạm vi, bật/tắt role trong phạm vi theo trạng thái đích', () => {
    expect(
      diffManagedRoles({
        targetRoles: [StaffRole.accountant_expense, StaffRole.teacher],
        requestedRoles: [StaffRole.lesson_plan],
        manageableRoles,
      }),
    ).toEqual({
      nextRoles: [StaffRole.accountant_expense, StaffRole.lesson_plan],
      added: [StaffRole.lesson_plan],
      removed: [StaffRole.teacher],
    });
  });

  it('không đổi → added/removed rỗng, thứ tự role giữ nguyên', () => {
    expect(
      diffManagedRoles({
        targetRoles: [StaffRole.lesson_plan, StaffRole.accountant_expense],
        requestedRoles: [StaffRole.lesson_plan],
        manageableRoles,
      }),
    ).toEqual({
      nextRoles: [StaffRole.lesson_plan, StaffRole.accountant_expense],
      added: [],
      removed: [],
    });
  });

  it('bỏ qua role ngoài phạm vi trong requestedRoles (policy tự chặn trước)', () => {
    expect(
      diffManagedRoles({
        targetRoles: [StaffRole.teacher],
        requestedRoles: [StaffRole.teacher, StaffRole.training],
        manageableRoles,
      }).nextRoles,
    ).toEqual([StaffRole.teacher]);
  });
});
