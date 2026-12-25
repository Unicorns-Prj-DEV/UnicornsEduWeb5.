import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
} from '@nestjs/common';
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
} from 'src/auth/decorators/current-user.decorator';
import { Roles } from 'src/auth/decorators/roles.decorator';
import {
  ParseClassIdPipe,
  ParseStudentIdPipe,
} from 'src/common/pipes/parse-entity-id.pipe';
import {
  CLASS_CONTENT_GRADE_FORBIDDEN_MESSAGE,
  type ClassContentAccessLevel,
} from 'src/common/class-content-access';
import {
  GradeEssayAnswerDto,
  type PracticeStatsDto,
  type StaffAttemptDetailDto,
  type StaffStudentAttemptsDto,
} from 'src/dtos/attempt.dto';
import { StaffOperationsAccessService } from 'src/staff-ops/staff-operations-access.service';
import { AttemptService } from './attempt.service';

@ApiTags('staff-ops-essay-grading')
@ApiCookieAuth('access_token')
@Controller(
  'staff-ops/classes/:classId/assignments/:assignmentId/grading-queue',
)
@Roles(UserRole.staff, UserRole.admin)
export class StaffAttemptGradingController {
  constructor(
    private readonly attemptService: AttemptService,
    private readonly staffOperationsAccess: StaffOperationsAccessService,
  ) {}

  /**
   * Phạm vi quản lý nội dung lớp (24/12/2026): Admin, gia sư active của lớp,
   * Quản lý lớp, Trưởng ban Đào tạo (mọi lớp). Trưởng phòng Sale & CSKH xem
   * được Bài làm nhưng không chấm → 403 kèm lý do; ngoài phạm vi xem (Kế toán,
   * CSKH, gia sư lớp khác) → 404.
   */
  private async assertGraderAccess(
    user: JwtPayload,
    classId: string,
  ): Promise<void> {
    await this.staffOperationsAccess.assertClassContentManage(
      user.id,
      user.roleType,
      classId,
      CLASS_CONTENT_GRADE_FORBIDDEN_MESSAGE,
    );
  }

  @Patch(':attemptAnswerId')
  @ApiOperation({
    summary: 'Chấm 1 câu tự luận',
    description:
      'Lưu điểm (theo thang điểm snapshot của câu) và nhận xét. Chỉ chấp nhận câu thuộc lượt làm mới nhất của học sinh; lượt cũ trả 404.',
  })
  @ApiParam({ name: 'classId', description: 'Class ID' })
  @ApiParam({ name: 'assignmentId', description: 'class_content_items.id' })
  @ApiParam({ name: 'attemptAnswerId', description: 'attempt_answers.id' })
  @ApiBody({ type: GradeEssayAnswerDto })
  @ApiResponse({ status: 200, description: 'Đã chấm.' })
  @ApiResponse({ status: 400, description: 'Điểm vượt quá thang điểm câu.' })
  @ApiResponse({
    status: 403,
    description:
      'Trong phạm vi xem nhưng không được chấm (Trưởng phòng Sale & CSKH chỉ xem) — kèm lý do.',
  })
  @ApiResponse({
    status: 404,
    description:
      'Không tìm thấy câu tự luận cần chấm, hoặc ngoài phạm vi xem nội dung lớp (Kế toán, CSKH, gia sư lớp khác).',
  })
  async grade(
    @CurrentUser() user: JwtPayload,
    @Param('classId', new ParseClassIdPipe()) classId: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Param('attemptAnswerId', ParseUUIDPipe) attemptAnswerId: string,
    @Body() dto: GradeEssayAnswerDto,
  ) {
    await this.assertGraderAccess(user, classId);
    await this.attemptService.gradeEssayAnswer(
      classId,
      assignmentId,
      attemptAnswerId,
      dto,
    );
    return { ok: true };
  }
}

@ApiTags('staff-ops-practice-stats')
@ApiCookieAuth('access_token')
@Controller('staff-ops/classes/:classId/assignments/:assignmentId')
@Roles(UserRole.staff, UserRole.admin)
export class StaffAttemptStatsController {
  constructor(
    private readonly attemptService: AttemptService,
    private readonly staffOperationsAccess: StaffOperationsAccessService,
  ) {}

