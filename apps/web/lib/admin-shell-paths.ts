import { SALE_CS_HEAD_ROLE } from "@/lib/sale-cs-head-access";
export type AdminLikeRouteBase = "/admin" | "/staff";

export function resolveAdminLikeRouteBase(
  pathname?: string | null,
): AdminLikeRouteBase {
  return pathname?.startsWith("/staff") ? "/staff" : "/admin";
}

/**
 * Segment đầu của `/admin/*` có trang tương ứng trên Trang nhân sự (sau khi đổi
 * `_` → `-`, vd `customer_care_detail` → `customer-care-detail`). Phần còn lại
 * của path giữ nguyên (`/admin/classes/:id/practice/:cid` →
 * `/staff/classes/:id/practice/:cid`).
 */
const STAFF_MIRRORED_ADMIN_SEGMENTS = new Set([
  "accountant-detail",
  "assistant-detail",
  "calendar",
  "classes",
  "communication-detail",
  "costs",
  "courses",
  "customer-care-detail",
  "deductions",
  "history",
  "lesson-manage-details",
  "lesson-plan-detail",
  "lesson-plans",
  "lesson-task-progress-reports",
  "monthly-report",
  "notes-subject",
  "notification",
  "sale-detail",
  "staffs",
  "student-statistics",
  "students",
  "survey-deadline-extensions",
  "surveys",
  "system-settings",
  "technical-detail",
  "training-detail",
  "training-head-detail",
  "users",
  "wallet-direct-topup-requests",
]);

/**
 * 25/12/2026 (mục 28): `/admin/*` chỉ dành cho Admin. Nhân sự khác mở URL admin
 * được chuyển sang trang tương ứng trên `/staff/*`. Trang không có bản nhân sự
 * (`/admin`, `/admin/dashboard*`, `/admin/home`, `/admin/categories`,
 * `/admin/lessons`, segment lạ) → `/staff`.
 *
 * Chỉ đổi `_` → `-` ở segment đầu (tên route tĩnh); segment sau có thể là id.
 */
export function resolveStaffPathForAdminPath(pathname: string): string {
  const match = /^\/admin(?:\/(.*))?$/.exec(pathname);
  if (!match) return "/staff";

  const [firstSegment = "", ...rest] = (match[1] ?? "")
    .split("/")
    .filter(Boolean);
  const staffSegment = firstSegment.replace(/_/g, "-");
  if (!STAFF_MIRRORED_ADMIN_SEGMENTS.has(staffSegment)) return "/staff";

  return ["/staff", staffSegment, ...rest].join("/");
}

export function buildAdminLikePath(
  routeBase: AdminLikeRouteBase,
  path: string,
): string {
  const normalizedPath = path.replace(/^\/+/, "");
  return `${routeBase}/${normalizedPath}`;
}

export function buildStaffRoleDetailHref(
  routeBase: AdminLikeRouteBase,
  role: string,
  staffId: string,
): string | null {
  const normalizedStaffId = encodeURIComponent(staffId);

  if (routeBase === "/staff") {
    if (role === "customer_care") {
      return `/staff/customer-care-detail/${normalizedStaffId}`;
    }

    if (role === SALE_CS_HEAD_ROLE) {
      return `/staff/assistant-detail?staffId=${normalizedStaffId}`;
    }

    if (
      role === "accountant_income" ||
      role === "accountant_expense"
    ) {
      return `/staff/accountant-detail?staffId=${normalizedStaffId}&roleType=${encodeURIComponent(role)}`;
    }

    if (role === "communication") {
      return `/staff/communication-detail?staffId=${normalizedStaffId}`;
    }

    if (role === "technical") {
      return `/staff/technical-detail?staffId=${normalizedStaffId}`;
    }

    if (role === "training") {
      return `/staff/training-detail?staffId=${normalizedStaffId}`;
    }

    if (role === "training_head") {
      return `/staff/training-head-detail?staffId=${normalizedStaffId}`;
    }

    if (role === "sale") {
      return `/staff/sale-detail?staffId=${normalizedStaffId}`;
    }

    if (role === "lesson_plan" || role === "lesson_plan_head") {
      return `/staff/lesson-plan-detail/${normalizedStaffId}`;
    }

    return null;
  }

  if (role === "customer_care") {
    return `/admin/customer_care_detail/${normalizedStaffId}`;
  }

  if (role === SALE_CS_HEAD_ROLE) {
    return `/admin/assistant_detail?staffId=${normalizedStaffId}`;
  }

  if (
    role === "accountant_income" ||
    role === "accountant_expense"
  ) {
    return `/admin/accountant_detail?staffId=${normalizedStaffId}&roleType=${encodeURIComponent(role)}`;
  }

  if (role === "communication") {
    return `/admin/communication_detail?staffId=${normalizedStaffId}`;
  }

  if (role === "technical") {
    return `/admin/technical_detail?staffId=${normalizedStaffId}`;
  }

  if (role === "training") {
    return `/admin/training_detail?staffId=${normalizedStaffId}`;
  }

  if (role === "training_head") {
    return `/admin/training_head_detail?staffId=${normalizedStaffId}`;
  }

  if (role === "sale") {
    return `/admin/sale_detail?staffId=${normalizedStaffId}`;
  }

  if (role === "lesson_plan" || role === "lesson_plan_head") {
    return `/admin/lesson_plan_detail/${normalizedStaffId}`;
  }

  return null;
}
