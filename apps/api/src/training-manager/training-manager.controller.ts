import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { PaymentStatus, UserRole } from 'generated/enums';
import {
  CurrentUser,
  type JwtPayload,
} from 'src/auth/decorators/current-user.decorator';
import { Roles } from 'src/auth/decorators/roles.decorator';
import {
  ParseClassIdPipe,
  ParseStaffIdPipe,
} from 'src/common/pipes/parse-entity-id.pipe';
import type {
  TrainingManagerBulkPaymentStatusUpdateDto,
  TrainingManagerBulkPaymentStatusUpdateResultDto,
  TrainingManagerManagedClassListDto,
  TrainingManagerSessionAllowanceDto,
  TrainingManagerStaffOptionDto,
  UpdateClassTrainingManagerDto,
  UpdateTrainingManagerSessionRateDto,
} from 'src/dtos/training-manager.dto';
import { TrainingManagerService } from './training-manager.service';

@ApiTags('training-manager')
@Controller()
@ApiCookieAuth('access_token')
@Roles(UserRole.staff, UserRole.admin)
export class TrainingManagerController {
  constructor(
    private readonly trainingManagerService: TrainingManagerService,
  ) {}

  // Không đặt dưới `/staff/*`: `GET /staff/:id` (StaffModule, chỉ Admin) đăng
  // ký trước và nuốt path cũ `/staff/training-manager-options` → Admin 400,
  // Trưởng ban Đào tạo 403, dropdown Quản lý lớp không bao giờ có danh sách.
  @Get('training-manager/options')
  @ApiOperation({
    summary: 'Search active training staff for class manager assignment',
    description:
      'Nhân sự đang hoạt động có thể gán làm Quản lý lớp: Ban Đào Tạo (`training` / `training_head`) và Trưởng phòng Sale & CSKH (`sale_customer_care_head`, 12/2026). Trước đây là `GET /staff/training-manager-options` (bị `GET /staff/:id` che).',
  })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({
    status: 200,
    description:
      'Danh sách `{ id, fullName }` cho dropdown Quản lý lớp (không trả role / trạng thái).',
  })
  @ApiResponse({
    status: 403,
    description:
      'Chỉ Admin, Trưởng ban Đào tạo và Trưởng phòng Sale & CSKH (người được giao / gỡ Quản lý lớp) xem danh sách này (12/2026).',
  })
  async searchTrainingManagerOptions(
    @CurrentUser() user: JwtPayload,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ): Promise<TrainingManagerStaffOptionDto[]> {
    const parsedLimit = limit ? parseInt(limit, 10) : undefined;
    return this.trainingManagerService.searchTrainingManagerOptions(
      { userId: user.id, roleType: user.roleType },
      {
        search,
        limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
      },
    );
  }

  @Patch('class/:id/training-manager')
  @ApiOperation({
    summary: 'Assign class training manager and rate percent',
    description:
      'Giao / gỡ Quản lý lớp và sửa % trợ cấp quản lý mức lớp: Admin, Trưởng ban Đào tạo và Trưởng phòng Sale & CSKH trên mọi lớp (#277, nới 12/2026). Hai role trưởng được gán chính mình làm Quản lý lớp và tự nhập % của mình. Người được gán chưa thuộc Ban Đào Tạo (gia sư / Trưởng phòng Sale & CSKH) được cấp thêm role `training`. Lớp có Quản lý lớp thì % phải > 0 — gán quản lý với % trống → 400.',
  })
  @ApiParam({ name: 'id', description: 'Class ID' })
  @ApiBody({ description: 'Training manager assignment payload' })
  @ApiResponse({ status: 200, description: 'Updated class training manager.' })
  @ApiResponse({
    status: 400,
    description: 'Lớp có Quản lý lớp nhưng % trợ cấp quản lý lớp trống / ≤ 0.',
  })
  @ApiResponse({
    status: 403,
    description:
      'Không phải Admin / Trưởng ban Đào tạo / Trưởng phòng Sale & CSKH.',
  })
  async updateClassTrainingManager(
    @CurrentUser() user: JwtPayload,
    @Param('id', new ParseClassIdPipe()) classId: string,
    @Body() body: UpdateClassTrainingManagerDto,
  ) {
    return this.trainingManagerService.updateClassTrainingManager(
      classId,
      body,
      {
        userId: user.id,
        userEmail: user.email,
        roleType: user.roleType,
      },
    );
  }

