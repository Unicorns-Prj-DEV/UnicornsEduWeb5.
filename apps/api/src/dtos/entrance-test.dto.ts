import { ApiProperty } from '@nestjs/swagger';

/** Đích của Link test đầu vào (`/test-dau-vao`) cho tài khoản đang đăng nhập. */
export class MyEntranceTestDto {
  @ApiProperty({
    description:
      'Mã Lớp test đầu vào nếu học sinh đang trong lớp (enrollment active); null nếu không có bài test nào (không phải ENG, chưa lớp nào được đánh dấu, đã rời lớp, hoặc tài khoản không phải học sinh).',
    type: String,
    nullable: true,
    example: '7c0b6d2e-8f4a-4c55-9b1e-2f3c4d5e6f70',
  })
  classId!: string | null;
}
