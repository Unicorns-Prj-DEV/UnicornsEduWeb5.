import { Controller, Get, Param } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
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
import { SALE_CS_HEAD_ROLE } from 'src/common/sale-cs-head-access';
import { ParseStudentIdPipe } from 'src/common/pipes/parse-entity-id.pipe';
import { assertCanViewStudentGradebook } from 'src/common/student-account-scope';
import type { StudentGradebookDto } from 'src/dtos/student-gradebook.dto';
import { PrismaService } from 'src/prisma/prisma.service';
import { AttemptService } from './attempt.service';

/**
 * Bảng điểm học sinh trên hồ sơ học sinh (CONTEXT.md). Guard mở cho Kế toán thu
 * để người xem được hồ sơ nhận 403 kèm lý do (thay vì 403 chung) — phạm vi thật
 * kiểm ở `assertCanViewStudentGradebook`.
 */
@ApiTags('student')
@ApiCookieAuth('access_token')
@Controller('student')
@Roles(UserRole.admin)
export class StudentGradebookController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attemptService: AttemptService,
  ) {}

  @Get(':id/gradebook')
  @AllowStaffRolesOnAdminRoutes(
    SALE_CS_HEAD_ROLE,
    StaffRole.customer_care,
    StaffRole.accountant_income,
  )
  @ApiOperation({
    summary: 'Bảng điểm học sinh',
    description:
      'Điểm đang tính của từng lần giao luyện tập ở các lớp học sinh đang/đã học (lượt đã chấm xong gần nhất; lượt còn tự luận chưa chấm → «chờ chấm»). Chỉ đọc, không kèm bài làm. Admin, Trưởng phòng Sale & CSKH: mọi học sinh; CSKH: chỉ học sinh mình đang chăm sóc.',
  })
  @ApiParam({ name: 'id', description: 'student_info.id' })
  @ApiResponse({ status: 200, description: 'Bảng điểm học sinh.' })
  @ApiResponse({
    status: 403,
    description:
      'Không có quyền xem Bảng điểm (vd. Kế toán thu xem được hồ sơ nhưng không xem Bảng điểm).',
  })
  @ApiResponse({
    status: 404,
    description:
      'Không tìm thấy học sinh hoặc học sinh ngoài phạm vi xem (CSKH không chăm sóc học sinh này).',
  })
  async getStudentGradebook(
    @CurrentUser() user: JwtPayload,
    @Param('id', new ParseStudentIdPipe()) id: string,
  ): Promise<StudentGradebookDto> {
    await assertCanViewStudentGradebook(
      this.prisma,
      { userId: user.id, roleType: user.roleType },
      id,
    );
    return this.attemptService.getStudentGradebook(id);
  }
}
