import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from 'generated/enums';
import {
  CurrentUser,
  type JwtPayload,
} from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ParseStaffIdPipe } from '../common/pipes/parse-entity-id.pipe';
import {
  LessonPlanTeamCandidateQueryDto,
  LessonPlanTeamListQueryDto,
  UpdateLessonPlanTeamRolesDto,
  type LessonPlanTeamCandidatePageDto,
  type LessonPlanTeamPageDto,
  type LessonPlanTeamRolesResultDto,
} from '../dtos/lesson-plan-team.dto';
import {
  LESSON_PLAN_TEAM_FORBIDDEN_MESSAGE,
  LESSON_PLAN_TEAM_ROLE_EDIT_FORBIDDEN_MESSAGE,
  LessonPlanTeamService,
} from './lesson-plan-team.service';

@Controller('lesson-plan-team')
@ApiTags('lesson-plan-team')
@ApiCookieAuth('access_token')
@Roles(UserRole.admin, UserRole.staff)
export class LessonPlanTeamController {
  constructor(private readonly lessonPlanTeamService: LessonPlanTeamService) {}

  @Get('members')
  @ApiOperation({
    summary: 'Trưởng ban Chuyên môn: danh sách cấp dưới (Ban Chuyên môn)',
    description:
      'Cấp dưới = nhân sự mang role `lesson_plan`, không phải chính mình, không phải Admin, không giữ role trưởng (CONTEXT «Cấp dưới của Trưởng ban Chuyên môn», 12/2026). Gồm cả nhân sự đã nghỉ (lọc `status`). Mỗi dòng: `{ id, fullName, status, outputCount, hasOtherRoles }` — không email, SĐT, CCCD, ngân hàng, thu nhập; `hasOtherRoles` chỉ báo còn role khác ngoài Ban Chuyên môn (không nêu role gì) để biết tắt role có hợp lệ không. Sản phẩm từng người: `GET /lesson-output-stats/staff/:staffId`.',
  })
  @ApiResponse({
    status: 200,
    description: '`{ data, meta: { total, page, limit } }`.',
  })
  @ApiResponse({ status: 400, description: 'Query sai định dạng.' })
  @ApiResponse({ status: 403, description: LESSON_PLAN_TEAM_FORBIDDEN_MESSAGE })
  listMembers(
    @CurrentUser() user: JwtPayload,
    @Query() query: LessonPlanTeamListQueryDto,
  ): Promise<LessonPlanTeamPageDto> {
    return this.lessonPlanTeamService.listMembers(user, query);
  }

  @Get('role-candidates')
  @Roles(UserRole.staff)
  @ApiOperation({
    summary:
      'Trưởng ban Chuyên môn: ứng viên bật role Ban Chuyên môn (25/12/2026)',
    description:
      'Chỉ staff active có role `lesson_plan_head` (Admin không có role này → 403, như Trưởng ban Đào tạo). Ứng viên = nhân sự đang hoạt động chưa có `lesson_plan`, không phải chính mình, không phải Admin (role hay tài khoản), không giữ role trưởng. Mỗi dòng chỉ `{ id, fullName }` — không role khác, không thông tin cá nhân, không thu nhập.',
  })
  @ApiResponse({
    status: 200,
    description:
      '`{ data: [{ id, fullName }], meta: { total, page, limit } }`.',
  })
  @ApiResponse({ status: 400, description: 'Query sai định dạng.' })
  @ApiResponse({
    status: 403,
    description: LESSON_PLAN_TEAM_ROLE_EDIT_FORBIDDEN_MESSAGE,
  })
  listRoleCandidates(
    @CurrentUser() user: JwtPayload,
    @Query() query: LessonPlanTeamCandidateQueryDto,
  ): Promise<LessonPlanTeamCandidatePageDto> {
    return this.lessonPlanTeamService.listRoleCandidates(user, query);
  }

  @Patch('members/:staffId/roles')
  @Roles(UserRole.staff)
  @ApiOperation({
    summary: 'Trưởng ban Chuyên môn bật/tắt role Ban Chuyên môn (25/12/2026)',
    description:
      'Chỉ staff active có role `lesson_plan_head` (Admin không có role này → 403). Body là trạng thái đích của role `lesson_plan` (`["lesson_plan"]` bật, `[]` tắt); role khác của nhân sự giữ nguyên. 403 nếu body có role khác `lesson_plan`, target là Admin (role hoặc tài khoản) / mang role trưởng (admin, sale_customer_care_head, training_head, lesson_plan_head), target là chính mình, hoặc target chưa có `lesson_plan` mà body không bật (chỉ được bật cho ứng viên). Nhân sự ngừng hoạt động vẫn chỉnh được (như Trưởng ban Đào tạo). Tắt role: mức đè lương cứng / % vận hành riêng của role bị xoá và ghi action_history; khoản đã chốt/đã trả không đổi; công việc / sản phẩm giáo án giữ nguyên (không cascade). Response chỉ `{ id, roles }`, roles ⊆ `["lesson_plan"]`.',
  })
  @ApiParam({
    name: 'staffId',
    description: 'Staff id (`UNISTAFF-…`) của nhân sự được chỉnh',
  })
  @ApiBody({ type: UpdateLessonPlanTeamRolesDto })
  @ApiResponse({
    status: 200,
    description: '`{ id, roles }` — chỉ trạng thái role Ban Chuyên môn.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Body sai định dạng, staff id sai định dạng, hoặc tắt role cuối cùng của nhân sự.',
  })
  @ApiResponse({
    status: 403,
    description:
      'Không phải Trưởng ban Chuyên môn đang hoạt động, role ngoài phạm vi, target được bảo vệ, tự chỉnh, hoặc target chưa thuộc Ban Chuyên môn mà không bật role.',
  })
  @ApiResponse({ status: 404, description: 'Không tìm thấy nhân sự.' })
  updateMemberRoles(
    @CurrentUser() user: JwtPayload,
    @Param('staffId', new ParseStaffIdPipe()) staffId: string,
    @Body() data: UpdateLessonPlanTeamRolesDto,
  ): Promise<LessonPlanTeamRolesResultDto> {
    return this.lessonPlanTeamService.updateMemberRoles(user, staffId, data);
  }
}