  @Get('training-manager/staff/:staffId/managed-classes')
  @ApiOperation({
    summary: 'List classes managed by training staff with totals',
  })
  @ApiParam({ name: 'staffId', description: 'Training staff ID' })
  @ApiQuery({ name: 'month', required: true, type: String })
  @ApiResponse({ status: 200, description: 'Managed class list with summary.' })
  async getManagedClasses(
    @CurrentUser() user: JwtPayload,
    @Param('staffId', new ParseStaffIdPipe()) staffId: string,
    @Query('month') month: string,
  ): Promise<TrainingManagerManagedClassListDto> {
    return this.trainingManagerService.getManagedClassesByStaffId(
      user.id,
      user.roleType,
      staffId,
      month,
    );
  }

  @Get('training-manager/staff/:staffId/classes/:classId/session-allowances')
  @ApiOperation({
    summary: 'List training manager session allowances for one managed class',
  })
  @ApiParam({ name: 'staffId', description: 'Training staff ID' })
  @ApiParam({ name: 'classId', description: 'Class ID' })
  @ApiQuery({ name: 'month', required: true, type: String })
  @ApiResponse({
    status: 200,
    description: 'Session-level training manager allowances in month.',
  })
  async getSessionAllowancesByClass(
    @CurrentUser() user: JwtPayload,
    @Param('staffId', new ParseStaffIdPipe()) staffId: string,
    @Param('classId', new ParseClassIdPipe()) classId: string,
    @Query('month') month: string,
  ): Promise<TrainingManagerSessionAllowanceDto[]> {
    return this.trainingManagerService.getSessionAllowancesByClass(
      user.id,
      user.roleType,
      staffId,
      classId,
      month,
    );
  }

  @Patch('training-manager/staff/:staffId/sessions/:sessionId/rate')
  @ApiOperation({
    summary: 'Adjust training manager rate percent of one unpaid session',
    description:
      'Chỉ Admin (24/12/2026 — thu lại quyền Trưởng ban Đào tạo mở ngày 09/12). % mức lớp vẫn sửa qua `PATCH /class/:id/training-manager` (Admin, Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH).',
  })
  @ApiParam({ name: 'staffId', description: 'Training staff ID' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiBody({ description: '{ trainingManagerRatePercent } (0 < % ≤ 100)' })
  @ApiResponse({
    status: 200,
    description: 'Session allowance recomputed with the new rate.',
  })
  @ApiResponse({ status: 400, description: 'Invalid rate or session paid.' })
  @ApiResponse({
    status: 403,
    description:
      'Không phải Admin → «Chỉ Admin được sửa % trợ cấp quản lý lớp trên từng buổi.» (kể cả Trưởng ban Đào tạo, Kế toán chi).',
  })
  async updateSessionRatePercent(
    @CurrentUser() user: JwtPayload,
    @Param('staffId', new ParseStaffIdPipe()) staffId: string,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
    @Body() body: UpdateTrainingManagerSessionRateDto,
  ): Promise<TrainingManagerSessionAllowanceDto> {
    return this.trainingManagerService.updateSessionRatePercent(
      { userId: user.id, userEmail: user.email, roleType: user.roleType },
      staffId,
      sessionId,
      body?.trainingManagerRatePercent,
    );
  }

  @Patch('training-manager/staff/:staffId/payment-status/bulk')
  @ApiOperation({
    summary: 'Bulk update training manager session payment status',
  })
  @ApiParam({ name: 'staffId', description: 'Training staff ID' })
  @ApiBody({ description: 'Session ids and payment status' })
  @ApiResponse({ status: 200, description: 'Bulk update result.' })
  async bulkUpdatePaymentStatus(
    @CurrentUser() user: JwtPayload,
    @Param('staffId', new ParseStaffIdPipe()) staffId: string,
    @Body() body: TrainingManagerBulkPaymentStatusUpdateDto,
  ): Promise<TrainingManagerBulkPaymentStatusUpdateResultDto> {
    return this.trainingManagerService.bulkUpdatePaymentStatus(
      user.id,
      user.roleType,
      staffId,
      body.sessionIds,
      body.paymentStatus,
    );
  }
}
