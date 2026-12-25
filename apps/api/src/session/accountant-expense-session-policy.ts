import { ForbiddenException } from '@nestjs/common';

/**
 * `PUT /sessions/:id` cho người không phải Admin (route chỉ mở thêm cho
 * Kế toán chi — #275). CONTEXT «Kế toán chi» (24/12/2026): trên buổi học,
 * Kế toán chi chỉ đổi **trạng thái thanh toán gia sư** và **Dạy thử** (trừ buổi
 * do chính mình dạy). Hợp quyền theo chức năng: người kiêm gia sư buổi /
 * Quản lý lớp được sửa thêm phần việc của gia sư (giờ, nội dung, nhận xét,
 * điểm danh), như qua staff-ops.
 *
 * So theo **giá trị đổi**: field gửi lên trùng số đã lưu không tính là sửa.
 */
export type AdminRouteSessionChange =
  | 'classId'
  | 'teacherId'
  | 'allowanceAmount'
  | 'includeTeacherOperatingDeduction'
  | 'teacherPaymentStatus'
  | 'coefficient'
  | 'date'
  | 'startTime'
  | 'endTime'
  | 'notes'
  | 'lessonContent'
  | 'homework'
  | 'tutorial'
  | 'recordingUrl'
  | 'review'
  | 'attendance'
  | 'attendanceTuitionFee';

export const ADMIN_ROUTE_SESSION_CHANGE_LABELS: Record<
  AdminRouteSessionChange,
  string
> = {
  classId: 'lớp',
  teacherId: 'gia sư',
  allowanceAmount: 'trợ cấp buổi',
  includeTeacherOperatingDeduction: 'khấu trừ vận hành',
  teacherPaymentStatus: 'trạng thái thanh toán gia sư',
  coefficient: 'Dạy thử',
  date: 'ngày học',
  startTime: 'giờ bắt đầu',
  endTime: 'giờ kết thúc',
  notes: 'ghi chú',
  lessonContent: 'nội dung buổi',
  homework: 'bài tập về nhà',
  tutorial: 'hướng dẫn',
  recordingUrl: 'link ghi hình',
  review: 'nhận xét buổi',
  attendance: 'điểm danh',
  attendanceTuitionFee: 'học phí điểm danh',
};

/** Phần việc của gia sư trên buổi (staff-ops #275): mở khi hợp quyền gia sư / Quản lý lớp. */
export const SESSION_DETAIL_CHANGES: readonly AdminRouteSessionChange[] = [
  'date',
  'startTime',
  'endTime',
  'notes',
  'lessonContent',
  'homework',
  'tutorial',
  'recordingUrl',
  'review',
  'attendance',
];

const SESSION_REVIEW_KEYS = [
  'progressStatus',
  'progressDone',
  'progressRemaining',
  'hasInClassTest',
  'inClassTestContent',
  'inClassTestTotal',
  'homeworkDueAt',
  'nextSessionPlan',
  'hasRetest',
  'retestContent',
] as const;

const ATTENDANCE_REVIEW_KEYS = [
  'testCorrectCount',
  'testComment',
  'strengths',
  'improvements',
  'homeworkQuality',
  'homeworkComment',
] as const;

type SessionReviewKey = (typeof SESSION_REVIEW_KEYS)[number];
type AttendanceReviewKey = (typeof ATTENDANCE_REVIEW_KEYS)[number];

export interface AdminRouteSessionPayload extends Partial<
  Record<SessionReviewKey, unknown>
> {
  classId?: string;
  teacherId?: string;
  allowanceAmount?: number | null;
  includeTeacherOperatingDeduction?: boolean;
  teacherPaymentStatus?: string | null;
  coefficient?: number;
  date?: string;
  startTime?: string;
  endTime?: string;
  notes?: string | null;
  lessonContent?: string;
  homework?: string;
  tutorial?: string;
  recordingUrl?: string | null;
  attendance?: Array<
    Partial<Record<AttendanceReviewKey, unknown>> & {
      studentId: string;
      status: string;
      notes?: string | null;
      tuitionFee?: number | null;
    }
  >;
}

export interface AdminRouteStoredSession extends Record<
  SessionReviewKey,
  unknown