  /**
   * Phạm vi xem nội dung lớp (CONTEXT «Xem bài làm của học sinh», 24/12/2026):
   * nhóm chấm + Trưởng phòng Sale & CSKH (mọi lớp, chế độ Xem). Ngoài phạm vi
   * (Kế toán, CSKH, gia sư lớp khác) → 404. Trả về cấp quyền để response báo
   * `canGrade` / `gradable` cho web ẩn chế độ Chấm điểm.
   */
  private async assertViewerAccess(
    user: JwtPayload,
    classId: string,
  ): Promise<ClassContentAccessLevel> {
    return this.staffOperationsAccess.assertClassContentView(
      user.id,
      user.roleType,
      classId,
    );
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Kết quả một lần giao luyện tập',
    description:
      'Bảng độc lập theo classContentItemId + classId. Điểm mỗi học sinh = lượt đã chấm xong gần nhất theo giờ nộp (MCQ autoGradedScore + tổng pointsAwarded essay). Lượt còn hasUngradedEssay bị bỏ qua, dùng lượt đã chấm trước đó — áp cho điểm, trung bình, tỉ lệ đúng. Essay “đúng” khi pointsAwarded === pointsPossible. Trạng thái dòng: in_progress (đang làm lượt mới) > pending_essay > graded > not_started.',
  })
  @ApiParam({ name: 'classId', description: 'Class ID' })
  @ApiParam({ name: 'assignmentId', description: 'class_content_items.id' })
  @ApiResponse({
    status: 200,
    description:
      'Practice assignment stats + canGrade (false với người chỉ xem — Trưởng phòng Sale & CSKH).',
  })
  @ApiResponse({
    status: 404,
    description:
      'Không tìm thấy lần giao, hoặc ngoài phạm vi xem nội dung lớp (Kế toán, CSKH, gia sư lớp khác).',
  })
  async getStats(
    @CurrentUser() user: JwtPayload,
    @Param('classId', new ParseClassIdPipe()) classId: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ): Promise<PracticeStatsDto> {
    const level = await this.assertViewerAccess(user, classId);
    const stats = await this.attemptService.getPracticeStats(
      classId,
      assignmentId,
    );
    return { ...stats, canGrade: level === 'manage' };
  }

  @Get('students/:studentId/attempts')
  @ApiOperation({
    summary: 'Các lượt đã nộp của một học sinh',
    description:
      'Bộ chọn lượt của màn Bài làm, mới nhất trước. Không gồm lượt đang làm. Mỗi lượt kèm isScored (lượt đang tính điểm) và gradable (lượt mới nhất có câu tự luận — bật được chế độ Chấm điểm).',
  })
  @ApiParam({ name: 'classId', description: 'Class ID' })
  @ApiParam({ name: 'assignmentId', description: 'class_content_items.id' })
  @ApiParam({ name: 'studentId', description: 'Student ID (UNIST-…)' })
  @ApiResponse({
    status: 200,
    description:
      'Student attempts + canGrade. Người chỉ xem (Trưởng phòng): canGrade false, mọi lượt gradable false.',
  })
  @ApiResponse({
    status: 404,
    description:
      'Không tìm thấy lần giao hoặc học sinh, hoặc ngoài phạm vi xem nội dung lớp.',
  })
  async listStudentAttempts(
    @CurrentUser() user: JwtPayload,
    @Param('classId', new ParseClassIdPipe()) classId: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Param('studentId', new ParseStudentIdPipe()) studentId: string,
  ): Promise<StaffStudentAttemptsDto> {
    const level = await this.assertViewerAccess(user, classId);
    const result = await this.attemptService.listStudentAttemptsForStaff(
      classId,
      assignmentId,
      studentId,
    );
    if (level === 'manage') return { ...result, canGrade: true };
    return {
      ...result,
      canGrade: false,
      attempts: result.attempts.map((attempt) => ({
        ...attempt,
        gradable: false,
      })),
    };
  }

  @Get('attempts/:attemptId')
  @ApiOperation({
    summary: 'Bài làm một lượt đã nộp (phía dạy)',
    description:
      'Câu hỏi + câu trả lời của học sinh kèm đáp án, điểm, nhận xét và attemptAnswerId để chấm tự luận. Lượt đang làm trả 404.',
  })
  @ApiParam({ name: 'classId', description: 'Class ID' })
  @ApiParam({ name: 'assignmentId', description: 'class_content_items.id' })
  @ApiParam({ name: 'attemptId', description: 'Attempt ID' })
  @ApiResponse({
    status: 200,
    description:
      'Attempt detail for staff. Người chỉ xem (Trưởng phòng): gradable false.',
  })
  @ApiResponse({
    status: 404,
    description:
      'Không tìm thấy lượt đã nộp, hoặc ngoài phạm vi xem nội dung lớp.',
  })
  async getAttempt(
    @CurrentUser() user: JwtPayload,
    @Param('classId', new ParseClassIdPipe()) classId: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
  ): Promise<StaffAttemptDetailDto> {
    const level = await this.assertViewerAccess(user, classId);
    const detail = await this.attemptService.getAttemptForStaff(
      classId,
      assignmentId,
      attemptId,
    );
    return level === 'manage' ? detail : { ...detail, gradable: false };
  }
}
