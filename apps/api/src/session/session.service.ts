import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  CreateMissedTeachingExplanationDto,
  SessionBulkPaymentStatusUpdateResult,
  SessionCreateDto,
  MissedTeachingAlertDto,
  MissedTeachingExplanationResponseDto,
  SessionUnpaidSummaryItem,
  SessionUpdateDto,
  UpdateMissedTeachingExplanationDto,
} from '../dtos/session.dto';
import {
  SessionPaymentStatus,
  StaffRole,
  UserRole,
} from '../../generated/enums';
import { hasAnyStaffRole } from '../common/staff-role-policy';
import { SALE_CS_HEAD_ROLE } from '../common/sale-cs-head-access';
import { ActionHistoryActor } from '../action-history/action-history.service';
import { SessionCreateService } from './session-create.service';
import { SessionDeleteService } from './session-delete.service';
import { SessionReportingService } from './session-reporting.service';
import { SessionUpdateService } from './session-update.service';
import { ReviewValidationOptions } from './session-validation.service';
import { SessionScheduleRulesService } from './session-schedule-rules.service';
import { MissedTeachingExplanationService } from './missed-teaching-explanation.service';
import {
  StaffClassAccess,
  StaffOperationsAccessService,
  assertNotFormerTeacherView,
  canWorkOnAllClassSessions,
} from '../staff-ops/staff-operations-access.service';

/**
 * Người xem **Cảnh báo chưa dạy** của mọi lớp (CONTEXT, 24/12/2026): Admin,
 * Kế toán chi, Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH. Chỉ nhóm này thấy
 * cảnh báo của **Slot chưa có gia sư**. Kế toán thu không xem cảnh báo.
 */
export const MISSED_TEACHING_ALERT_ALL_CLASS_VIEWER_ROLES = [
  StaffRole.admin,
  StaffRole.accountant_expense,
  StaffRole.training_head,
  SALE_CS_HEAD_ROLE,
] as const;

export const MISSED_TEACHING_ALERT_FORBIDDEN_MESSAGE =
  'Cảnh báo chưa dạy chỉ dành cho Admin, Kế toán chi, Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH, Quản lý lớp và gia sư của lớp.';

export interface StaffMissedTeachingAlertView {
  /** Chỉ cảnh báo của gia sư này (gia sư thường của lớp). */
  teacherId?: string;
  includeUnassignedSlots: boolean;
}

/**
 * Hợp quyền xem cảnh báo chưa dạy trên một lớp (route staff-ops):
 * người xem mọi lớp → mọi cảnh báo + slot chưa có gia sư; Quản lý lớp → mọi
 * gia sư của lớp (không gồm slot chưa có gia sư); gia sư → buổi của mình;
 * còn lại (Kế toán thu, CSKH, …) → 403.
 */
export function resolveStaffMissedTeachingAlertView(
  roles: readonly StaffRole[],
  access: Pick<
    StaffClassAccess,
    'isAdmin' | 'isClassTeacher' | 'isClassManager'
  >,
  actorStaffId: string,
): StaffMissedTeachingAlertView {
  if (
    access.isAdmin ||
    hasAnyStaffRole(roles, MISSED_TEACHING_ALERT_ALL_CLASS_VIEWER_ROLES)
  ) {
    return { includeUnassignedSlots: true };
  }
  if (access.isClassManager) {
    return { includeUnassignedSlots: false };
  }
  if (access.isClassTeacher) {
    return { teacherId: actorStaffId, includeUnassignedSlots: false };
  }
  throw new ForbiddenException(MISSED_TEACHING_ALERT_FORBIDDEN_MESSAGE);
}

@Injectable()
export class SessionService {
  constructor(
    private readonly sessionCreateService: SessionCreateService,
    private readonly sessionUpdateService: SessionUpdateService,
    private readonly sessionDeleteService: SessionDeleteService,
    private readonly sessionReportingService: SessionReportingService,
    private readonly sessionScheduleRulesService: SessionScheduleRulesService,
    private readonly missedTeachingExplanationService: MissedTeachingExplanationService,
    private readonly staffOperationsAccess: StaffOperationsAccessService,
  ) {}

  createSession(data: SessionCreateDto, actor?: ActionHistoryActor) {
    return this.sessionCreateService.createSession(data, actor);
  }

  createSessionForStaff(
    userId: string,
    roleType: UserRole,
    classId: string,
    data: Parameters<SessionCreateService['createSessionForStaff']>[3],
    actor?: ActionHistoryActor,
  ) {
    return this.sessionCreateService.createSessionForStaff(
      userId,
      roleType,
      classId,
      data,
      actor,
    );
  }

