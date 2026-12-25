/** `GET /users/me/entrance-test` — đích của Link test đầu vào (instance ENG). */
export interface MyEntranceTestDto {
  /** Lớp test đầu vào học sinh đang ở trong; null = không có bài test đầu vào nào. */
  classId: string | null;
  /** Lần giao duy nhất học sinh thấy (lọc theo năm sinh) → vào thẳng trang đề; null = về trang lớp. */
  assignmentId: string | null;
}
