import { Role, type UserInfoDto } from "@/dtos/Auth.dto";
import { resolveAdminShellAccess } from "@/lib/admin-shell-access";
import { resolveStaffPathForAdminPath } from "@/lib/admin-shell-paths";
import { resolveStaffShellRouteAccess } from "@/lib/staff-shell-access";

const ROLE_REDIRECT: Record<string, string> = {
  admin: "/admin/dashboard",
  staff: "/staff",
  student: "/student",
  guest: "/",
};

type SearchParamsLike = {
  get(name: string): string | null;
  toString(): string;
};

function isAuthPath(path: string) {
  return path === "/auth" || path.startsWith("/auth/");
}

export function readSafeNextPath(nextPath: string | null) {
  if (!nextPath || !nextPath.startsWith("/") || nextPath.startsWith("//")) {
    return null;
  }

  if (isAuthPath(nextPath)) {
    return null;
  }

  return nextPath;
}

function getPathname(path: string) {
  return path.split(/[?#]/, 1)[0] || "/";
}

export function canAccessStudentShell(session: UserInfoDto) {
  return Boolean(
    session.roleType === Role.student ||
      session.effectiveRoleTypes?.includes(Role.student) ||
      session.access?.student?.canAccess ||
      session.hasStudentProfile,
  );
}

function isPrimaryAdmin(session: UserInfoDto) {
  return session.roleType === Role.admin;
}

function isAdminPath(pathname: string) {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

function canAccessRequestedPath(session: UserInfoDto, nextPath: string) {
  const pathname = getPathname(nextPath);

  // 25/12/2026 (mục 28): `/admin/*` chỉ dành cho Admin.
  if (isAdminPath(pathname)) {
    return resolveAdminShellAccess(session).isAdmin;
  }

  if (pathname === "/staff" || pathname.startsWith("/staff/")) {
    return (
      session.roleType !== Role.student &&
      resolveStaffShellRouteAccess(session, pathname).isAllowed
    );
  }

  if (pathname === "/student" || pathname.startsWith("/student/")) {
    return canAccessStudentShell(session);
  }

  return true;
}

/**
 * Đích sau đăng nhập cho một `next`/`preferredRedirect`. Người không phải Admin
 * mang URL `/admin/*` (link cũ, bookmark) được đổi sang trang tương ứng trên
 * `/staff/*` (giữ query); không có trang tương ứng hoặc không đủ quyền → `null`
 * để rơi về điểm vào mặc định theo role.
 */
function resolveRequestedPath(
  session: UserInfoDto,
  nextPath: string,
): string | null {
  const pathname = getPathname(nextPath);
  if (isAdminPath(pathname) && !resolveAdminShellAccess(session).isAdmin) {
    const staffPath = resolveStaffPathForAdminPath(pathname);
    if (staffPath === ROLE_REDIRECT.staff) {
      return null;
    }
    const candidate = `${staffPath}${nextPath.slice(pathname.length)}`;
    return canAccessRequestedPath(session, candidate) ? candidate : null;
  }

  return canAccessRequestedPath(session, nextPath) ? nextPath : null;
}

export function getUserWorkspaceHref(
  session:
    | {
        roleType?: Role | string | null;
        access?: {
          student?: { canAccess?: boolean };
          admin?: { tier?: string | null };
          staff?: { canAccess?: boolean };
        };
        hasStudentProfile?: boolean;
        hasStaffProfile?: boolean;
      }
    | null
    | undefined,
): string {
  if (
    !session?.roleType ||
    session.roleType === Role.guest ||
    session.roleType === "guest"
  ) {
    return "/auth/login";
  }
  if (
    session.roleType === Role.student ||
    session.roleType === "student" ||
    session.access?.student?.canAccess ||
    session.hasStudentProfile
  ) {
    return "/student";
  }
  if (
    session.roleType === Role.admin ||
    session.roleType === "admin" ||
    session.access?.admin?.tier === "full"
  ) {
    return "/admin";
  }
  if (
    session.roleType === Role.staff ||
    session.roleType === "staff" ||
    session.access?.staff?.canAccess ||
    session.hasStaffProfile
  ) {
    return "/staff";
  }
  return "/auth/login";
}

export function resolvePostLoginRedirect(
  session: UserInfoDto,
  requestedNextPath?: string | null,
): string {
  if (session.canAccessRestrictedRoutes === false) {
    return "/";
  }

  const safeNextPath = readSafeNextPath(requestedNextPath ?? null);
  const requestedPath = safeNextPath
    ? resolveRequestedPath(session, safeNextPath)
    : null;
  if (requestedPath) {
    return requestedPath;
  }

  const preferredRedirect = readSafeNextPath(session.preferredRedirect ?? null);
  const preferredPath =
    preferredRedirect && preferredRedirect !== "/"
      ? resolveRequestedPath(session, preferredRedirect)
      : null;
  if (preferredPath) {
    return preferredPath;
  }

  if (isPrimaryAdmin(session)) {
    return ROLE_REDIRECT.admin;
  }

  if (session.roleType === Role.student) {
    return ROLE_REDIRECT.student;
  }

  const staffShellAccess = resolveStaffShellRouteAccess(
    session,
    ROLE_REDIRECT.staff,
  );
  if (staffShellAccess.isAllowed) {
    return ROLE_REDIRECT.staff;
  }

  if (staffShellAccess.redirectHref) {
    return staffShellAccess.redirectHref;
  }

  if (canAccessStudentShell(session)) {
    return ROLE_REDIRECT.student;
  }

  return getUserWorkspaceHref(session);
}

export function buildSetupPasswordHref(nextPath: string) {
  return `/auth/setup-password?next=${encodeURIComponent(nextPath)}`;
}

export function resolvePasswordSetupNextPath(
  pathname: string,
  searchParams: SearchParamsLike,
) {
  const explicitNextPath = readSafeNextPath(searchParams.get("next"));
  if (explicitNextPath) {
    return explicitNextPath;
  }

  if (isAuthPath(pathname)) {
    return "/";
  }

  const search = searchParams.toString();
  const currentPath = `${pathname}${search ? `?${search}` : ""}`;
  return readSafeNextPath(currentPath) ?? "/";
}
