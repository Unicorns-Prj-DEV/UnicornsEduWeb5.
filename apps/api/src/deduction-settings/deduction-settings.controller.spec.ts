import 'reflect-metadata';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { StaffRole, UserRole } from 'generated/enums';
import { RolesGuard } from '../auth/guards/roles.guard';
import { DeductionSettingsController } from './deduction-settings.controller';

/**
 * 24/12/2026: Kế toán chi xem (chỉ đọc) cấu hình khấu trừ thuế; chỉ Admin sửa.
 * Chạy RolesGuard thật trên metadata thật của controller.
 */
const guard = new RolesGuard(
  new Reflector(),
  { getStaffRoles: jest.fn() } as never,
  { resolveForUserId: jest.fn() } as never,
);

function contextFor(
  methodName: keyof DeductionSettingsController,
  roleType: UserRole,
  staffRoles: StaffRole[],
): ExecutionContext {
  const handler = DeductionSettingsController.prototype[methodName];
  const isAdmin = roleType === UserRole.admin;
  const request = {
    user: {
      id: 'user-1',
      email: 'user-1@example.com',
      accountHandle: 'user-1',
      roleType,
    },
    resolvedAuthAccess: {
      effectiveRoleTypes: [roleType],
      staffRoles,
      access: {
        admin: { canAccess: isAdmin, tier: isAdmin ? 'full' : null },
      },
    },
  };
  return {
    getHandler: () => handler,
    getClass: () => DeductionSettingsController,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const WRITE_ROUTES: (keyof DeductionSettingsController)[] = [
  'appendRoleTaxDeductionRate',
  'updateRoleTaxDeductionRate',
  'appendStaffTaxDeductionOverride',
  'updateStaffTaxDeductionOverride',
  'bulkUpsertStaffTaxDeductionOverrides',
];

describe('DeductionSettingsController quyền (24/12/2026)', () => {
  it('Admin xem và sửa được', async () => {
    for (const methodName of ['getTaxDeductionSettings', ...WRITE_ROUTES]) {
      await expect(
        guard.canActivate(
          contextFor(
            methodName as keyof DeductionSettingsController,
            UserRole.admin,
            [],
          ),
        ),
      ).resolves.toBe(true);
    }
  });

  it.each([
    ['Kế toán chi', [StaffRole.accountant_expense]],
    [
      'Kế toán chi kiêm Kế toán thu',
      [StaffRole.accountant_expense, StaffRole.accountant_income],
    ],
  ])('%s xem được cấu hình thuế', async (_label, roles) => {
    await expect(
      guard.canActivate(
        contextFor('getTaxDeductionSettings', UserRole.staff, roles),
      ),
    ).resolves.toBe(true);
  });

  it.each(WRITE_ROUTES)('Kế toán chi bị 403 ở %s', async (methodName) => {
    await expect(
      guard.canActivate(
        contextFor(methodName, UserRole.staff, [StaffRole.accountant_expense]),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each([
    ['Kế toán thu', [StaffRole.accountant_income]],
    ['Trưởng phòng Sale & CSKH', [StaffRole.sale_customer_care_head]],
    ['Trưởng ban Đào tạo', [StaffRole.training_head]],
    ['Gia sư', [StaffRole.teacher]],
  ])('%s không xem được cấu hình thuế', async (_label, roles) => {
    await expect(
      guard.canActivate(
        contextFor('getTaxDeductionSettings', UserRole.staff, roles),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
