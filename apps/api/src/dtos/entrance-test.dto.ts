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

  @ApiProperty({
    description:
      'Lần giao (ClassContentItem) duy nhất học sinh thấy trong Lớp test đầu vào sau khi lọc Năm sinh áp dụng — web vào thẳng trang đề. null khi không có lớp, hoặc học sinh thấy 0 / từ 2 lần giao trở lên (web về trang lớp để tự chọn).',
    type: String,
    nullable: true,
    example: 'c958f8c0-dba3-471d-b247-edb46064fe42',
  })
  assignmentId!: string | null;
}
