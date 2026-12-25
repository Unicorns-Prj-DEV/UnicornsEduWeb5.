/** `GET /training-manager/options` (Admin, Trưởng ban Đào tạo, Trưởng phòng Sale & CSKH). */
export interface TrainingManagerStaffOption {
  id: string;
  fullName: string;
}

export interface ClassTrainingManager {
  id: string;
  fullName: string;
}

export interface UpdateClassTrainingManagerPayload {
  trainingManagerStaffId?: string | null;
  trainingManagerRatePercent?: number | null;
}

export interface TrainingManagerManagedClassItem {
  classId: string;
  className: string;
  /** % QLL hiện tại của lớp — áp cho buổi tạo mới, không đổi buổi cũ. */
  trainingManagerRatePercent: number;
  monthTotal: number;
  pendingTotal: number;
}

export interface TrainingManagerManagedClassListResponse {
  data: TrainingManagerManagedClassItem[];
  summary: {
    classCount: number;
    totalMonth: number;
    totalPending: number;
  };
}

export interface UpdateTrainingManagerSessionRatePayload {
  trainingManagerRatePercent: number;
}

export type TrainingManagerPaymentStatus = "pending" | "paid";

export interface TrainingManagerBulkPaymentStatusPayload {
  sessionIds: string[];
  paymentStatus: TrainingManagerPaymentStatus;
}

export interface TrainingManagerBulkPaymentStatusResult {
  staffId: string;
  requestedCount: number;
  updatedCount: number;
}

export interface TrainingManagerSessionAllowanceItem {
  sessionId: string;
  date: string;
  /** Học phí cơ sở của buổi — chỉ Admin thấy; role khác nhận `null` (24/12/2026). */
  sessionTuitionTotal: number | null;
  trainingManagerRatePercent: number;
  allowanceAmount: number;
  paymentStatus: TrainingManagerPaymentStatus;
}