> {
  classId: string;
  teacherId: string;
  allowanceAmount: number | null;
  teacherOperatingDeductionRatePercent: unknown;
  teacherPaymentStatus: string | null;
  coefficient: unknown;
  date: Date;
  startTime: Date | null;
  endTime: Date | null;
  notes: string | null;
  lessonContent: string | null;
  homework: string | null;
  tutorial: string | null;
  recordingUrl: string | null;
  attendance: Array<
    Record<AttendanceReviewKey, unknown> & {
      studentId: string;
      status: string;
      notes: string | null;
      tuitionFee: number | null;
    }
  >;
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * `unknown` → chuỗi để so sánh. Kiểu nguyên thuỷ giữ như `String()`; object lạ
 * (không phải Date, đã xử lý riêng) ra JSON thay vì `[object Object]`.
 */
function toComparableText(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value);
  }
  return JSON.stringify(value) ?? '';
}

function normalizeTimeHms(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString().slice(11, 19);
  }
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(
    toComparableText(value).trim(),
  );
  return match
    ? `${match[1]}:${match[2]}:${match[3] ?? '00'}`
    : toComparableText(value);
}

function normalizeDateOnly(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return toComparableText(value).trim();
}

function normalizeInstant(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const time = (
    value instanceof Date ? value : new Date(toComparableText(value))
  ).valueOf();
  return Number.isNaN(time) ? Number.NaN : time;
}

/** paid / deposit (kể cả biến thể cũ `deposite`, `coc`, `cọc`) / unpaid. */
export function normalizeSessionPaymentStatusValue(value: unknown): string {
  const normalized = toComparableText(value ?? '')
    .trim()
    .toLowerCase();
  if (normalized === 'paid') {
    return 'paid';
  }
  if (['deposit', 'deposite', 'coc', 'cọc'].includes(normalized)) {
    return 'deposit';
  }
  return 'unpaid';
}

function isReviewValueChanged(
  key: SessionReviewKey | AttendanceReviewKey,
  next: unknown,
  stored: unknown,
): boolean {
  if (key === 'homeworkDueAt') {
    return normalizeInstant(next) !== normalizeInstant(stored);
  }
  if (key === 'hasInClassTest' || key === 'hasRetest') {
    return Boolean(next) !== Boolean(stored);
  }
  if (key === 'inClassTestTotal' || key === 'testCorrectCount') {
    return normalizeNumber(next) !== normalizeNumber(stored);
  }
  if (key === 'progressStatus' || key === 'homeworkQuality') {
    return (next ?? null) !== (stored ?? null);
  }
  return normalizeText(next) !== normalizeText(stored);
}

function resolveAttendanceChanges(
  payload: NonNullable<AdminRouteSessionPayload['attendance']>,
  stored: AdminRouteStoredSession['attendance'],
): AdminRouteSessionChange[] {
  const storedByStudentId = new Map(
    stored.map((item) => [item.studentId, item]),
  );
  const changes = new Set<AdminRouteSessionChange>();
  const payloadStudentIds = new Set(payload.map((item) => item.studentId));
  if (
    payloadStudentIds.size !== stored.length ||
    payload.length !== stored.length
  ) {
    changes.add('attendance');
  }

  for (const item of payload) {
    const current = storedByStudentId.get(item.studentId);
    if (!current) {
      changes.add('attendance');
      continue;
    }
    if (
      item.status !== current.status ||
      normalizeText(item.notes) !== normalizeText(current.notes) ||
      ATTENDANCE_REVIEW_KEYS.some(
        (key) =>
          item[key] !== undefined &&
          isReviewValueChanged(key, item[key], current[key]),
      )
    ) {
      changes.add('attendance');
    }
    if (
      item.tuitionFee !== undefined &&
      normalizeNumber(item.tuitionFee) !== normalizeNumber(current.tuitionFee)
    ) {
      changes.add('attendanceTuitionFee');
    }
  }

  return [...changes];
}

