import { ForbiddenException } from '@nestjs/common';
import { ClassStatus, StaffRole } from 'generated/enums';
import type {
  CreateClassDto,
  UpdateClassBasicInfoDto,
} from 'src/dtos/class.dto';
import { SALE_CS_HEAD_ROLE } from 'src/common/sale-cs-head-access';
import {
  assertNotEditingOwnCompensation,
  type StaffPolicyActor,
} from 'src/common/staff-role-policy';

/**
 * #274 — Tạo lớp và sửa Thông tin lớp theo role (biên bản họp 12/11/2026,
 * mục 5.2/5.3).
 *
 * - **Admin:** mọi trường.
 * - **Trưởng ban Đào tạo:** thông tin lớp + gia sư + Quản lý lớp + lương gia
 *   sư (trợ cấp mỗi học sinh, trợ cấp tối đa, scale, trợ cấp riêng/scale
 *   riêng/% vận hành từng gia sư). Không học phí, không học sinh.
 * - **Trưởng phòng Sale & CSKH:** thông tin lớp + học phí + học sinh + Quản lý
 *   lớp (12/2026).
 * - Hai role trưởng được gán **chính mình** làm Quản lý lớp và tự nhập % trợ
 *   cấp quản lý của mình (12/2026); vẫn không tự gán mình làm gia sư.
 * - Người mang cả hai role trưởng được hợp hai tập trường.
 * - 24/12/2026: hai role trưởng đặt được **Lịch học**, **Cách thu học phí**
 *   (theo buổi / block 30 phút) và **Không cần điểm danh** ngay khi tạo lớp;
 *   sửa «Không cần điểm danh» qua Thông tin lớp, cách thu qua
 *   `PATCH /class/:id/pricing-mode`. Lịch lúc tạo: khung giờ gắn gia sư chỉ
 *   được gắn gia sư có trong chính payload (sai → 400 với mọi role). «Ai dạy»
 *   thuộc phía đào tạo: Trưởng phòng (không kiêm Trưởng ban / Quản lý lớp)
 *   gắn / đổi / gỡ gia sư của khung giờ → 403, lúc tạo lẫn lúc sửa Lịch lớp
 *   (25/12/2026).
 * - Tạo lớp ở trạng thái kết thúc: chỉ Admin. Sau khi tạo, hai role trưởng sửa
 *   Lịch lớp, Kết thúc lớp và Mở lại lớp qua route riêng.
 *
 * Gửi trường ngoài quyền → 403 liệt kê các trường bị từ chối (không lặng lẽ
 * bỏ qua, để client biết payload sai).
 */

export interface ClassWriteScope {
  isAdmin: boolean;
  isTrainingHead: boolean;
  isSaleCsHead: boolean;
}

export function resolveClassWriteScope(
  actor: StaffPolicyActor,
): ClassWriteScope {
  return {
    isAdmin: actor.isAdmin,
    isTrainingHead: actor.roles.includes(StaffRole.training_head),
    isSaleCsHead: actor.roles.includes(SALE_CS_HEAD_ROLE),
  };
}

/**
 * **Ngày hiệu lực** của phiên bản lịch cố định (kể cả lùi về quá khứ): chỉ
 * Admin và Trưởng ban Đào tạo đặt (CONTEXT, 24/12/2026). Người khác sửa Lịch
 * lớp / tạo lớp kèm lịch → `effectiveFrom` bị bỏ qua (phiên bản mới bắt đầu
 * từ hôm nay), không 403 — cùng cách route staff-ops đã làm.
 */
export function canSetScheduleEffectiveFrom(
  actor: Pick<StaffPolicyActor, 'isAdmin' | 'roles'>,
): boolean {
  return actor.isAdmin || actor.roles.includes(StaffRole.training_head);
}

export const SLOT_TEACHER_ASSIGN_FORBIDDEN_MESSAGE =
  'Bạn không có quyền gán gia sư cho khung giờ — để «Chưa có gia sư», Trưởng ban Đào tạo gắn sau.';

/**
 * Gắn / đổi / gỡ gia sư của khung giờ («ai dạy») là việc phía đào tạo: Admin,
 * Trưởng ban Đào tạo, Quản lý lớp của chính lớp đó (CONTEXT «Slot chưa có gia
 * sư», 25/12/2026). Trưởng phòng Sale & CSKH chỉ dựng giờ học.
 */
export function canAssignScheduleSlotTeachers(
  actor: StaffPolicyActor,
  classManagerStaffId: string | null,
): boolean {
  return (
    actor.isAdmin ||
    actor.roles.includes(StaffRole.training_head) ||
    (Boolean(actor.staffId) && actor.staffId === classManagerStaffId)
  );
}

/**
 * Payload Lịch lớp có đổi «ai dạy» không: slot mới gắn gia sư, hoặc slot đang
 * có đổi / gỡ gia sư. Sửa giờ của slot giữ nguyên gia sư không tính.
 */
