import { redirect } from "next/navigation";

/**
 * Link test đầu vào cố định (instance ENG) gửi cho phụ huynh/học sinh.
 * Chuyển sang shell học sinh: proxy tự đưa người chưa đăng nhập tới
 * `/auth/login?next=/student/test-dau-vao` rồi quay lại sau khi đăng nhập.
 */
export default function EntranceTestLinkPage() {
  redirect("/student/test-dau-vao");
}
