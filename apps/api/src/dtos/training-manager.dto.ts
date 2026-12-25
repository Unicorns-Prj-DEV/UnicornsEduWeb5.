import { PaymentStatus } from 'generated/enums';

/**
 * Một lựa chọn trong dropdown «Quản lý lớp» (`GET /training-manager/options`).
 * 12/2026: chỉ còn `id` + `fullName` — bỏ `status` / `roles` vì picker không cần.
 */
export interface TrainingManagerStaffOptionDto {
  id: string;
  fullName: string;
}

export interface UpdateClassTrainingManagerDto {
  trainingManagerStaffId?: string | null;
  trainingManagerRatePercent?: number | null;
}

export interface TrainingManagerManagedClassDto {
  classId: string;
  className: string;
  /** % QLL hiện hành của lớp — áp cho buổi tạo mới. */
  trainingManagerRatePercent: number;
  monthTotal: number;
  pendingTotal: number;
}

export interface TrainingManagerManagedClassListDto {
  data: TrainingManagerManagedClassDto[];
  summary: {
    classCount: number;
    totalMonth: number;
    totalPending: number;
  };
}

export interface UpdateTrainingManagerSessionRateDto {
  trainingManagerRatePercent: number;
}

export interface TrainingManagerBulkPaymentStatusUpdateDto {
  sessionIds: string[];
  paymentStatus: PaymentStatus;
}

export interface TrainingManagerBulkPaymentStatusUpdateResultDto {
  staffId: string;
  requestedCount: number;
  updatedCount: number;
}

export interface TrainingManagerSessionAllowanceDto {
  sessionId: string;
  date: string;
  /**
   * Học phí cơ sở tính trợ cấp quản lý (tổng học phí buổi có mặt / nghỉ phép).
   * `null` khi người xem không phải Admin (24/12/2026).
   */
  sessionTuitionTotal: number | null;
  trainingManagerRatePercent: number;
  allowanceAmount: number;
  paymentStatus: PaymentStatus;
}
