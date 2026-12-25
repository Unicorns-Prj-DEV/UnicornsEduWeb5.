import { Controller, ForbiddenException, Get, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from 'generated/enums';
import {
  CurrentUser,
  type JwtPayload,
} from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  CalendarService,
  type CalendarScope,
  type PaginatedResponse,
} from './calendar.service';
import { PaginationQueryDto } from '../dtos/pagination.dto';
import {
  ClassScheduleEventDto,
  ClassScheduleFilterDto,
} from '../dtos/class-schedule.dto';
import {
  StaffOperationsAccessService,
  type StaffCalendarScope,
} from '../staff-ops/staff-operations-access.service';

interface ClassItem {
  id: string;
  name: string;
}

interface TeacherItem {
  id: string;
  name: string;
}

interface StudentItem {
  id: string;
  fullName: string;
}

/**
 * 24/12/2026 — Trang Lịch hợp quyền (CONTEXT «Trang Lịch»): lớp mình dạy ∪
 * lớp mình quản lý; Trưởng ban Đào tạo / Admin → mọi lớp. Học sinh chỉ hiện
 * với gia sư (lịch thi của học sinh lớp mình dạy) và Admin; Ban Đào tạo (kể
 * cả Trưởng ban) không thấy học sinh.
 */
export function toCalendarScope(actorScope: StaffCalendarScope): CalendarScope {
  if (actorScope.isAdmin) {
    return {};
  }

  return {
    ...(actorScope.seesAllClasses ? { allClasses: true } : {}),
    ...(actorScope.teacherStaffId
      ? { teacherId: actorScope.teacherStaffId }
      : {}),
    ...(actorScope.trainingManagerStaffId && !actorScope.seesAllClasses
      ? { trainingManagerStaffId: actorScope.trainingManagerStaffId }
      : {}),
    redactStudentFields: true,
  };
}

/**
 * Lọc theo học sinh là việc của gia sư: chỉ trong lớp mình dạy. Ban Đào tạo
 * (kể cả Trưởng ban) không xem học sinh trên trang Lịch → `403`.
 */
export function toCalendarStudentFilterScope(
  actorScope: StaffCalendarScope,
): CalendarScope {
  if (actorScope.isAdmin) {
    return {};
  }

  if (!actorScope.teacherStaffId) {
    throw new ForbiddenException(
      'Ban Đào tạo không xem thông tin học sinh trên trang Lịch nên không lọc được theo học sinh.',
    );
  }

  return { teacherId: actorScope.teacherStaffId, redactStudentFields: true };
}

@Controller('calendar')
@ApiTags('calendar')
@ApiCookieAuth('access_token')
@Roles(UserRole.admin, UserRole.staff)
export class CalendarController {
  constructor(
    private readonly calendarService: CalendarService,
    private readonly staffOperationsAccess: StaffOperationsAccessService,
  ) {}

  private async resolveCalendarActorScope(
    user: JwtPayload,
  ): Promise<StaffCalendarScope> {
    const actor = await this.staffOperationsAccess.resolveCalendarActor(
      user.id,
      user.roleType,
    );
    return actor.calendarScope;
  }

