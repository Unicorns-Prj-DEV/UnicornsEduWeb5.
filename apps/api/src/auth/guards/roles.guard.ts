import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { StaffRole, UserRole } from 'generated/enums';
import { AuthIdentityCacheService } from '../auth-identity-cache.service';
import { AuthAccessService } from '../auth-access.service';
import type { RequestWithResolvedAuthContext } from '../auth-request-context';
import type { JwtPayload } from '../decorators/current-user.decorator';
import { ALLOW_STAFF_ROLES_ON_ADMIN_KEY } from '../decorators/allow-staff-roles-on-admin.decorator';
import {
  INACTIVE_STAFF_ACCESS_KEY,
  INACTIVE_STAFF_SELF_READ_ONLY_MESSAGE,
  type InactiveStaffAccessPolicy,
} from '../decorators/inactive-staff-access.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import type { ResolvedAuthAccess } from '../auth-access.service';

type RequestWithResolvedStaffRoles = RequestWithResolvedAuthContext & {
  user?: JwtPayload;
  method?: string;
};

const READ_METHODS = new Set(['GET', 'HEAD']);

function isReadMethod(method: string | undefined) {
  return READ_METHODS.has((method ?? '').toUpperCase());
}

/**
 * Nhân sự ngừng hoạt động (24/12/2026) chỉ đọc phần của mình. Route tự phục vụ
 * (`users/me`) mặc định `deny`; handler nào được mở phải gắn
 * `@InactiveStaffAccess('self-read' | 'student')`.
 */
function assertInactiveStaffPolicy(
  policy: InactiveStaffAccessPolicy | undefined,
  authAccess: ResolvedAuthAccess,
  method: string | undefined,
) {
  if (policy === undefined) return;
  if (policy === 'self-read' && isReadMethod(method)) return;
  if (policy === 'student' && authAccess.access.student.canAccess) return;
  throw new ForbiddenException(INACTIVE_STAFF_SELF_READ_ONLY_MESSAGE);
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authIdentityCacheService: AuthIdentityCacheService,
    private readonly authAccessService: AuthAccessService,
  ) {}

  private async resolveStaffRoles(
    request: RequestWithResolvedStaffRoles,
  ): Promise<StaffRole[]> {
    const userId = request.user?.id;
    if (!userId) {
      return [];
    }

    return this.authIdentityCacheService.getStaffRoles(userId, request);
  }

  private async resolveAuthAccess(request: RequestWithResolvedStaffRoles) {
    if (request.resolvedAuthAccess !== undefined) {
      return request.resolvedAuthAccess;
    }

    const userId = request.user?.id;
    if (!userId) {
      return null;
    }

    return this.authAccessService.resolveForUserId(userId, request);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    const inactiveStaffPolicy =
      this.reflector.getAllAndOverride<InactiveStaffAccessPolicy>(
        INACTIVE_STAFF_ACCESS_KEY,
        [context.getHandler(), context.getClass()],
      );
    if (!requiredRoles?.length && inactiveStaffPolicy === undefined) {
      return true;
    }
    const request = context
      .switchToHttp()
      .getRequest<RequestWithResolvedStaffRoles>();
    const { user } = request;
    const authAccess = await this.resolveAuthAccess(request);
    // Ngừng hoạt động: mất mọi quyền theo role — bỏ role `staff` (cả từ JWT).
    const staffSelfReadOnly = authAccess?.access.staff?.selfReadOnly === true;
    if (staffSelfReadOnly && authAccess) {
      assertInactiveStaffPolicy(
        inactiveStaffPolicy,
        authAccess,
        request.method,
      );
    }
    if (!requiredRoles?.length) {
      return true;
    }
    // Route tự phục vụ gắn 'self-read' (vd `users/me/achievements` GET) vẫn
    // giữ role `staff` cho lệnh đọc; mọi route khác bỏ role `staff`.
    const stripStaffRole =
      staffSelfReadOnly &&
      !(inactiveStaffPolicy === 'self-read' && isReadMethod(request.method));
    const roleType =
      stripStaffRole && user?.roleType === UserRole.staff
        ? undefined
        : user?.roleType;
    const effectiveRoleTypes = (authAccess?.effectiveRoleTypes ?? []).filter(
      (role) => !(stripStaffRole && role === UserRole.staff),
    );

    if (
      requiredRoles.some((requiredRole) =>
        effectiveRoleTypes.includes(requiredRole),
      )
    ) {
      return true;
    }

    if (roleType && requiredRoles.includes(roleType)) {
      return true;
    }

    const allowedStaffRolesOnAdminRoutes = this.reflector.getAllAndOverride<
      StaffRole[]
    >(ALLOW_STAFF_ROLES_ON_ADMIN_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requiredRoles.includes(UserRole.admin)) {
      const staffRoles =
        authAccess?.staffRoles ?? (await this.resolveStaffRoles(request));
      if (
        authAccess?.access.admin.tier === 'full' ||
        staffRoles.includes(StaffRole.admin)
      ) {
        return true;
      }

      // #267: route admin từ chối mặc định. Chỉ staff role được liệt kê tường
      // minh qua @AllowStaffRolesOnAdminRoutes(...) mới vào được; không còn
      // ngoại lệ ngầm cho Trợ lí / Trưởng phòng Sale & CSKH.
      const allowedStaffRoles = allowedStaffRolesOnAdminRoutes ?? [];

      if (
        staffRoles.some((staffRole) => allowedStaffRoles.includes(staffRole))
      ) {
        return true;
      }
    }

    throw new ForbiddenException(
      staffSelfReadOnly
        ? INACTIVE_STAFF_SELF_READ_ONLY_MESSAGE
        : 'Only authorized roles can access this resource',
    );
  }
}
