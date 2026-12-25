import type { ConfirmRequest } from "@/components/ui/ConfirmDialog";
import type { LessonPlanTeamMember } from "@/dtos/lesson-plan-team.dto";
import { LESSON_PLAN_ROLE_LABEL } from "@/lib/staff.constants";

/**
 * Trưởng ban Chuyên môn bật/tắt role Ban Chuyên môn (25/12/2026,
 * `PATCH /lesson-plan-team/members/:staffId/roles`). Backend chặn bỏ role cuối
 * cùng (400); UI khoá công tắc trước khi gọi.
 */
export function canRemoveLessonPlanRole(
  member: Pick<LessonPlanTeamMember, "hasOtherRoles">,
): boolean {
  return member.hasOtherRoles;
}

export const LESSON_PLAN_ROLE_LAST_ROLE_HINT = `Đây là role duy nhất của người này — chưa tắt được ${LESSON_PLAN_ROLE_LABEL}.`;

function displayName(name: string): string {
  return name.trim() || "Nhân sự này";
}

/**
 * Hỏi trước khi tắt: mức đè lương cứng / % vận hành riêng của role bị xoá;
 * khoản đã chốt/đã trả và công việc, sản phẩm giáo án giữ nguyên.
 */
export function buildLessonPlanRoleRemoveConfirm(
  staffName: string,
): ConfirmRequest {
  return {
    title: `Tắt role ${LESSON_PLAN_ROLE_LABEL}?`,
    description: `${displayName(staffName)} rời đội ${LESSON_PLAN_ROLE_LABEL}. Mức lương cứng / % vận hành riêng đã đặt cho role này bị xoá; khoản đã chốt hoặc đã trả giữ nguyên. Công việc và sản phẩm giáo án của người này giữ nguyên.`,
    confirmLabel: "Tắt role",
    cancelLabel: "Giữ nguyên",
    variant: "destructive",
  };
}

/** Bật role ảnh hưởng lương cứng mặc định — hỏi nhẹ trước khi gán. */
export function buildLessonPlanRoleAddConfirm(
  staffName: string,
): ConfirmRequest {
  return {
    title: `Bật role ${LESSON_PLAN_ROLE_LABEL}?`,
    description: `${displayName(staffName)} vào đội ${LESSON_PLAN_ROLE_LABEL}; lương cứng của role này tính theo mức mặc định. Role khác của người này giữ nguyên.`,
    confirmLabel: "Bật role",
    cancelLabel: "Huỷ",
  };
}

export function formatLessonPlanRoleToast(
  staffName: string,
  enabled: boolean,
): string {
  const name = staffName.trim() || "Nhân sự";
  return enabled
    ? `Đã thêm ${name} vào đội ${LESSON_PLAN_ROLE_LABEL}.`
    : `Đã tắt role ${LESSON_PLAN_ROLE_LABEL} của ${name}.`;
}
