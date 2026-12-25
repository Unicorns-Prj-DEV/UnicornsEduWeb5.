import type { ClassDetail } from "@/dtos/class.dto";
import type { ClassContentItemDto } from "@/dtos/class-content.dto";
import type { CourseWorkspaceRouteBase } from "@/dtos/course-workspace.dto";
import { lessonHref } from "@/lib/course-content-routes";

/**
 * Staff role được vào route nội dung lớp (khớp BE `CLASS_CONTENT_STAFF_ROLES`
 * + Admin). Chỉ là gợi ý ở mức role để khỏi gọi API cho người chắc chắn không
 * vào được (Kế toán / CSKH thuần); quyền thật theo lớp lấy từ
 * `GET /class/:id/content/access`.
 */
export const CLASS_CONTENT_STAFF_ROLES = [
  "admin",
  "teacher",
  "training",
  "training_head",
  "sale_customer_care_head",
] as const;

export function mayReachClassContent(input: {
  isAdmin: boolean;
  staffRoles: readonly string[] | null | undefined;
}): boolean {
  if (input.isAdmin) return true;
  const roles = input.staffRoles ?? [];
  return CLASS_CONTENT_STAFF_ROLES.some((role) => roles.includes(role));
}

/**
 * Tiết lý thuyết trong tab nội dung lớp (mục 23, 24/12/2026):
 * - Tiết của khoá (`source: "course"`) luôn chỉ đọc — sửa trong khoá.
 * - Tiết riêng lớp (legacy) sửa được khi người xem quản lý nội dung lớp.
 */
export function theoryLessonEditorMode(input: {
  source: ClassContentItemDto["source"];
  canManage: boolean;
}): "edit" | "read-only" {
  return input.source === "class" && input.canManage ? "edit" : "read-only";
}

/** Shell của trang lớp đang đứng, suy từ `practiceActionsBasePath`. */
export function classContentRouteBase(
  practiceBase: string,
): CourseWorkspaceRouteBase {
  return practiceBase.startsWith("/admin") ? "/admin" : "/staff";
}

/**
 * Link «Sửa trong khoá» cho tiết của khoá; `null` khi người xem không sửa được
 * khoá, tiết không phải của khoá hoặc thiếu khoá / chuyên đề.
 */
export function courseLessonEditHref(input: {
  routeBase: CourseWorkspaceRouteBase;
  source: ClassContentItemDto["source"];
  canEditCourseContent: boolean;
  lesson: {
    id: string;
    courseId: string | null;
    moduleId: string | null;
  } | null | undefined;
}): string | null {
  const { lesson } = input;
  if (input.source !== "course" || !input.canEditCourseContent) return null;
  if (!lesson?.courseId || !lesson.moduleId) return null;
  return lessonHref(input.routeBase, lesson.courseId, lesson.moduleId, lesson.id);
}

/**
 * Người xem có đang dạy (gia sư active) hoặc là Quản lý lớp của lớp không —
 * theo roster `GET /class/:id` (chỉ trả gia sư active). Trang lớp staff dùng
 * để chọn workspace hay trang admin, thay cho tín hiệu 404 của staff-ops (mục 29).
 */
export function isViewerOnClassRoster(
  classDetail: Pick<ClassDetail, "teachers" | "trainingManager" | "trainingManagerStaffId"> | null | undefined,
  staffId: string | null | undefined,
): boolean {
  if (!classDetail || !staffId) return false;
  if ((classDetail.teachers ?? []).some((teacher) => teacher.id === staffId)) {
    return true;
  }
  const managerId =
    classDetail.trainingManager?.id ?? classDetail.trainingManagerStaffId ?? null;
  return managerId === staffId;
}