export function hasScheduleSlotTeacherChange(
  slots: ReadonlyArray<{ id?: string; teacherId?: string | null }>,
  previousTeacherIdBySlotId: ReadonlyMap<string, string | null>,
): boolean {
  return slots.some((slot) => {
    const nextTeacherId = slot.teacherId || null;
    if (!slot.id || !previousTeacherIdBySlotId.has(slot.id)) {
      return nextTeacherId !== null;
    }
    return nextTeacherId !== (previousTeacherIdBySlotId.get(slot.id) ?? null);
  });
}

/** Bỏ `effectiveFrom` khỏi từng slot khi actor không được đặt ngày hiệu lực. */
export function stripScheduleEffectiveFromUnlessAllowed<
  T extends { effectiveFrom?: string },
>(actor: Pick<StaffPolicyActor, 'isAdmin' | 'roles'>, slots: T[]): T[] {
  if (canSetScheduleEffectiveFrom(actor)) return slots;
  return slots.map((slot) => ({ ...slot, effectiveFrom: undefined }));
}

/** Admin + hai role trưởng được tạo lớp và sửa Thông tin lớp cơ bản. */
export function canWriteClassInfo(scope: ClassWriteScope): boolean {
  return scope.isAdmin || scope.isTrainingHead || scope.isSaleCsHead;
}

export const CLASS_WRITE_FIELD_LABELS: Record<string, string> = {
  name: 'Tên lớp',
  course_id: 'Khoá học',
  status: 'Trạng thái',
  max_students: 'Sĩ số tối đa',
  allowance_per_session_per_student: 'Trợ cấp mỗi học sinh',
  max_allowance_per_session: 'Trợ cấp tối đa',
  scale_amount: 'Scale',
  teacher_ids: 'Gia sư',
  teachers: 'Gia sư',
  training_manager_staff_id: 'Quản lý lớp',
  training_manager_rate_percent: '% trợ cấp quản lý lớp',
  student_tuition_per_session: 'Học phí',
  student_tuition_per_block: 'Học phí',
  tuition_package_total: 'Học phí',
  tuition_package_session: 'Học phí',
  student_ids: 'Học sinh',
  pricing_mode: 'Cách thu học phí',
  schedule: 'Lịch học',
  no_attendance: 'Không cần điểm danh',
  content_access_expires_at: 'Hạn xem nội dung',
  is_entrance_test: 'Lớp test đầu vào',
};

/** Trường cả hai role trưởng đều được gửi (tạo lớp + Thông tin lớp). */
const HEAD_CLASS_INFO_FIELDS = ['name', 'course_id', 'max_students'] as const;

/**
 * Thiết lập vận hành lớp lúc tạo: cả hai role trưởng (24/12/2026). Lịch đi
 * kèm vì cách thu theo block 30 phút cần lịch cố định để suy số block chuẩn,
 * và sau khi tạo hai role trưởng vốn đã sửa Lịch lớp qua route riêng.
 */
const HEAD_CLASS_SETUP_CREATE_FIELDS = [
  'schedule',
  'pricing_mode',
  'no_attendance',
] as const;

/** Quản lý lớp + % mức lớp: cả hai role trưởng khi tạo lớp (12/2026). */
const HEAD_CLASS_MANAGER_FIELDS = [
  'training_manager_staff_id',
  'training_manager_rate_percent',
] as const;

const TRAINING_HEAD_CREATE_FIELDS = [
  'allowance_per_session_per_student',
  'max_allowance_per_session',
  'scale_amount',
  'teacher_ids',
  'teachers',
] as const;

const SALE_CS_HEAD_CREATE_FIELDS = [
  'student_tuition_per_session',
  'student_tuition_per_block',
  'tuition_package_total',
  'tuition_package_session',
  'student_ids',
] as const;

/** `undefined`, `null`, mảng rỗng và `no_attendance: false` = không gửi. */
function isFieldSent(key: string, value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value) && value.length === 0) return false;
  if (key === 'no_attendance' && value === false) return false;
  return true;
}

function throwForbiddenFields(action: string, keys: string[]): never {
  const labels = [
    ...new Set(keys.map((key) => CLASS_WRITE_FIELD_LABELS[key] ?? key)),
  ];
  throw new ForbiddenException(
    `Bạn không có quyền ${action} các trường: ${labels.join(', ')}.`,
  );
}

function collectForbiddenFields(
  payload: object,
  allowed: ReadonlySet<string>,
): string[] {
  return Object.entries(payload)
    .filter(([key, value]) => !allowed.has(key) && isFieldSent(key, value))
    .map(([key]) => key);
}

/** Trường được phép khi tạo lớp theo scope (hợp role). */
export function allowedCreateClassFields(
  scope: ClassWriteScope,
): ReadonlySet<string> | 'all' {
  if (scope.isAdmin) return 'all';
  const allowed = new Set<string>();
  if (scope.isTrainingHead || scope.isSaleCsHead) {
    HEAD_CLASS_INFO_FIELDS.forEach((field) => allowed.add(field));
    HEAD_CLASS_MANAGER_FIELDS.forEach((field) => allowed.add(field));
    HEAD_CLASS_SETUP_CREATE_FIELDS.forEach((field) => allowed.add(field));
  }
  if (scope.isTrainingHead) {
    TRAINING_HEAD_CREATE_FIELDS.forEach((field) => allowed.add(field));
  }
  if (scope.isSaleCsHead) {
    SALE_CS_HEAD_CREATE_FIELDS.forEach((field) => allowed.add(field));
  }
  return allowed;
}

