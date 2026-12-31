export interface ClassContentItemDto {
  id: string;
  lessonId: string;
  kind: "lesson";
  lessonKind: "theory" | "practice";
  sortOrder: number;
  title: string;
  kindLabel: string;
  source: "course" | "class";
  /** Chuyên đề trực tiếp chứa tiết (có thể là chuyên đề con). */
  moduleId?: string;
  moduleTitle?: string;
  /** `sort_order` của chuyên đề trực tiếp chứa tiết (xếp mục chuyên đề con trên thẻ). */
  moduleSortOrder?: number;
  /** Có khi tiết nằm trong chuyên đề con: chuyên đề gốc chứa nó. */
  parentModuleId?: string;
  parentModuleTitle?: string;
  openAt: string | null;
  /** Hạn làm bài của lần giao; null = không có hạn. */
  closeAt: string | null;
  durationMinutes: number | null;
  /** Đảo câu + đảo phương án mỗi lượt làm. */
  shuffleQuestions: boolean;
  /** Năm sinh áp dụng (Lớp test đầu vào); rỗng = mọi học sinh. */
  targetBirthYears: number[];
  isOpen: boolean;
  hiddenAt: string | null;
  hiddenByStaffId: string | null;
  /** `module_removed` = ẩn kèm khi gỡ khỏi lớp (item đã gỡ không trả về); `manual` = gia sư Ẩn. */
  hiddenReason: "manual" | "module_removed" | null;
}

/**
 * Quyền của người đang xem trên nội dung lớp (`GET /class/:id/content/access`).
 * Hợp quyền theo role (ADR staff-role-union): **quản lý** = Admin, gia sư đang
 * dạy lớp, Quản lý lớp, Trưởng ban Đào tạo; **chỉ xem** = Trưởng phòng Sale &
 * CSKH. Ngoài phạm vi xem → 404 (web coi như không có tab nội dung).
 */
export interface ClassContentAccessDto {
  canView: true;
  /** Thêm / gỡ / ẩn tiết, sắp thứ tự, lịch lần giao, sửa tiết riêng lớp (legacy). */
  canManage: boolean;
  /** Chấm tự luận (hiện bằng `canManage`). */
  canGrade: boolean;
  /** Khoá của lớp — dùng dựng link «Sửa trong khoá». */
  courseId: string;
  /** Được sửa tiết trong khoá (Admin / role quản lý khoá / thành viên giáo án). */
  canEditCourseContent: boolean;
}

/**
 * Nội dung lớp gom theo **chuyên đề gốc** (`GET /class/:id/content/groups`). Item gồm tiết
 * của gốc lẫn mọi chuyên đề con; tách mục con bằng `splitGroupBySubmodule`
 * (`lib/module-tree.ts`).
 */
export interface ClassContentModuleGroupDto {
  /** Chuyên đề gốc; `null` = nhóm item không thuộc chuyên đề nào (xếp cuối). */
  moduleId: string | null;
  title: string;
  /** `true` với mọi chuyên đề lớp đang có (đã gỡ thì không trả nhóm); `false` chỉ ở nhóm `null`. */
  added: boolean;
  /** Theo thứ tự tiết trong chuyên đề. */
  theoryItems: ClassContentItemDto[];
  practiceItems: ClassContentItemDto[];
}

/** Thêm lẻ một tiết có sẵn của khoá; tiết thực hành thành lần giao (lịch tuỳ chọn). */
export interface ClassContentCreatePayload {
  lessonId: string;
  /** ISO 8601. Omit for practice to default openAt to server time when the item is added. */
  openAt?: string;
  /** ISO 8601. Bỏ qua = lấy hạn xem nội dung của lớp; null = không có hạn. */
  closeAt?: string | null;
  /** Mặc định true. */
  shuffleQuestions?: boolean;
}

export interface ClassContentScheduleUpdatePayload {
  openAt: string;
  /** ISO 8601. Bỏ qua = giữ hạn hiện tại; null = không có hạn. */
  closeAt?: string | null;
  shuffleQuestions?: boolean;
  /** Chỉ Lớp test đầu vào. Bỏ qua = giữ nguyên; [] = mọi học sinh. */
  targetBirthYears?: number[];
}

/**
 * Cách đặt hạn làm bài trong dialog lần giao:
 * `class` = theo hạn xem nội dung của lớp (chỉ khi giao mới), `custom` = tự chọn ngày giờ,
 * `none` = không có hạn.
 */
export type AssignmentCloseAtMode = "class" | "custom" | "none";

export interface AssignmentCloseAtDraft {
  mode: AssignmentCloseAtMode;
  date: string;
  time: string;
}

/** Tiết lý thuyết cần mở dialog Tiến độ (roster đã xem / hoàn thành). */
/** Tiết đang chờ xác nhận **Gỡ khỏi lớp**. */
export interface ClassContentRemovalTarget {
  id: string;
  title: string;
}

export interface TheoryProgressTarget {
  contentItemId: string;
  title: string;
}
