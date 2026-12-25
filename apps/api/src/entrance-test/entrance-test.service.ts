import { Injectable, Optional } from '@nestjs/common';
import {
  LessonKind,
  StudentClassStatus,
  StudentLearningStage,
} from 'generated/enums';
import { Prisma } from '../../generated/client';
import { birthYearVisibleWhere } from './birth-year-filter';
import {
  ActionHistoryActor,
  ActionHistoryService,
} from 'src/action-history/action-history.service';
import { LmsProfileService } from 'src/lms-profile/lms-profile.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { StudentAccessSyncService } from 'src/student-access-sync/student-access-sync.service';

type Db = Prisma.TransactionClient | PrismaService;

/** Ghi lịch sử khi nạp ví tự đổi giai đoạn (CONTEXT: Tự lên chính thức khi nạp ví). */
export const AUTO_OFFICIAL_ON_TOPUP_DESCRIPTION =
  'Tự chuyển Học chính thức do nạp ví';

/** Giai đoạn tự lên Học chính thức khi có lần nạp ví dương. */
const PROMOTABLE_STAGES: ReadonlySet<StudentLearningStage> = new Set([
  StudentLearningStage.test,
  StudentLearningStage.trial,
]);

/**
 * Lớp test đầu vào (instance ENG, ADR 2026-12-24-eng-entrance-test-class):
 * hồ sơ mới ở giai đoạn test tự vào lớp được Admin đánh dấu; rời giai đoạn test
 * thì tự rời lớp. Nạp ví dương (mọi instance) tự chuyển test/trial → official.
 */
