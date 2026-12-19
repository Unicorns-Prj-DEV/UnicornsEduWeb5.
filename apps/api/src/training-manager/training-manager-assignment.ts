import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from 'generated/client';
import { StaffRole, StaffStatus } from 'generated/enums';
import { SALE_CS_HEAD_ROLE } from 'src/common/sale-cs-head-access';
import { hasTrainingAccess } from 'src/common/training-access';
import type { PrismaService } from 'src/prisma/prisma.service';

/**
 * Kiểm tra nhân sự được giao làm Quản lý lớp (dùng chung cho
 * `PATCH /class/:id/training-manager` và `POST /class` — #274).
 *
 * - Nhân sự phải tồn tại (404) và đang hoạt động, thuộc Ban Đào Tạo, là gia
 *   sư hoặc Trưởng phòng Sale & CSKH (12/2026 — tự gán mình làm QLL) (400).
 * - Người chưa thuộc Ban Đào Tạo được cấp thêm role `training` khi giao để
 *   quyền staff-ops / trợ cấp quản lý chạy — trả về id cần cấp trong
 *   `grantTrainingRoleToStaffId`.
 */
/** Role ngoài Ban Đào Tạo vẫn được làm Quản lý lớp (cấp thêm `training`). */
export const MANAGER_ELIGIBLE_EXTRA_ROLES: readonly StaffRole[] = [
  StaffRole.teacher,
  SALE_CS_HEAD_ROLE,
];

export async function resolveTrainingManagerAssignment(
  db: Prisma.TransactionClient | PrismaService,
  staffId: string,
): Promise<{ grantTrainingRoleToStaffId: string | null }> {
  const manager = await db.staffInfo.findUnique({
    where: { id: staffId },
    select: { id: true, roles: true, status: true },
  });
  if (!manager) {
    throw new NotFoundException('Training manager staff not found');
  }
  const hasTrainingRole = hasTrainingAccess(manager.roles);
  if (
    manager.status !== StaffStatus.active ||
    (!hasTrainingRole &&
      !MANAGER_ELIGIBLE_EXTRA_ROLES.some((role) =>
        manager.roles.includes(role),
      ))
  ) {
    throw new BadRequestException(
      'Quản lý lớp phải là nhân sự Đào Tạo, gia sư hoặc Trưởng phòng Sale & CSKH đang hoạt động.',
    );
  }
  return { grantTrainingRoleToStaffId: hasTrainingRole ? null : manager.id };
}

/** Cấp role `training` cho gia sư vừa được giao làm Quản lý lớp. */
export async function grantTrainingRoleForManager(
  tx: Prisma.TransactionClient,
  staffId: string | null,
): Promise<void> {
  if (!staffId) return;
  await tx.staffInfo.update({
    where: { id: staffId },
    data: { roles: { push: StaffRole.training } },
    select: { id: true },
  });
}
