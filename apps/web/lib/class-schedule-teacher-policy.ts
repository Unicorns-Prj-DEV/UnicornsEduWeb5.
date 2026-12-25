import type { ClassWriteAccess } from "@/lib/class-write-access";

/**
 * Luật «Gia sư chịu trách nhiệm» trong form Lịch lớp (`EditClassSchedulePopup`).
 *
 * - Mặc định (Admin / Trưởng ban Đào tạo / Quản lý lớp): chọn gia sư cho từng
 *   khung giờ; khung giờ mới tự điền gia sư duy nhất của lớp (nếu có).
 * - Gia sư tự sửa (`allowTeacherSelection=false` + `defaultTeacherId`): chỉ thấy
 *   / sửa khung giờ của mình, khung giờ mới gán chính mình.
 * - Khoá gán gia sư (`lockTeacherAssignment`, Trưởng phòng Sale & CSKH không kiêm
 *   Trưởng ban / Admin / Quản lý lớp, 25/12/2026): sửa ngày / giờ mọi khung giờ,
 *   gia sư chỉ đọc, khung giờ mới luôn «Chưa có gia sư» (`teacherId: null`) —
 *   không tự điền gia sư duy nhất, và thêm được khung giờ dù lớp có 0 hay ≥ 2
 *   gia sư.
 */
export type ScheduleTeacherPolicyInput = {
  teachers: readonly { id: string }[];
  /** Mặc định true. */
  allowTeacherSelection?: boolean;
  defaultTeacherId?: string;
  lockTeacherAssignment?: boolean;
};

export type ScheduleTeacherPolicy = {
  /** Hiện dropdown chọn gia sư (false = nhãn chỉ đọc). */
  canSelectTeacher: boolean;
  /** Gia sư gán cho khung giờ mới / slot cũ thiếu trường; "" = «Chưa có gia sư». */
  newSlotTeacherId: string;
  /** Chỉ nạp / sửa khung giờ của gia sư này (chế độ gia sư tự sửa). */
  scopeTeacherId?: string;
  /** Nút «+ Thêm khung giờ» dùng được. */
  canAddRange: boolean;
};

export function resolveScheduleTeacherPolicy(
  input: ScheduleTeacherPolicyInput,
): ScheduleTeacherPolicy {
  if (input.lockTeacherAssignment) {
    return {
      canSelectTeacher: false,
      newSlotTeacherId: "",
      scopeTeacherId: undefined,
      canAddRange: true,
    };
  }

  const canSelectTeacher = input.allowTeacherSelection ?? true;
  const newSlotTeacherId =
    input.defaultTeacherId ??
    (input.teachers.length === 1 ? input.teachers[0]?.id ?? "" : "");
  return {
    canSelectTeacher,
    newSlotTeacherId,
    scopeTeacherId:
      !canSelectTeacher && input.defaultTeacherId ? input.defaultTeacherId : undefined,
    canAddRange: canSelectTeacher || Boolean(newSlotTeacherId),
  };
}

/**
 * Form Lịch lớp ở workspace `/staff/classes/:id` — chọn route + luật gia sư theo
 * hợp quyền (mục 28, 25/12/2026: `/admin/*` chỉ Admin nên hai role trưởng sửa
 * lịch ngay trên workspace).
 *
 * - `head-assign`: `PATCH /class/:id/schedule`, mọi khung giờ, chọn gia sư
 *   (Admin, Trưởng ban Đào tạo).
 * - `manager`: `PATCH /staff-ops/classes/:id/schedule`, mọi khung giờ, chọn gia
 *   sư (Quản lý lớp — kể cả kiêm Trưởng phòng, vì route admin chặn Trưởng phòng
 *   gán gia sư).
 * - `head-locked`: `PATCH /class/:id/schedule`, mọi khung giờ, không gán / đổi gia
 *   sư (Trưởng phòng Sale & CSKH không kiêm ba quyền trên — kể cả khi kiêm gia sư).
 * - `teacher`: route staff-ops, chỉ khung giờ của mình.
 * - `readonly`: xem (Ban Đào tạo không quản lý lớp).
 * - `none`: không có nút.
 */
export type StaffClassScheduleEditorMode =
  | "head-assign"
  | "manager"
  | "head-locked"
  | "teacher"
  | "readonly"
  | "none";

export function resolveStaffClassScheduleEditorMode(input: {
  access: Pick<ClassWriteAccess, "canManageClassLifecycle" | "canAssignScheduleTeacher">;
  isClassManager: boolean;
  hasTeacherSelfServiceAccess: boolean;
  canViewReadonly: boolean;
}): StaffClassScheduleEditorMode {
  if (input.access.canAssignScheduleTeacher) return "head-assign";
  if (input.isClassManager) return "manager";
  if (input.access.canManageClassLifecycle) return "head-locked";
  if (input.hasTeacherSelfServiceAccess) return "teacher";
  if (input.canViewReadonly) return "readonly";
  return "none";
}

/** Mode dùng route admin `/class/:id/...` (thay vì staff-ops). */
export function usesAdminScheduleRoute(mode: StaffClassScheduleEditorMode): boolean {
  return mode === "head-assign" || mode === "head-locked";
}
