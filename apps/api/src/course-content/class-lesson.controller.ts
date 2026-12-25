import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from 'generated/enums';
import { AllowStaffRolesOnAdminRoutes } from 'src/auth/decorators/allow-staff-roles-on-admin.decorator';
import {
  CurrentUser,
  type JwtPayload,
} from 'src/auth/decorators/current-user.decorator';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { ParseClassIdPipe } from 'src/common/pipes/parse-entity-id.pipe';
import {
  LessonCreateDto,
  LessonUpdateDto,
  LessonResponseDto,
} from 'src/dtos/course-content.dto';
import type { ProtectedVideoPlaybackDto } from 'src/dtos/protected-video.dto';
import { CourseLessonService } from './course-lesson.service';
import { CLASS_CONTENT_STAFF_ROLES } from './course-tree-roles';
import { ClassContentService } from './class-content.service';

/**
 * 24/12/2026: đọc = phạm vi xem nội dung lớp (Admin, gia sư active, Quản lý
 * lớp, Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH); ghi = phạm vi quản lý
 * (bỏ Trưởng phòng). Ngoài phạm vi xem → 404. Tiết phải thuộc nội dung của
 * lớp trên URL; sửa / xoá chỉ tiết riêng cũ của lớp (tiết khoá → sửa trong khoá).
 */
const OUT_OF_SCOPE_404 =
  'Ngoài phạm vi xem nội dung lớp (vd gia sư lớp khác) hoặc lớp không tồn tại.';
const LESSON_NOT_IN_CLASS_404 = `Tiết không tồn tại hoặc không thuộc nội dung lớp này. ${OUT_OF_SCOPE_404}`;
const VIEW_ROLE_403 =
  'Staff: role không nằm trong allowlist route (Kế toán, CSKH…).';
const MANAGE_403 =
  'Thiếu quyền: Trưởng phòng Sale & CSKH chỉ xem nội dung lớp; role ngoài allowlist route (Kế toán, CSKH…).';
const WRITE_LESSON_403 = `Tiết thuộc khoá — sửa trong khoá, không sửa từ lớp. ${MANAGE_403}`;

@Controller('class/:classId/lessons')
@ApiTags('class-lessons')
@ApiCookieAuth('access_token')
export class ClassLessonController {
  constructor(
    private readonly topicService: CourseLessonService,
    private readonly classContentService: ClassContentService,
  ) {}

  @Post()
  @Roles(UserRole.admin)
  @AllowStaffRolesOnAdminRoutes(...CLASS_CONTENT_STAFF_ROLES)
  @ApiOperation({ summary: 'Tạo chuyên đề mới cho lớp (legacy)' })
  @ApiParam({ name: 'classId', description: 'ID lớp học' })
  @ApiBody({ type: LessonCreateDto })
  @ApiResponse({
    status: 201,
    description: 'Chuyên đề đã được tạo.',
    type: Object,
  })
  @ApiResponse({
    status: 400,
    description: 'Tiết riêng của lớp đã bỏ — luôn 400 (tạo tiết trong khoá).',
  })
  @ApiResponse({ status: 403, description: MANAGE_403 })
  @ApiResponse({ status: 404, description: OUT_OF_SCOPE_404 })
  async createLesson(
    @CurrentUser() user: JwtPayload,
    @Param('classId', new ParseClassIdPipe()) classId: string,
    @Body() dto: LessonCreateDto,
  ): Promise<LessonResponseDto> {
    return this.topicService.createLesson(
      { ...dto, classId },
      { userId: user.id, userEmail: user.email, roleType: user.roleType },
    );
  }

