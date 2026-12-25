import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { StaffRole, StaffStatus } from 'generated/enums';
import { PaginationQueryDto } from './pagination.dto';

/**
 * Đội Ban Chuyên môn của Trưởng ban Chuyên môn (`GET /lesson-plan-team/members`,
 * 12/2026). Allowlist: không email, SĐT, CCCD, ngân hàng, lương hay tổng chi
 * phí giáo án (thu nhập cá nhân, #270).
 */
export class LessonPlanTeamListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Tìm theo họ tên' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ enum: StaffStatus })
  @IsOptional()
  @IsEnum(StaffStatus)
  status?: StaffStatus;
}

export interface LessonPlanTeamMemberDto {
  id: string;
  fullName: string;
  status: StaffStatus;
  /** Tổng số sản phẩm (output) người này là người nhận thanh toán. */
  outputCount: number;
  /**
   * Còn role khác ngoài Ban Chuyên môn (không nêu là role gì, như
   * `management.hasOtherRoles` của Trưởng ban Đào tạo) — để UI biết tắt
   * `lesson_plan` có hợp lệ không (bỏ role cuối → 400).
   */
  hasOtherRoles: boolean;
}

export interface LessonPlanTeamPageDto {
  data: LessonPlanTeamMemberDto[];
  meta: { total: number; page: number; limit: number };
}

/**
 * `GET /lesson-plan-team/role-candidates` (25/12/2026): nhân sự đang hoạt động
 * chưa có role Ban Chuyên môn — Trưởng ban Chuyên môn chọn để bật role.
 */
export class LessonPlanTeamCandidateQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Tìm theo họ tên' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}

/** Chỉ id + họ tên — không role khác, không thông tin cá nhân, không tiền. */
export interface LessonPlanTeamCandidateDto {
  id: string;
  fullName: string;
}

export interface LessonPlanTeamCandidatePageDto {
  data: LessonPlanTeamCandidateDto[];
  meta: { total: number; page: number; limit: number };
}

/**
 * `PATCH /lesson-plan-team/members/:staffId/roles` (25/12/2026) — Trưởng ban
 * Chuyên môn bật/tắt role Ban Chuyên môn. Cùng dạng body với
 * `PATCH /sale-cs-team/members/:staffId/roles`.
 */
export class UpdateLessonPlanTeamRolesDto {
  @ApiProperty({
    description:
      'Trạng thái đích của role Ban Chuyên môn: `["lesson_plan"]` = bật, `[]` = tắt. Role khác của nhân sự giữ nguyên; gửi role khác `lesson_plan` → 403.',
    enum: StaffRole,
    isArray: true,
    example: [StaffRole.lesson_plan],
  })
  @IsArray()
  @IsEnum(StaffRole, { each: true })
  roles: StaffRole[];
}

/** Chỉ id + trạng thái `lesson_plan` (roles ⊆ `["lesson_plan"]`), không lộ role khác. */
export interface LessonPlanTeamRolesResultDto {
  id: string;
  roles: StaffRole[];
}
