import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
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
import { ParseStaffIdPipe } from 'src/common/pipes/parse-entity-id.pipe';
import {
  type UniojMentorLinkView,
  UniojMentorSyncService,
} from './unioj-mentor-sync.service';

/** Body `POST …/link`. */
export interface UniojMentorLinkRequestBody {
  username: string;
}

const LINK_BODY_SCHEMA = {
  schema: {
    type: 'object',
    required: ['username'],
    properties: {
      username: {
        type: 'string',
        example: 'thay.nam',
        description: 'Tên đăng nhập trên OJ (không phân biệt hoa thường).',
      },
    },
  },
};

const VIEW_DESCRIPTION =
  '`{ enabled, staffId, eligible, link: null | { username, status: pending|linked|declined|cancelled, roleActive, organizationIds, requestedAt, decidedAt, checkedAt }, stale, confirmUrl: string | null }`. `confirmUrl` = trang xác nhận trên OJ (UNIOJ `confirm_url`, chỉ `https:`). GET thấy `linked` + còn role trong khi nhân sự không còn là gia sư hoạt động → ghi lệnh gỡ role (lưới an toàn).';

@ApiTags('unioj-mentor-sync')
@Controller('unioj-mentor-sync')
@ApiCookieAuth('access_token')
export class UniojMentorSyncController {
  constructor(private readonly sync: UniojMentorSyncService) {}

  @Get('me')
  @Roles(UserRole.staff, UserRole.admin)
  @ApiOperation({
    summary: 'Liên kết mentor OJ của tôi',
    description:
      'Trạng thái liên kết tài khoản mentor OJ của nhân sự đang đăng nhập. Đã gửi liên kết và công tắc bật → đọc lại từ UNIOJ (`GET /api/partner-mentors/<staff_id>/`); UNIOJ lỗi thì trả bản lưu kèm `stale: true`.',
  })
  @ApiResponse({ status: 200, description: VIEW_DESCRIPTION })
  @ApiResponse({ status: 400, description: 'Tài khoản chưa có hồ sơ nhân sự.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  async getMine(@CurrentUser() user: JwtPayload): Promise<UniojMentorLinkView> {
    return this.sync.getLink(await this.sync.staffIdForUser(user.id));
  }

  @Post('me/link')
  @HttpCode(200)
  @Roles(UserRole.staff, UserRole.admin)
  @ApiOperation({
    summary: 'Gửi yêu cầu liên kết tài khoản mentor OJ của tôi',
    description:
      'Gọi `POST /api/partner-mentors/<staff_id>/link/`. UNIOJ gửi thông báo vào chuông cho chủ tài khoản OJ; bấm Xác nhận trên OJ thì tài khoản nhận role mentor. Chỉ nhân sự đang hoạt động và có role Gia sư.',
  })
  @ApiBody(LINK_BODY_SCHEMA)
  @ApiResponse({ status: 200, description: VIEW_DESCRIPTION })
  @ApiResponse({
    status: 400,
    description:
      'Công tắc tắt, username sai dạng, không có tài khoản OJ (`USER_NOT_FOUND`), không phải gia sư đang hoạt động.',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({
    status: 409,
    description:
      'Đã liên kết tài khoản khác / tài khoản OJ đã liên kết nhân sự khác / tài khoản không được phép.',
  })
  @ApiResponse({
    status: 503,
    description: 'UNIOJ không phản hồi (`code: UNIOJ_UNAVAILABLE`).',
  })
  async linkMine(
    @CurrentUser() user: JwtPayload,
    @Body() body: UniojMentorLinkRequestBody,
  ): Promise<UniojMentorLinkView> {
    return this.sync.requestLink(
      await this.sync.staffIdForUser(user.id),
      body?.username ?? '',
    );
  }

  @Get('staff/:staffId')
  @Roles(UserRole.admin)
  @ApiOperation({
    summary: 'Liên kết mentor OJ của một nhân sự (admin)',
    description: 'Như `GET me`, cho trang chi tiết nhân sự.',
  })
  @ApiParam({ name: 'staffId', example: 'UNISTAFF-3fa9c01b7e' })
  @ApiResponse({ status: 200, description: VIEW_DESCRIPTION })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Staff not found.' })
  getForStaff(
    @Param('staffId', new ParseStaffIdPipe()) staffId: string,
  ): Promise<UniojMentorLinkView> {
    return this.sync.getLink(staffId);
  }

  @Post('staff/:staffId/link')
  @HttpCode(200)
  @Roles(UserRole.admin)
  @ApiOperation({
    summary: 'Admin gửi yêu cầu liên kết mentor OJ hộ nhân sự',
    description:
      'Như `POST me/link`. Chủ tài khoản OJ vẫn phải tự bấm Xác nhận trên OJ.',
  })
  @ApiParam({ name: 'staffId', example: 'UNISTAFF-3fa9c01b7e' })
  @ApiBody(LINK_BODY_SCHEMA)
  @ApiResponse({ status: 200, description: VIEW_DESCRIPTION })
  @ApiResponse({ status: 400, description: 'Xem `POST me/link`.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Staff not found.' })
  @ApiResponse({ status: 409, description: 'Xem `POST me/link`.' })
  @ApiResponse({ status: 503, description: 'UNIOJ không phản hồi.' })
  linkForStaff(
    @Param('staffId', new ParseStaffIdPipe()) staffId: string,
    @Body() body: UniojMentorLinkRequestBody,
  ): Promise<UniojMentorLinkView> {
    return this.sync.requestLink(staffId, body?.username ?? '');
  }
}