  @Patch(':lessonId')
  @Roles(UserRole.admin)
  @AllowStaffRolesOnAdminRoutes(...CLASS_CONTENT_STAFF_ROLES)
  @ApiOperation({ summary: 'Cập nhật chuyên đề (legacy)' })
  @ApiParam({ name: 'classId', description: 'ID lớp học' })
  @ApiParam({ name: 'lessonId', description: 'ID chuyên đề' })
  @ApiBody({ type: LessonUpdateDto })
  @ApiResponse({
    status: 200,
    description: 'Chuyên đề đã được cập nhật.',
    type: Object,
  })
  @ApiResponse({
    status: 400,
    description: 'Tiết đã lưu trữ (chỉ đọc).',
  })
  @ApiResponse({ status: 403, description: WRITE_LESSON_403 })
  @ApiResponse({ status: 404, description: LESSON_NOT_IN_CLASS_404 })
  async updateLesson(
    @CurrentUser() user: JwtPayload,
    @Param('classId', new ParseClassIdPipe()) classId: string,
    @Param('lessonId') lessonId: string,
    @Body() dto: LessonUpdateDto,
  ): Promise<LessonResponseDto> {
    return this.topicService.updateClassLesson(classId, lessonId, dto, {
      userId: user.id,
      userEmail: user.email,
      roleType: user.roleType,
    });
  }

  @Delete(':lessonId')
  @Roles(UserRole.admin)
  @AllowStaffRolesOnAdminRoutes(...CLASS_CONTENT_STAFF_ROLES)
  @ApiOperation({ summary: 'Xóa chuyên đề (legacy)' })
  @ApiParam({ name: 'classId', description: 'ID lớp học' })
  @ApiParam({ name: 'lessonId', description: 'ID chuyên đề' })
  @ApiResponse({ status: 200, description: 'Chuyên đề đã được xóa.' })
  @ApiResponse({ status: 403, description: WRITE_LESSON_403 })
  @ApiResponse({ status: 404, description: LESSON_NOT_IN_CLASS_404 })
  @ApiResponse({
    status: 409,
    description: 'Chuyên đề đang được N lớp sử dụng (kể cả nội dung đã ẩn).',
  })
  async deleteLesson(
    @CurrentUser() user: JwtPayload,
    @Param('classId', new ParseClassIdPipe()) classId: string,
    @Param('lessonId') lessonId: string,
  ): Promise<void> {
    return this.topicService.deleteClassLesson(classId, lessonId, {
      userId: user.id,
      userEmail: user.email,
      roleType: user.roleType,
    });
  }

