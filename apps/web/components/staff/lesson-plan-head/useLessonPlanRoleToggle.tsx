"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import type {
  LessonPlanTeamCandidate,
  LessonPlanTeamMember,
} from "@/dtos/lesson-plan-team.dto";
import {
  lessonPlanTeamKeys,
  updateLessonPlanTeamMemberRoles,
} from "@/lib/apis/lesson-plan-team.api";
import {
  buildLessonPlanRoleAddConfirm,
  buildLessonPlanRoleRemoveConfirm,
  canRemoveLessonPlanRole,
  formatLessonPlanRoleToast,
} from "@/lib/lesson-plan-team-roles";
import { getMutationErrorMessage } from "@/lib/mutation-feedback";

type TogglePayload = { staffId: string; fullName: string; enabled: boolean };

/**
 * Trưởng ban Chuyên môn bật/tắt role Ban Chuyên môn (25/12/2026). Hỏi xác nhận
 * trước mỗi lần đổi; xong làm mới mọi query `lesson-plan-team` (danh sách đội,
 * ứng viên, sản phẩm cấp dưới).
 */
export function useLessonPlanRoleToggle() {
  const queryClient = useQueryClient();
  const { confirm, dialog } = useConfirmDialog();

  const mutation = useMutation({
    mutationFn: (payload: TogglePayload) =>
      updateLessonPlanTeamMemberRoles(payload.staffId, {
        roles: payload.enabled ? ["lesson_plan"] : [],
      }),
    onSuccess: async (_result, payload) => {
      toast.success(
        formatLessonPlanRoleToast(payload.fullName, payload.enabled),
      );
      await queryClient.invalidateQueries({ queryKey: lessonPlanTeamKeys.all });
    },
    onError: (error) => {
      toast.error(
        getMutationErrorMessage(
          error,
          "Không cập nhật được role Ban Chuyên môn.",
        ),
      );
    },
  });

  const run = async (payload: TogglePayload): Promise<boolean> => {
    try {
      await mutation.mutateAsync(payload);
      return true;
    } catch {
      // onError đã báo lỗi.
      return false;
    }
  };

  const requestRemove = async (member: LessonPlanTeamMember) => {
    if (mutation.isPending || !canRemoveLessonPlanRole(member)) return false;
    const ok = await confirm(buildLessonPlanRoleRemoveConfirm(member.fullName));
    if (!ok) return false;
    return run({
      staffId: member.id,
      fullName: member.fullName,
      enabled: false,
    });
  };

  const requestAdd = async (candidate: LessonPlanTeamCandidate) => {
    if (mutation.isPending) return false;
    const ok = await confirm(buildLessonPlanRoleAddConfirm(candidate.fullName));
    if (!ok) return false;
    return run({
      staffId: candidate.id,
      fullName: candidate.fullName,
      enabled: true,
    });
  };

  return {
    requestRemove,
    requestAdd,
    isPending: mutation.isPending,
    pendingStaffId: mutation.isPending
      ? mutation.variables?.staffId
      : undefined,
    dialog,
  };
}
