import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiConflictResponse,
  ApiBadRequestResponse,
  ApiForbiddenResponse,
} from '@nestjs/swagger';
import { StaffRole, UserRole } from 'generated/enums';
import { AllowStaffRolesOnAdminRoutes } from '../auth/decorators/allow-staff-roles-on-admin.decorator';
import {
  CurrentUser,
  type JwtPayload,
} from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  CreateQuestionDto,
  UpdateQuestionDto,
  QuestionFilterDto,
  BulkCreateQuestionDto,
} from '../dtos/question.dto';
import { QuestionService } from './question.service';

/**
 * Staff role vào được route ngân hàng câu hỏi; phạm vi khoá và luật **tác giả câu hỏi**
 * kiểm tra ở service (`CourseAccessService.resolveCourseQuestionWriteScope`).
 * Trưởng ban Đào tạo (24/12/2026): quyền như gia sư trên khoá có lớp.
 */
const QUESTION_BANK_STAFF_ROLES = [
  StaffRole.teacher,
  StaffRole.training_head,
  StaffRole.lesson_plan,
  StaffRole.lesson_plan_head,
] as const;

@ApiTags('question')
@ApiCookieAuth('access_token')
@Controller('questions')
export class QuestionController {
  constructor(private readonly service: QuestionService) {}

  @Get()
  // Ngân hàng câu hỏi trả kèm đáp án (correctIndex/tfAnswerKey/blankAnswerKey/
  // explanation) nên không mở cho học sinh; học sinh làm bài qua luồng attempt.
  @Roles(UserRole.admin)
  @AllowStaffRolesOnAdminRoutes(...QUESTION_BANK_STAFF_ROLES)
  @ApiOperation({ summary: 'List questions with optional filters' })
  @ApiQuery({ name: 'skip', required: false, description: 'Offset' })
  @ApiQuery({ name: 'take', required: false, description: 'Limit' })
  @ApiOkResponse({ description: 'List of questions.' })
  async list(
    @Query() filter: QuestionFilterDto,
    @Query('skip', new DefaultValuePipe(0), ParseIntPipe) skip: number,
    @Query('take', new DefaultValuePipe(20), ParseIntPipe) take: number,
  ) {
    return this.service.list(filter, skip, take);
  }

  @Get(':id')
  // Ngân hàng câu hỏi trả kèm đáp án (correctIndex/tfAnswerKey/blankAnswerKey/
  // explanation) nên không mở cho học sinh; học sinh làm bài qua luồng attempt.
  @Roles(UserRole.admin)
  @AllowStaffRolesOnAdminRoutes(...QUESTION_BANK_STAFF_ROLES)
  @ApiOperation({ summary: 'Get a single question by ID' })
  @ApiParam({ name: 'id', description: 'Question ID' })
  @ApiOkResponse({ description: 'Question detail.' })
  @ApiNotFoundResponse({ description: 'Question not found' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(id);
  }

  @Post()
  @Roles(UserRole.admin)
  @AllowStaffRolesOnAdminRoutes(...QUESTION_BANK_STAFF_ROLES)
  @ApiOperation({ summary: 'Create a new question' })
  @ApiBody({ type: CreateQuestionDto })
  @ApiOkResponse({ description: 'Created question.' })
  @ApiBadRequestResponse({ description: 'Validation error' })
  async create(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateQuestionDto,
  ) {
    return this.service.create(dto, {
      userId: user.id,
      userEmail: user.email,
      roleType: user.roleType,
    });
  }

  @Post('bulk')
  @Roles(UserRole.admin)
  @AllowStaffRolesOnAdminRoutes(...QUESTION_BANK_STAFF_ROLES)
  @ApiOperation({ summary: 'Bulk create questions (AI import)' })
  @ApiBody({ type: BulkCreateQuestionDto })
  @ApiOkResponse({ description: 'Created questions count.' })
  @ApiBadRequestResponse({ description: 'Validation error' })
  async bulkCreate(
    @CurrentUser() user: JwtPayload,
    @Body() dto: BulkCreateQuestionDto,
  ) {
    return this.service.bulkCreate(dto, {
      userId: user.id,
      userEmail: user.email,
      roleType: user.roleType,
    });
  }

  @Patch(':id')
  @Roles(UserRole.admin)
  @AllowStaffRolesOnAdminRoutes(...QUESTION_BANK_STAFF_ROLES)
  @ApiOperation({
    summary: 'Update an existing question',
    description:
      'Admin + đội chuyên môn của khoá sửa mọi câu; gia sư và Trưởng ban Đào tạo chỉ sửa câu mình là tác giả (sửa được cả khi câu đang nằm trong tiết / đã có lượt làm — lượt cũ giữ snapshot).',
  })
  @ApiForbiddenResponse({
    description:
      'Không ghi được ngân hàng của khoá, hoặc gia sư / Trưởng ban sửa câu không phải của mình.',
  })
  @ApiParam({ name: 'id', description: 'Question ID' })
  @ApiBody({ type: UpdateQuestionDto })
  @ApiOkResponse({ description: 'Updated question.' })
  @ApiBadRequestResponse({ description: 'Validation error' })
  @ApiNotFoundResponse({ description: 'Question not found' })
  async update(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateQuestionDto,
  ) {
    return this.service.update(id, dto, {
      userId: user.id,
      userEmail: user.email,
      roleType: user.roleType,
    });
  }

  @Delete(':id')
  @Roles(UserRole.admin)
  // 24/12/2026: gia sư / Trưởng ban Đào tạo xoá được câu mình là tác giả (service kiểm tra).
  @AllowStaffRolesOnAdminRoutes(...QUESTION_BANK_STAFF_ROLES)
  @ApiOperation({
    summary: 'Soft‑delete a question',
    description:
      'Admin + đội chuyên môn của khoá xoá mọi câu; gia sư (lớp đang dạy thuộc khoá) và Trưởng ban Đào tạo (khoá có lớp) chỉ xoá câu mình là tác giả (`createdByStaffId`). Câu lẻ đang nằm trong tiết → 409.',
  })
  @ApiForbiddenResponse({
    description:
      'Không ghi được ngân hàng của khoá, hoặc gia sư / Trưởng ban xoá câu không phải của mình.',
  })
  @ApiParam({ name: 'id', description: 'Question ID' })
  @ApiOkResponse({ description: 'Deleted question.' })
  @ApiConflictResponse({ description: 'Question is used by practice lessons' })
  @ApiNotFoundResponse({ description: 'Question not found' })
  async delete(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.delete(id, {
      userId: user.id,
      userEmail: user.email,
      roleType: user.roleType,
    });
  }
}