  @Get()
  @Roles(UserRole.admin, UserRole.student)
  @AllowStaffRolesOnAdminRoutes(...CLASS_CONTENT_STAFF_ROLES)
  @ApiOperation({ summary: 'Lấy danh sách chuyên đề của lớp (legacy)' })
  @ApiParam({ name: 'classId', description: 'ID lớp học' })
  @ApiQuery({ name: 'page', required: false, description: 'Trang hiện tại' })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Số lượng mỗi trang',
  })
  @ApiResponse({ status: 200, description: 'Danh sách chuyên đề.' })
  @ApiResponse({
    status: 403,
    description: `Học sinh không học lớp / lớp hết hạn. ${VIEW_ROLE_403}`,
  })
  @ApiResponse({ status: 404, description: OUT_OF_SCOPE_404 })
  async getTopics(
    @CurrentUser() user: JwtPayload,
    @Param('classId', new ParseClassIdPipe()) classId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = parseInt(page || '1', 10);
    const limitNum = parseInt(limit || '20', 10);

    if (user.roleType === UserRole.student) {
      const studentId = await this.topicService.findStudentIdByUserId(user.id);
      if (!studentId) {
        return { data: [], total: 0, page: pageNum, limit: limitNum };
      }
      return this.topicService.getLessonsForStudent(
        classId,
        studentId,
        pageNum,
        limitNum,
      );
    }
    await this.topicService.assertStaffCanReadClassLessons(classId, {
      userId: user.id,
      userEmail: user.email,
      roleType: user.roleType,
    });
    return this.topicService.getLessonsByClassId(classId, pageNum, limitNum);
  }

  @Get(':lessonId')
  @Roles(UserRole.admin, UserRole.student)
  @AllowStaffRolesOnAdminRoutes(...CLASS_CONTENT_STAFF_ROLES)
  @ApiOperation({ summary: 'Lấy chi tiết 1 chuyên đề (legacy)' })
  @ApiParam({ name: 'classId', description: 'ID lớp học' })
  @ApiParam({ name: 'lessonId', description: 'ID chuyên đề' })
  @ApiResponse({
    status: 200,
    description: 'Chi tiết chuyên đề.',
    type: Object,
  })
  @ApiResponse({ status: 404, description: LESSON_NOT_IN_CLASS_404 })
  @ApiResponse({
    status: 403,
    description: `Học sinh: chưa tới thời điểm mở bài (lần giao luyện tập). ${VIEW_ROLE_403}`,
  })
  async getTopic(
    @CurrentUser() user: JwtPayload,
    @Param('classId', new ParseClassIdPipe()) classId: string,
    @Param('lessonId') lessonId: string,
  ): Promise<LessonResponseDto> {
    if (user.roleType === UserRole.student) {
      const studentId = await this.topicService.findStudentIdByUserId(user.id);
      if (!studentId) {
        throw new NotFoundException('Student profile not found');
      }
      return this.classContentService.getLessonForStudent(
        lessonId,
        studentId,
        classId,
      );
    }
    return this.topicService.getClassLesson(classId, lessonId, {
      userId: user.id,
      userEmail: user.email,
      roleType: user.roleType,
    });
  }

  @Get(':lessonId/playback')
  @Roles(UserRole.student)
  @ApiOperation({
    summary: 'Link phát video tiết lý thuyết (Video bảo vệ)',
    description:
      'Ký Playback Token UniVideo (TTL 4 giờ) khi video đã sẵn sàng. Không trả link YouTube. Gặp 403 khi phát → gọi lại endpoint này để lấy link mới.',
  })
  @ApiParam({ name: 'classId', description: 'ID lớp học' })
  @ApiParam({ name: 'lessonId', description: 'ID tiết học' })
  @ApiResponse({
    status: 200,
    description:
      "{ state: 'ready', masterUrl, expiresAt } | { state: 'processing', stage: 'queued'|'downloading'|'transcoding'|'uploading', progress, queuePosition, queueTotal } | { state: 'failed' } | { state: 'unavailable' } | { state: 'none' }",
  })
  @ApiResponse({
    status: 403,
    description: 'Không học lớp này, lớp hết hạn hoặc chưa tới giờ mở bài.',
  })
  @ApiResponse({ status: 404, description: 'Tiết học không có trong lớp.' })
  async getLessonPlayback(
    @CurrentUser() user: JwtPayload,
    @Param('classId', new ParseClassIdPipe()) classId: string,
    @Param('lessonId') lessonId: string,
  ): Promise<ProtectedVideoPlaybackDto> {
    const studentId = await this.topicService.findStudentIdByUserId(user.id);
    if (!studentId) {
      throw new NotFoundException('Student profile not found');
    }
    return this.classContentService.getLessonVideoPlaybackForStudent(
      classId,
      lessonId,
      studentId,
    );
  }

  @Post('reorder')
  @Roles(UserRole.admin)
  @AllowStaffRolesOnAdminRoutes(...CLASS_CONTENT_STAFF_ROLES)
  @ApiOperation({ summary: 'Sắp xếp lại thứ tự chuyên đề (legacy)' })
  @ApiParam({ name: 'classId', description: 'ID lớp học' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: { lessonIds: { type: 'array', items: { type: 'string' } } },
    },
  })
  @ApiResponse({ status: 200, description: 'Đã sắp xếp lại.' })
  @ApiResponse({ status: 403, description: MANAGE_403 })
  @ApiResponse({ status: 404, description: OUT_OF_SCOPE_404 })
  async reorderLessons(
    @CurrentUser() user: JwtPayload,
    @Param('classId', new ParseClassIdPipe()) classId: string,
    @Body('lessonIds') lessonIds: string[],
  ): Promise<void> {
    return this.topicService.reorderLessons(
      lessonIds,
      { classId },
      { userId: user.id, userEmail: user.email, roleType: user.roleType },
    );
  }
}
