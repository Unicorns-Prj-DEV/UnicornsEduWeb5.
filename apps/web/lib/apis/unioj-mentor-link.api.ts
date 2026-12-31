import type {
  UniojMentorLinkRequest,
  UniojMentorLinkView,
} from "@/dtos/unioj-mentor-link.dto";
import { api } from "../client";

/** Liên kết OJ mentor của chính nhân sự đang đăng nhập (đọc lại trạng thái từ UNIOJ). */
export async function getMyUniojMentorLink(): Promise<UniojMentorLinkView> {
  const response = await api.get<UniojMentorLinkView>("/unioj-mentor-sync/me");
  return response.data;
}

/** Gửi yêu cầu nối tài khoản OJ cho chính mình; mentor xác nhận trên OJ. */
export async function requestMyUniojMentorLink(
  payload: UniojMentorLinkRequest,
): Promise<UniojMentorLinkView> {
  const response = await api.post<UniojMentorLinkView>(
    "/unioj-mentor-sync/me/link",
    payload,
  );
  return response.data;
}

/** Admin: liên kết OJ mentor của một nhân sự. */
export async function getStaffUniojMentorLink(
  staffId: string,
): Promise<UniojMentorLinkView> {
  const response = await api.get<UniojMentorLinkView>(
    `/unioj-mentor-sync/staff/${encodeURIComponent(staffId)}`,
  );
  return response.data;
}

/** Admin: gửi yêu cầu nối tài khoản OJ thay nhân sự. */
export async function requestStaffUniojMentorLink(
  staffId: string,
  payload: UniojMentorLinkRequest,
): Promise<UniojMentorLinkView> {
  const response = await api.post<UniojMentorLinkView>(
    `/unioj-mentor-sync/staff/${encodeURIComponent(staffId)}/link`,
    payload,
  );
  return response.data;
}