/**
 * Chặn tạo lớp ngoài quyền. Thứ tự: role không được tạo lớp → 403; trường
 * ngoài quyền → 403 liệt kê; tự gán mình làm gia sư (lương của chính mình,
 * luật #265) → 403.
 */
export function assertCreateClassAllowed(
  actor: StaffPolicyActor,
  data: CreateClassDto,
): void {
  const scope = resolveClassWriteScope(actor);
  if (scope.isAdmin) return;
  if (!canWriteClassInfo(scope)) {
    throw new ForbiddenException(
      'Chỉ Admin, Trưởng ban Đào tạo hoặc Trưởng phòng Sale & CSKH được tạo lớp.',
    );
  }

  const allowed = allowedCreateClassFields(scope);
  const { status, ...rest } = data;
  const forbidden =
    allowed === 'all' ? [] : collectForbiddenFields(rest, allowed);
  // Lớp mới của role trưởng luôn «đang chạy»; kết thúc lớp chỉ Admin.
  if (status !== undefined && status !== ClassStatus.running) {
    forbidden.unshift('status');
  }
  if (forbidden.length > 0) {
    throwForbiddenFields('tạo lớp với', forbidden);
  }

  const teacherIds = [
    ...(data.teacher_ids ?? []),
    ...(data.teachers ?? []).map((teacher) => teacher.teacher_id),
  ];
  // Không có quyền gia sư (Trưởng phòng không kiêm Trưởng ban) mà gắn gia sư
  // vào khung giờ = gán gia sư bằng đường vòng → 403. Gia sư khung giờ ngoài
  // danh sách gia sư của form là dữ liệu sai → service trả 400 như nhau với
  // mọi role, kể cả Admin (CONTEXT «Ngoài phạm vi xem», 25/12/2026).
  const canAssignTeachers = allowed === 'all' || allowed.has('teacher_ids');
  const slotHasTeacher = (data.schedule ?? []).some((slot) =>
    Boolean((slot as { teacherId?: string | null }).teacherId),
  );
  if (!canAssignTeachers && slotHasTeacher) {
    throw new ForbiddenException(SLOT_TEACHER_ASSIGN_FORBIDDEN_MESSAGE);
  }
  // Quản lý lớp + % của chính mình được phép (12/2026). Gán gia sư là quyền
  // của Trưởng ban Đào tạo → Trưởng ban tự gán mình được (01/01/2027); người
  // có quyền gán gia sư từ role khác thì vẫn chặn.
  assertNotEditingOwnCompensation(actor, teacherIds, {
    selfAllowedHeadRoles: [StaffRole.training_head],
  });
}

/**
 * Trưởng ban/Trưởng phòng sửa tên, khoá học (môn/loại lớp), sĩ số, «Không cần
 * điểm danh» (24/12/2026) và trạng thái. `status` chỉ để **Mở lại lớp**
 * (ended → running): running → ended qua basic-info bị service chặn, phải dùng
 * `POST /class/:id/end`.
 */
export const HEAD_BASIC_INFO_FIELDS: ReadonlySet<string> = new Set([
  ...HEAD_CLASS_INFO_FIELDS,
  'no_attendance',
  'status',
]);

/**
 * `PATCH /class/:id/pricing-mode`: Admin + hai role trưởng (24/12/2026; trước
 * đó chỉ Admin). Guard route đã lọc role; kiểm lại ở service cho mọi đường gọi.
 */
export function assertUpdateClassPricingModeAllowed(
  actor: StaffPolicyActor,
): void {
  const scope = resolveClassWriteScope(actor);
  if (canWriteClassInfo(scope)) return;
  throw new ForbiddenException(
    'Chỉ Admin, Trưởng ban Đào tạo hoặc Trưởng phòng Sale & CSKH được đổi cách thu học phí của lớp.',
  );
}

export function assertUpdateClassBasicInfoAllowed(
  actor: StaffPolicyActor,
  dto: UpdateClassBasicInfoDto,
): void {
  const scope = resolveClassWriteScope(actor);
  if (scope.isAdmin) return;
  if (!canWriteClassInfo(scope)) {
    throw new ForbiddenException(
      'Chỉ Admin, Trưởng ban Đào tạo hoặc Trưởng phòng Sale & CSKH được sửa Thông tin lớp.',
    );
  }
  const forbidden = Object.entries(dto)
    .filter(
      ([key, value]) => !HEAD_BASIC_INFO_FIELDS.has(key) && value !== undefined,
    )
    .map(([key]) => key);
  if (forbidden.length > 0) {
    throwForbiddenFields('sửa', forbidden);
  }
}