  @Get('classes')
  @ApiOperation({ summary: 'Lấy danh sách lớp học (cho dropdown filter)' })
  @ApiQuery({
    name: 'page',
    description: 'Số trang',
    required: false,
    type: Number,
  })
  @ApiQuery({
    name: 'limit',
    description: 'Số item mỗi trang',
    required: false,
    type: Number,
  })
  @ApiQuery({
    name: 'search',
    description: 'Tìm lớp theo tên (contains, không phân biệt hoa thường)',
    required: false,
    type: String,
  })
  @ApiResponse({
    status: 200,
    description: 'Danh sách lớp học',
    schema: {
      type: 'object',
      properties: {
        data: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', example: 'uuid' },
              name: { type: 'string', example: 'Lớp Toán 10A' },
            },
          },
        },
        total: { type: 'number', example: 10 },
        page: { type: 'number', example: 1 },
        limit: { type: 'number', example: 50 },
      },
    },
  })
  @ApiResponse({
    status: 403,
    description:
      'Không có trang Lịch (chỉ gia sư, Ban Đào tạo, Admin). Phạm vi: lớp mình dạy ∪ lớp mình quản lý; Trưởng ban Đào tạo / Admin mọi lớp.',
  })
  async getClasses(
    @CurrentUser() user: JwtPayload,
    @Query() pagination: PaginationQueryDto,
    @Query('search') search?: string,
  ): Promise<PaginatedResponse<ClassItem>> {
    const { page, limit } = pagination;
    const scope = toCalendarScope(await this.resolveCalendarActorScope(user));

    return this.calendarService.getClasses(page, limit, search, scope);
  }

  @Get('teachers')
  @ApiOperation({ summary: 'Lấy danh sách giáo viên (cho dropdown filter)' })
  @ApiQuery({
    name: 'page',
    description: 'Số trang',
    required: false,
    type: Number,
  })
  @ApiQuery({
    name: 'limit',
    description: 'Số item mỗi trang',
    required: false,
    type: Number,
  })
  @ApiQuery({
    name: 'search',
    description: 'Tìm giáo viên theo tên, email hoặc account handle',
    required: false,
    type: String,
  })
  @ApiResponse({
    status: 200,
    description: 'Danh sách giáo viên',
    schema: {
      type: 'object',
      properties: {
        data: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', example: 'uuid' },
              name: { type: 'string', example: 'Nguyễn Văn An' },
            },
          },
        },
        total: { type: 'number', example: 10 },
        page: { type: 'number', example: 1 },
        limit: { type: 'number', example: 50 },
      },
    },
  })
  @ApiResponse({
    status: 403,
    description:
      'Không có trang Lịch (chỉ gia sư, Ban Đào tạo, Admin). Ngoài Admin / Trưởng ban Đào tạo chỉ trả gia sư của lớp trong phạm vi Lịch.',
  })
  async getTeachers(
    @CurrentUser() user: JwtPayload,
    @Query() pagination: PaginationQueryDto,
    @Query('search') search?: string,
  ): Promise<PaginatedResponse<TeacherItem>> {
    const { page, limit } = pagination;
    const scope = toCalendarScope(await this.resolveCalendarActorScope(user));
    return this.calendarService.getTeachers(page, limit, search, scope);
  }

  @Get('students')
  @ApiOperation({ summary: 'Lấy danh sách học sinh (cho dropdown filter)' })
  @ApiQuery({
    name: 'page',
    description: 'Số trang',
    required: false,
    type: Number,
  })
  @ApiQuery({
    name: 'limit',
    description: 'Số item mỗi trang',
    required: false,
    type: Number,
  })
  @ApiQuery({
    name: 'search',
    description: 'Tìm học sinh theo tên',
    required: false,
    type: String,
  })
  @ApiResponse({
    status: 200,
    description: 'Danh sách học sinh',
    schema: {
      type: 'object',
      properties: {
        data: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', example: 'uuid' },
              fullName: { type: 'string', example: 'Nguyễn Minh Anh' },
            },
          },
        },
        total: { type: 'number', example: 10 },
        page: { type: 'number', example: 1 },
        limit: { type: 'number', example: 50 },
      },
    },
  })
  @ApiResponse({
    status: 403,
    description:
      'Không có trang Lịch, hoặc không mang role gia sư (Ban Đào tạo kể cả Trưởng ban không xem học sinh trên Lịch). Gia sư chỉ thấy học sinh lớp mình dạy.',
  })
  async getStudentsForFilter(
    @CurrentUser() user: JwtPayload,
    @Query() pagination: PaginationQueryDto,
    @Query('search') search?: string,
  ): Promise<PaginatedResponse<StudentItem>> {
    const { page, limit } = pagination;
    const scope = toCalendarStudentFilterScope(
      await this.resolveCalendarActorScope(user),
    );

    return this.calendarService.getStudentsForCalendar(
      page,
      limit,
      search,
      scope.teacherId,
    );
  }

  @Get('staff/events')
  @ApiOperation({
    summary:
      'Trang Lịch: lớp mình dạy ∪ lớp mình quản lý (Trưởng ban Đào tạo / Admin: mọi lớp)',
    description:
      'Lớp chỉ dạy → slot / buổi bù của chính mình; lớp mình quản lý hoặc Trưởng ban → mọi slot. Thông tin học sinh chỉ hiện trên lịch thi của học sinh lớp mình dạy (Admin thấy hết); Ban Đào tạo không thấy học sinh. Lọc `studentId` chỉ cho gia sư (trong lớp mình dạy) và Admin.',
  })
  @ApiQuery({
    name: 'startDate',
    description: 'Ngày bắt đầu (YYYY-MM-DD)',
    required: true,
    example: '2026-04-01',
  })
  @ApiQuery({
    name: 'endDate',
    description: 'Ngày kết thúc (YYYY-MM-DD)',
    required: true,
    example: '2026-04-30',
  })
  @ApiQuery({
    name: 'classId',
    description: 'Lọc theo class ID (UNICL-xxxxxxxxxx)',
    required: false,
    type: String,
    example: 'UNICL-b2c3d4e5f6',
  })
  @ApiResponse({
    status: 403,
    description:
      'Không có trang Lịch (Trưởng phòng Sale & CSKH, kế toán, role khác), hoặc Ban Đào tạo lọc theo học sinh.',
  })
  @ApiResponse({
    status: 200,
    description: 'Danh sách sự kiện trang Lịch',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        data: {
          type: 'array',
          items: { $ref: '#/components/schemas/ClassScheduleEventDto' },
        },
        total: { type: 'number', example: 8 },
      },
    },
  })
  async getStaffEvents(
    @CurrentUser() user: JwtPayload,
    @Query() filters: ClassScheduleFilterDto,
  ): Promise<{
    success: boolean;
    data: ClassScheduleEventDto[];
    total: number;
  }> {
    const actorScope = await this.resolveCalendarActorScope(user);
    const scope = filters.studentId
      ? toCalendarStudentFilterScope(actorScope)
      : toCalendarScope(actorScope);

    return this.calendarService.getStaffScheduleEvents(filters, scope);
  }
}