  resolveStaffSessionTeacherIdForUser(
    userId: string,
    roleType: UserRole,
    classId: string,
    requestedTeacherId: string | undefined,
  ) {
    return this.sessionCreateService.resolveStaffSessionTeacherIdForUser(
      userId,
      roleType,
      classId,
      requestedTeacherId,
    );
  }

  checkSessionScheduleMatchForStaff(
    userId: string,
    roleType: UserRole,
    classId: string,
    params: { date: string; startTime?: string; teacherId?: string },
  ) {
    return this.sessionCreateService.checkSessionScheduleMatchForStaff(
      userId,
      roleType,
      classId,
      params,
    );
  }

  async updateSession(
    data: SessionUpdateDto,
    actor?: ActionHistoryActor,
    reviewOptions?: ReviewValidationOptions,
  ) {
    // Kế toán chi (không phải Admin): chỉ phần được đổi đi tiếp; nội dung buổi
    // (khi hợp quyền gia sư / Quản lý lớp) kiểm đủ Nhận xét như staff-ops.
    const { payload, isAdmin } =
      await this.sessionUpdateService.prepareAdminRouteUpdate(data, actor);
    return this.sessionUpdateService.updateSession(
      payload,
      actor,
      isAdmin ? reviewOptions : {},
    );
  }

  updateSessionPaymentStatuses(
    sessionIds: string[],
    teacherPaymentStatus: SessionPaymentStatus,
    actor?: ActionHistoryActor,
  ): Promise<SessionBulkPaymentStatusUpdateResult> {
    return this.sessionUpdateService.updateSessionPaymentStatuses(
      sessionIds,
      teacherPaymentStatus,
      actor,
    );
  }

  updateSessionForStaff(
    userId: string,
    roleType: UserRole,
    sessionId: string,
    data: Parameters<SessionUpdateService['updateSessionForStaff']>[3],
    actor?: ActionHistoryActor,
  ) {
    return this.sessionUpdateService.updateSessionForStaff(
      userId,
      roleType,
      sessionId,
      data,
      actor,
    );
  }

  updateSessionAsTrainingHead(
    userId: string,
    roleType: UserRole,
    sessionId: string,
    data: Parameters<SessionUpdateService['updateSessionAsTrainingHead']>[3],
    actor?: ActionHistoryActor,
  ) {
    return this.sessionUpdateService.updateSessionAsTrainingHead(
      userId,
      roleType,
      sessionId,
      data,
      actor,
    );
  }

  deleteSession(id: string, actor?: ActionHistoryActor) {
    return this.sessionDeleteService.deleteSession(id, actor);
  }

  getSessionsByClassId(classId: string, month: string, year: string) {
    return this.sessionReportingService.getSessionsByClassId(
      classId,
      month,
      year,
    );
  }

  getSessionsByClassIdForStaff(
    userId: string,
    roleType: UserRole,
    classId: string,
    month: string,
    year: string,
  ) {
    return this.sessionReportingService.getSessionsByClassIdForStaff(
      userId,
      roleType,
      classId,
      month,
      year,
    );
  }

  getNextSessionOrdinal(classId: string, date: string, startTime?: string) {
    return this.sessionReportingService.getNextSessionOrdinal(
      classId,
      date,
      startTime,
    );
  }

  getNextSessionOrdinalForStaff(
    userId: string,
    roleType: UserRole,
    classId: string,
    date: string,
    startTime?: string,
  ) {
    return this.sessionReportingService.getNextSessionOrdinalForStaff(
      userId,
      roleType,
      classId,
      date,
      startTime,
    );
  }

  getSessionsByTeacherId(teacherId: string, month: string, year: string) {
    return this.sessionReportingService.getSessionsByTeacherId(
      teacherId,
      month,
      year,
    );
  }

  getUnpaidSessionsByTeacherId(
    teacherId: string,
    days?: number,
  ): Promise<SessionUnpaidSummaryItem[]> {
    return this.sessionReportingService.getUnpaidSessionsByTeacherId(
      teacherId,
      days,
    );
  }

  /**
   * Route admin — chỉ người xem mọi lớp (Admin, Kế toán chi, Trưởng ban Đào
   * tạo, Trưởng phòng Sale & CSKH) vào được → gồm cả Slot chưa có gia sư.
   */
  getMissedTeachingAlertsByClass(
    classId: string,
    days?: number,
  ): Promise<MissedTeachingAlertDto[]> {
    return this.sessionScheduleRulesService.getMissedTeachingAlertsByClass(
      classId,
      days,
      undefined,
      { includeUnassignedSlots: true },
    );
  }

