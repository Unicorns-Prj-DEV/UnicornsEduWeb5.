import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { StaffRole, UserRole } from 'generated/enums';
import { AllowStaffRolesOnAdminRoutes } from 'src/auth/decorators/allow-staff-roles-on-admin.decorator';
import {
  CurrentUser,
  type JwtPayload,
} from 'src/auth/decorators/current-user.decorator';
import { Roles } from 'src/auth/decorators/roles.decorator';
import type {
  ProtectedVideoRetryDto,
  ProtectedVideoStatusDto,
} from 'src/dtos/protected-video.dto';
import {
  PROTECTED_VIDEO_SOURCE_REQUIRED_MESSAGE,
  ProtectedVideoAccessService,
  type ProtectedVideoSyncSource,
} from './protected-video-access.service';
import { ProtectedVideoService } from './protected-video.service';

/**
 * Role vào được route (24/12/2026). Quyền thật xét theo tiết / buổi ở
 * `ProtectedVideoAccessService`: tiết của khoá — đội chuyên môn khoá (Ban Chuyên môn,
 * Trưởng ban Chuyên môn được gán); tiết riêng của lớp — gia sư lớp, Quản lý lớp
 * (Ban Đào tạo), Trưởng ban Đào tạo; recording buổi — gia sư dạy buổi, Quản lý lớp.
 */
const PROTECTED_VIDEO_SYNC_STAFF_ROLES = [
  StaffRole.teacher,
  StaffRole.training,
  StaffRole.training_head,
  StaffRole.lesson_plan,
  StaffRole.lesson_plan_head,
] as const;

function parseSyncSource(
  lessonId: unknown,
  sessionId: unknown,
): ProtectedVideoSyncSource {
  const lesson = typeof lessonId === 'string' ? lessonId.trim() : '';
  const session = typeof sessionId === 'string' ? sessionId.trim() : '';
  if (lesson && !session) return { kind: 'lesson', lessonId: lesson };
  if (session && !lesson) return { kind: 'session', sessionId: session };
  throw new BadRequestException(PROTECTED_VIDEO_SOURCE_REQUIRED_MESSAGE);
}

const SYNC_SCOPE_DESCRIPTION =
  'Chỉ người lưu được link ở tiết / buổi đó: tiết của khoá — Admin + đội chuyên môn của khoá; tiết riêng của lớp — Admin, gia sư lớp, Quản lý lớp, Trưởng ban Đào tạo; recording buổi — Admin, gia sư dạy buổi, Quản lý lớp (khoá phải bật «Ghi hình buổi học»).';

/** Badge trạng thái + «Thử lại» ở chỗ staff nhập link video (tiết lý thuyết, recording buổi). */
@Controller('protected-videos')
@ApiTags('protected-videos')
@ApiCookieAuth('access_token')
export class ProtectedVideoController {
  constructor(
    private readonly protectedVideos: ProtectedVideoService,
    private readonly access: ProtectedVideoAccessService,
  ) {}

  @Get('status')
  @Roles(UserRole.admin)
  @AllowStaffRolesOnAdminRoutes(...PROTECTED_VIDEO_SYNC_STAFF_ROLES)
  @ApiOperation({
    summary: 'Trạng thái Đồng bộ video của link đang lưu ở một tiết / buổi',
    description: SYNC_SCOPE_DESCRIPTION,
  })
  @ApiQuery({ name: 'url', description: 'Link YouTube đã lưu ở tiết/buổi' })
  @ApiQuery({
    name: 'lessonId',
    required: false,
    description: 'Tiết đang giữ link (đúng một trong lessonId / sessionId).',
  })
  @ApiQuery({
    name: 'sessionId',
    required: false,
    description:
      'Buổi đang giữ recording (đúng một trong lessonId / sessionId).',
  })
  @ApiResponse({
    status: 200,
    description:
      'Trạng thái (pending/queued/…/ready/failed); null nếu không phải link YouTube.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Thiếu / thừa lessonId-sessionId; link không phải link đang lưu ở tiết/buổi; khoá tắt «Ghi hình buổi học».',
  })
  @ApiResponse({
    status: 403,
    description:
      'Xem được tiết/buổi nhưng không lưu được link (vd. gia sư với tiết của khoá, Trưởng ban Đào tạo với recording), hoặc gia sư đã nghỉ dạy lớp — «Bạn đã nghỉ dạy lớp này…» (25/12/2026).',
  })
  @ApiResponse({
    status: 404,
    description: 'Tiết/buổi không tồn tại hoặc ngoài phạm vi xem.',
  })
  async getStatus(
    @CurrentUser() user: JwtPayload,
    @Query('url') url = '',
    @Query('lessonId') lessonId?: string,
    @Query('sessionId') sessionId?: string,
  ): Promise<ProtectedVideoStatusDto | null> {
    const youtubeId = await this.access.assertCanSyncLink(
      { userId: user.id, roleType: user.roleType },
      parseSyncSource(lessonId, sessionId),
      url,
    );
    if (!youtubeId) return null;
    return this.protectedVideos.getStatus(url);
  }

  @Post('retry')
  @Roles(UserRole.admin)
  @AllowStaffRolesOnAdminRoutes(...PROTECTED_VIDEO_SYNC_STAFF_ROLES)
  @ApiOperation({
    summary: 'Gửi lại link đang lưu ở một tiết / buổi sang UNIOJ (Thử lại)',
    description: SYNC_SCOPE_DESCRIPTION,
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['url'],
      properties: {
        url: { type: 'string' },
        lessonId: { type: 'string' },
        sessionId: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description:
      'Trạng thái sau khi gửi lại; null nếu không phải link YouTube.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Thiếu / thừa lessonId-sessionId; link không phải link đang lưu ở tiết/buổi; khoá tắt «Ghi hình buổi học».',
  })
  @ApiResponse({
    status: 403,
    description:
      'Xem được tiết/buổi nhưng không lưu được link, hoặc gia sư đã nghỉ dạy lớp — «Bạn đã nghỉ dạy lớp này…» (25/12/2026).',
  })
  @ApiResponse({
    status: 404,
    description: 'Tiết/buổi không tồn tại hoặc ngoài phạm vi xem.',
  })
  async retry(
    @CurrentUser() user: JwtPayload,
    @Body() body: ProtectedVideoRetryDto,
  ): Promise<ProtectedVideoStatusDto | null> {
    const url = typeof body?.url === 'string' ? body.url : '';
    const youtubeId = await this.access.assertCanSyncLink(
      { userId: user.id, roleType: user.roleType },
      parseSyncSource(body?.lessonId, body?.sessionId),
      url,
    );
    if (!youtubeId) return null;
    return this.protectedVideos.retry(url);
  }
}
