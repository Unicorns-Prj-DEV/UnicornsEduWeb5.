import type { StaffStatus } from "@/dtos/staff.dto";

/**
 * Đội Ban Chuyên môn của Trưởng ban Chuyên môn (`GET /lesson-plan-team/members`,
 * 12/2026). Chỉ cấp dưới: có role Ban Chuyên môn, không phải chính mình, Admin
 * hay người mang role trưởng. Không có tiền / thông tin cá nhân.
 */
export interface LessonPlanTeamMember {
  id: string;
  fullName: string;
  status: StaffStatus;
  /** Tổng số sản phẩm (output) người này đứng tên nhận thanh toán. */
  outputCount: number;
  /**
   * Còn role khác ngoài Ban Chuyên môn (không nêu là role gì). `false` → tắt
   * role Ban Chuyên môn sẽ bỏ role cuối cùng (backend 400), UI khoá công tắc.
   */
  hasOtherRoles: boolean;
}

export interface LessonPlanTeamPage {
  data: LessonPlanTeamMember[];
  meta: { total: number; page: number; limit: number };
}

export interface LessonPlanTeamListParams {
  page: number;
  limit: number;
  search?: string;
  status?: StaffStatus;
}

/** Role duy nhất Trưởng ban Chuyên môn bật/tắt được (25/12/2026). */
export type LessonPlanTeamRole = "lesson_plan";

/**
 * `PATCH /lesson-plan-team/members/:staffId/roles`: trạng thái đích của role
 * Ban Chuyên môn — `["lesson_plan"]` bật, `[]` tắt. Role khác giữ nguyên.
 */
export interface UpdateLessonPlanTeamRolesPayload {
  roles: LessonPlanTeamRole[];
}

/** Chỉ id + trạng thái role Ban Chuyên môn, không lộ role khác. */
export interface LessonPlanTeamRolesResult {
  id: string;
  roles: LessonPlanTeamRole[];
}

/**
 * `GET /lesson-plan-team/role-candidates`: nhân sự đang hoạt động chưa có
 * role Ban Chuyên môn (không Admin / role trưởng / chính mình). Chỉ họ tên.
 */
export interface LessonPlanTeamCandidate {
  id: string;
  fullName: string;
}

export interface LessonPlanTeamCandidatePage {
  data: LessonPlanTeamCandidate[];
  meta: { total: number; page: number; limit: number };
}

export interface LessonPlanTeamCandidateParams {
  page: number;
  limit: number;
  search?: string;
}
