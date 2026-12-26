/** Trạng thái liên kết nhân sự (Gia sư) ↔ tài khoản OJ, đọc từ UNIOJ `/api/partner-mentors/<staffId>/`. */
export type UniojMentorLinkStatus = "pending" | "linked" | "declined" | "cancelled";

export interface UniojMentorLink {
  username: string;
  status: UniojMentorLinkStatus;
  /** Tài khoản OJ đang có role unimentor (null = UNIOJ chưa trả). */
  roleActive: boolean | null;
  organizationIds: number[];
  requestedAt: string | null;
  decidedAt: string | null;
  /** Lần cuối LMS đọc được trạng thái từ UNIOJ. */
  checkedAt: string;
}

export interface UniojMentorLinkView {
  /** false = không phải instance IT hoặc công tắc `UNIOJ_MENTOR_SYNC_ENABLED` tắt. */
  enabled: boolean;
  staffId: string;
  /** Đang hoạt động và có role Gia sư — mới được gửi liên kết. */
  eligible: boolean;
  link: UniojMentorLink | null;
  /** true = lần này không đọc được UNIOJ, `link` là bản lưu lần trước. */
  stale: boolean;
  /** Trang xác nhận trên OJ (UNIOJ trả); mở nguyên trong tab mới. null = chưa có. */
  confirmUrl: string | null;
}

export interface UniojMentorLinkRequest {
  username: string;
}

/** Khớp backend `UNIOJ_MENTOR_USERNAME_PATTERN`: 1–150 ký tự, không khoảng trắng, `/`, `\`, `?`, `#`. */
export const UNIOJ_MENTOR_USERNAME_PATTERN = /^[^\s/\\?#]{1,150}$/;

export const UNIOJ_MENTOR_LINK_STATUS_LABELS: Record<UniojMentorLinkStatus, string> = {
  pending: "Chờ xác nhận trên OJ",
  linked: "Đã liên kết",
  declined: "Bị từ chối",
  cancelled: "Đã huỷ",
};