  async getMissedTeachingAlertsByClassForStaff(
    userId: string,
    roleType: UserRole,
    classId: string,
    days?: number,
  ): Promise<MissedTeachingAlertDto[]> {
    const actor = await this.staffOperationsAccess.resolveClassViewerActor(
      userId,
      roleType,
    );
    const access = await this.staffOperationsAccess.resolveClassAccess(
      actor,
      classId,
    );
    // Gia sư đã nghỉ dạy lớp: cảnh báo chưa dạy là việc của gia sư đang dạy /
    // Quản lý lớp (ghi hộ) → 403, không rơi xuống nhánh thấy mọi gia sư.
    assertNotFormerTeacherView(access.mode);

    // #275: kiêm Quản lý lớp (#277: hoặc Trưởng ban Đào tạo) → thấy cảnh
    // báo của mọi gia sư trong lớp. 24/12/2026: Kế toán thu / CSKH → 403;
    // slot chưa có gia sư chỉ với người xem mọi lớp.
    const view = resolveStaffMissedTeachingAlertView(
      actor.roles,
      access,
      actor.id,
    );
    return this.sessionScheduleRulesService.getMissedTeachingAlertsByClass(
      classId,
      days,
      view.teacherId,
      { includeUnassignedSlots: view.includeUnassignedSlots },
    );
  }

  getMissedTeachingAlertsByTeacher(
    teacherId: string,
    days?: number,
  ): Promise<MissedTeachingAlertDto[]> {
    return this.sessionScheduleRulesService.getMissedTeachingAlertsByTeacher(
      teacherId,
      days,
    );
  }

  async createMissedTeachingExplanationForClass(
    classId: string,
    dto: CreateMissedTeachingExplanationDto,
    actor?: ActionHistoryActor,
  ): Promise<MissedTeachingExplanationResponseDto> {
    return this.missedTeachingExplanationService.createExplanationForClass(
      classId,
      dto,
      actor,
    );
  }

  async createMissedTeachingExplanationForStaff(
    userId: string,
    roleType: UserRole,
    classId: string,
    dto: CreateMissedTeachingExplanationDto,
    actor?: ActionHistoryActor,
  ): Promise<MissedTeachingExplanationResponseDto> {
    // Follow-up grill 13/11 — glossary «Giải trình vắng»: ai xếp được lịch bù
    // trên lớp thì mới giải trình được (cùng predicate #275). Admin / Quản lý
    // lớp: mọi gia sư của lớp; gia sư: chỉ buổi của mình; lớp khác → 403.
    const restrictTeacherId = await this.resolveMissedTeachingRestriction(
      userId,
      roleType,
      classId,
    );
    return this.missedTeachingExplanationService.createExplanationForClass(
      classId,
      dto,
      actor,
      restrictTeacherId ? { restrictTeacherId } : undefined,
    );
  }

  async updateMissedTeachingExplanation(
    id: string,
    dto: UpdateMissedTeachingExplanationDto,
    actor?: ActionHistoryActor,
  ): Promise<MissedTeachingExplanationResponseDto> {
    return this.missedTeachingExplanationService.updateExplanation(
      id,
      dto,
      actor,
    );
  }

  async updateMissedTeachingExplanationForStaff(
    userId: string,
    roleType: UserRole,
    id: string,
    dto: UpdateMissedTeachingExplanationDto,
    actor?: ActionHistoryActor,
  ): Promise<MissedTeachingExplanationResponseDto> {
    const classId =
      await this.missedTeachingExplanationService.getExplanationClassId(id);
    const restrictTeacherId = await this.resolveMissedTeachingRestriction(
      userId,
      roleType,
      classId,
    );
    return this.missedTeachingExplanationService.updateExplanation(
      id,
      dto,
      actor,
      restrictTeacherId ? { restrictTeacherId } : undefined,
    );
  }

  /**
   * Quyền giải trình vắng trên lớp = quyền xếp lịch bù (`resolveClassWorkAccess`,
   * #275). Trả `staffId` gia sư bị giới hạn, hoặc `null` khi làm được cho mọi
   * gia sư của lớp. Không thuộc lớp → 403.
   */
  private async resolveMissedTeachingRestriction(
    userId: string,
    roleType: UserRole,
    classId: string,
  ): Promise<string | null> {
    const access = await this.staffOperationsAccess.resolveClassWorkAccess(
      userId,
      roleType,
      classId,
    );
    if (canWorkOnAllClassSessions(access)) {
      return null;
    }
    return access.staffId;
  }
}