/** Liệt kê phần payload thật sự đổi so với buổi đã lưu (bỏ field không gửi). */
export function resolveAdminRouteSessionChanges(
  payload: AdminRouteSessionPayload,
  stored: AdminRouteStoredSession,
): Set<AdminRouteSessionChange> {
  const changes = new Set<AdminRouteSessionChange>();
  const mark = (change: AdminRouteSessionChange, changed: boolean) => {
    if (changed) {
      changes.add(change);
    }
  };

  if (payload.classId !== undefined) {
    mark('classId', payload.classId !== stored.classId);
  }
  if (payload.teacherId !== undefined) {
    mark('teacherId', payload.teacherId !== stored.teacherId);
  }
  if (payload.allowanceAmount !== undefined) {
    mark(
      'allowanceAmount',
      normalizeNumber(payload.allowanceAmount) !==
        normalizeNumber(stored.allowanceAmount),
    );
  }
  if (payload.includeTeacherOperatingDeduction !== undefined) {
    // Không lưu cờ riêng: suy từ % khấu trừ vận hành đã chụp của buổi.
    const storedIncludes =
      (normalizeNumber(stored.teacherOperatingDeductionRatePercent) ?? 0) > 0;
    mark(
      'includeTeacherOperatingDeduction',
      (payload.includeTeacherOperatingDeduction !== false) !== storedIncludes,
    );
  }
  if (payload.teacherPaymentStatus !== undefined) {
    mark(
      'teacherPaymentStatus',
      normalizeSessionPaymentStatusValue(payload.teacherPaymentStatus) !==
        normalizeSessionPaymentStatusValue(stored.teacherPaymentStatus),
    );
  }
  if (payload.coefficient !== undefined && payload.coefficient !== null) {
    mark(
      'coefficient',
      normalizeNumber(payload.coefficient) !==
        (normalizeNumber(stored.coefficient) ?? 1),
    );
  }
  if (payload.date !== undefined) {
    mark(
      'date',
      normalizeDateOnly(payload.date) !== normalizeDateOnly(stored.date),
    );
  }
  if (payload.startTime !== undefined) {
    mark(
      'startTime',
      normalizeTimeHms(payload.startTime) !==
        normalizeTimeHms(stored.startTime),
    );
  }
  if (payload.endTime !== undefined) {
    mark(
      'endTime',
      normalizeTimeHms(payload.endTime) !== normalizeTimeHms(stored.endTime),
    );
  }
  for (const key of [
    'notes',
    'lessonContent',
    'homework',
    'tutorial',
    'recordingUrl',
  ] as const) {
    if (payload[key] !== undefined) {
      mark(key, normalizeText(payload[key]) !== normalizeText(stored[key]));
    }
  }
  mark(
    'review',
    SESSION_REVIEW_KEYS.some(
      (key) =>
        payload[key] !== undefined &&
        isReviewValueChanged(key, payload[key], stored[key]),
    ),
  );
  if (payload.attendance !== undefined) {
    for (const change of resolveAttendanceChanges(
      payload.attendance,
      stored.attendance,
    )) {
      changes.add(change);
    }
  }

  return changes;
}

export interface AdminRouteSessionEditRights {
  /** Kế toán chi, trừ buổi do chính mình dạy. */
  canEditPaymentStatus: boolean;
  /** Kế toán chi (trừ buổi của mình) hoặc gia sư trên buổi của chính mình. */
  canToggleTrialTeaching: boolean;
  /** Gia sư buổi / Quản lý lớp (hợp quyền staff-ops #275). */
  canEditSessionDetails: boolean;
}

/** Trả về các thay đổi người không phải Admin không được làm. */
export function findForbiddenAdminRouteSessionChanges(
  changes: Iterable<AdminRouteSessionChange>,
  rights: AdminRouteSessionEditRights,
): AdminRouteSessionChange[] {
  return [...changes].filter((change) => {
    if (change === 'teacherPaymentStatus') {
      return !rights.canEditPaymentStatus;
    }
    if (change === 'coefficient') {
      return !rights.canToggleTrialTeaching;
    }
    if (SESSION_DETAIL_CHANGES.includes(change)) {
      return !rights.canEditSessionDetails;
    }
    // lớp, gia sư, trợ cấp buổi, khấu trừ vận hành, học phí điểm danh: chỉ Admin.
    return true;
  });
}

export const OWN_SESSION_PAYMENT_FORBIDDEN_MESSAGE =
  'Không được tự đổi trạng thái thanh toán hoặc Dạy thử của buổi do chính mình dạy.';

export function buildAdminRouteSessionForbiddenMessage(
  forbidden: readonly AdminRouteSessionChange[],
  options: { isOwnSession: boolean },
): string {
  const touchesOwnPayment =
    options.isOwnSession &&
    forbidden.some(
      (change) => change === 'teacherPaymentStatus' || change === 'coefficient',
    );
  if (touchesOwnPayment) {
    return OWN_SESSION_PAYMENT_FORBIDDEN_MESSAGE;
  }
  const labels = forbidden.map(
    (change) => ADMIN_ROUTE_SESSION_CHANGE_LABELS[change],
  );
  return `Kế toán chi chỉ đổi được trạng thái thanh toán gia sư và Dạy thử của buổi học; không đổi được: ${labels.join(', ')}.`;
}

export function assertAdminRouteSessionChangesAllowed(
  changes: Iterable<AdminRouteSessionChange>,
  rights: AdminRouteSessionEditRights,
  options: { isOwnSession: boolean },
): void {
  const forbidden = findForbiddenAdminRouteSessionChanges(changes, rights);
  if (forbidden.length > 0) {
    throw new ForbiddenException(
      buildAdminRouteSessionForbiddenMessage(forbidden, options),
    );
  }
}