@Injectable()
export class EntranceTestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lmsProfile: LmsProfileService,
    private readonly actionHistory: ActionHistoryService,
    @Optional()
    private readonly studentAccessSync?: StudentAccessSyncService,
  ) {}

  /** Lớp test đầu vào chỉ có trên instance ENG. */
  get enabled(): boolean {
    return this.lmsProfile.config.profile === 'eng';
  }

  /** Mã Lớp test đầu vào của instance; `null` khi không phải ENG hoặc chưa lớp nào được đánh dấu. */
  async findClassId(db: Db = this.prisma): Promise<string | null> {
    if (!this.enabled) return null;
    const row = await db.class.findFirst({
      where: { isEntranceTest: true },
      select: { id: true },
    });
    return row?.id ?? null;
  }

  /**
   * Đích của Link test đầu vào: lớp test (null nếu tài khoản không có hồ sơ học
   * sinh đang trong lớp) + lần giao duy nhất học sinh thấy.
   * Năm sinh lọc còn đúng 1 lần giao luyện tập → `assignmentId` để web vào thẳng đề;
   * 0 hoặc nhiều lần giao → `assignmentId: null` (web về trang lớp để học sinh chọn).
   */
  async resolveForUser(
    userId: string,
  ): Promise<{ classId: string | null; assignmentId: string | null }> {
    const classId = await this.findClassId();
    if (!classId) return { classId: null, assignmentId: null };
    const row = await this.prisma.studentClass.findFirst({
      where: {
        classId,
        status: StudentClassStatus.active,
        student: { userId },
      },
      select: { classId: true, student: { select: { birthYear: true } } },
    });
    if (!row) return { classId: null, assignmentId: null };

    // Cùng điều kiện hiển thị với trang lớp của học sinh: chưa ẩn, tiết luyện tập
    // chưa lưu trữ, khớp Năm sinh áp dụng. Lấy tối đa 2 để biết có "đúng 1" không.
    const items = await this.prisma.classContentItem.findMany({
      where: {
        classId,
        hiddenAt: null,
        lesson: { kind: LessonKind.practice, archivedAt: null },
        ...birthYearVisibleWhere(row.student?.birthYear ?? null),
      },
      select: { id: true },
      take: 2,
    });
    return {
      classId: row.classId,
      assignmentId: items.length === 1 ? items[0].id : null,
    };
  }

  /**
   * Thêm hồ sơ mới tạo vào Lớp test đầu vào — chỉ hồ sơ đang ở giai đoạn test.
   * Chưa có lớp được đánh dấu → bỏ qua im lặng. Gọi trong transaction tạo hồ sơ.
   */
  async enrollNewStudents(
    tx: Prisma.TransactionClient,
    studentIds: Iterable<string>,
  ): Promise<void> {
    const ids = [...new Set(studentIds)].filter(Boolean);
    if (ids.length === 0) return;
    const classId = await this.findClassId(tx);
    if (!classId) return;

    const [testStudents, existing] = await Promise.all([
      tx.studentInfo.findMany({
        where: { id: { in: ids }, learningStage: StudentLearningStage.test },
        select: { id: true },
      }),
      tx.studentClass.findMany({
        where: { classId, studentId: { in: ids } },
        select: { studentId: true },
      }),
    ]);
    const already = new Set(existing.map((row) => row.studentId));
    const toAdd = testStudents
      .map((student) => student.id)
      .filter((id) => !already.has(id));
    if (toAdd.length === 0) return;

    await tx.studentClass.createMany({
      data: toAdd.map((studentId) => ({
        classId,
        studentId,
        status: StudentClassStatus.active,
      })),
    });
  }

  /** Rời Lớp test đầu vào (giữ bản ghi inactive để Kết quả còn hiện «Đã rời lớp»). */
  async leaveClass(
    tx: Prisma.TransactionClient,
    studentId: string,
  ): Promise<void> {
    const classId = await this.findClassId(tx);
    if (!classId) return;
    await tx.studentClass.updateMany({
      where: { classId, studentId, status: StudentClassStatus.active },
      data: { status: StudentClassStatus.inactive },
    });
  }

  /**
   * Đổi giai đoạn học → rời lớp test khi rời giai đoạn test (mọi đường: sửa tay,
   * Chốt lớp học thử, nạp ví). Đổi về lại test không tự vào lại.
   */
  async onLearningStageChanged(
    tx: Prisma.TransactionClient,
    studentId: string,
    from: StudentLearningStage,
    to: StudentLearningStage,
  ): Promise<void> {
    if (
      from === StudentLearningStage.test &&
      to !== StudentLearningStage.test
    ) {
      await this.leaveClass(tx, studentId);
    }
  }

  /**
   * Nạp ví dương (QR SePay, nạp thẳng đã duyệt, nạp tay) → học sinh test/trial tự
   * lên Học chính thức. Không tự học lại nếu đang nghỉ. Hoàn tiền buổi học KHÔNG gọi hàm này.
   * Trả `true` khi đã đổi giai đoạn.
   */
  async promoteOnWalletTopup(
    tx: Prisma.TransactionClient,
    params: {
      studentId: string;
      amount: number;
      actor?: ActionHistoryActor | null;
    },
  ): Promise<boolean> {
    if (!(params.amount > 0)) return false;
    const student = await tx.studentInfo.findUnique({
      where: { id: params.studentId },
      select: { id: true, learningStage: true },
    });
    if (!student || !PROMOTABLE_STAGES.has(student.learningStage)) {
      return false;
    }

    await tx.studentInfo.update({
      where: { id: student.id },
      data: { learningStage: StudentLearningStage.official },
    });
    await this.onLearningStageChanged(
      tx,
      student.id,
      student.learningStage,
      StudentLearningStage.official,
    );
    // Instance IT: giai đoạn đổi → quyền UNIOJ đổi theo như đổi tay.
    await this.studentAccessSync?.enqueueAccessSync(tx, [student.id]);
    await this.actionHistory.recordUpdate(tx, {
      actor: params.actor ?? null,
      entityType: 'student',
      entityId: student.id,
      description: AUTO_OFFICIAL_ON_TOPUP_DESCRIPTION,
      beforeValue: { learningStage: student.learningStage },
      afterValue: { learningStage: StudentLearningStage.official },
    });
    return true;
  }
}
