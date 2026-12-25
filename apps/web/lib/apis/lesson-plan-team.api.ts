import type {
  LessonPlanTeamCandidatePage,
  LessonPlanTeamCandidateParams,
  LessonPlanTeamListParams,
  LessonPlanTeamPage,
  LessonPlanTeamRolesResult,
  UpdateLessonPlanTeamRolesPayload,
} from "@/dtos/lesson-plan-team.dto";
import { api } from "@/lib/client";

export const lessonPlanTeamKeys = {
  all: ["lesson-plan-team"] as const,
  list: (params: LessonPlanTeamListParams) =>
    ["lesson-plan-team", "list", params] as const,
  outputStats: (staffId: string) =>
    ["lesson-plan-team", "output-stats", staffId] as const,
  roleCandidates: (params: LessonPlanTeamCandidateParams) =>
    ["lesson-plan-team", "role-candidates", params] as const,
};

/** Cấp dưới của Trưởng ban Chuyên môn (Admin: mọi người mang role Ban Chuyên môn thường). */
export async function listLessonPlanTeamMembers(
  params: LessonPlanTeamListParams,
): Promise<LessonPlanTeamPage> {
  const response = await api.get<LessonPlanTeamPage>(
    "/lesson-plan-team/members",
    {
      params: {
        page: params.page,
        limit: params.limit,
        ...(params.search ? { search: params.search } : {}),
        ...(params.status ? { status: params.status } : {}),
      },
    },
  );
  return response.data;
}

/** Ứng viên bật role Ban Chuyên môn (chỉ Trưởng ban Chuyên môn, 25/12/2026). */
export async function listLessonPlanTeamRoleCandidates(
  params: LessonPlanTeamCandidateParams,
): Promise<LessonPlanTeamCandidatePage> {
  const response = await api.get<LessonPlanTeamCandidatePage>(
    "/lesson-plan-team/role-candidates",
    {
      params: {
        page: params.page,
        limit: params.limit,
        ...(params.search ? { search: params.search } : {}),
      },
    },
  );
  return response.data;
}

/** Bật/tắt role Ban Chuyên môn của một nhân sự (body = trạng thái đích). */
export async function updateLessonPlanTeamMemberRoles(
  staffId: string,
  payload: UpdateLessonPlanTeamRolesPayload,
): Promise<LessonPlanTeamRolesResult> {
  const response = await api.patch<LessonPlanTeamRolesResult>(
    `/lesson-plan-team/members/${encodeURIComponent(staffId)}/roles`,
    payload,
  );
  return response.data;
}
