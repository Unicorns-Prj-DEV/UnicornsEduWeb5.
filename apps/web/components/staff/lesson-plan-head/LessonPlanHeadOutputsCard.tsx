"use client";

import {
  LESSON_OUTPUT_STATUS_LABELS,
  LESSON_PAYMENT_STATUS_LABELS,
  lessonOutputStatusChipClass,
  lessonPaymentStatusChipClass,
} from "@/components/admin/lesson-plans/lessonTaskUi";
import type { LessonOutputStaffStatsResponse } from "@/dtos/lesson.dto";
import { formatVnCurrency, formatVnDate } from "@/lib/formatters";
import { cn } from "@/lib/utils";

const CHIP_CLASS =
  "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1";

function CountTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border-default bg-bg-secondary/40 px-3 py-2.5">
      <p className="text-xs text-text-muted">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums text-text-primary">
        {value}
      </p>
    </div>
  );
}

/**
 * Khối «Sản phẩm» Trưởng ban Chuyên môn thấy trên hồ sơ cấp dưới (12/2026, mục
 * 26): số output theo trạng thái + danh sách output kèm **chi phí từng output**
 * (công khai trong khu giáo án) và **trạng thái thanh toán chỉ đọc**. Không có
 * tổng chưa thanh toán (thu nhập cá nhân, #270 — backend trả `null`), không có
 * doanh thu / % chia doanh thu, không sửa trạng thái thanh toán.
 */
export default function LessonPlanHeadOutputsCard({
  stats,
}: {
  stats: LessonOutputStaffStatsResponse;
}) {
  const { summary, outputs } = stats;

  return (
    <section
      aria-labelledby="lesson-plan-head-outputs-title"
      className="rounded-xl border border-border-default bg-bg-surface p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h2
          id="lesson-plan-head-outputs-title"
          className="text-base font-semibold text-text-primary"
        >
          Sản phẩm
        </h2>
        <p className="text-xs text-text-muted">
          {summary.days} ngày gần nhất
        </p>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <CountTile label="Tổng" value={summary.outputCount} />
        <CountTile label="Hoàn thành" value={summary.completedOutputCount} />
        <CountTile label="Chưa xong" value={summary.pendingOutputCount} />
        <CountTile label="Huỷ" value={summary.cancelledOutputCount} />
      </div>

      {outputs.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-border-default p-4 text-center text-sm text-text-muted">
          Chưa có sản phẩm nào trong {summary.days} ngày qua.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-border-default" aria-label="Danh sách sản phẩm">
          {outputs.map((output) => (
            <li
              key={output.id}
              className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium leading-snug text-text-primary">
                  {output.lessonName}
                </p>
                <p className="mt-0.5 text-xs text-text-muted">
                  {formatVnDate(output.date)}
                  {output.task?.title ? ` · ${output.task.title}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                <span
                  className={cn(CHIP_CLASS, lessonOutputStatusChipClass(output.status))}
                >
                  {LESSON_OUTPUT_STATUS_LABELS[output.status]}
                </span>
                <span
                  className={cn(
                    CHIP_CLASS,
                    lessonPaymentStatusChipClass(output.paymentStatus),
                  )}
                >
                  {LESSON_PAYMENT_STATUS_LABELS[output.paymentStatus]}
                </span>
                <span className="text-sm font-medium tabular-nums text-text-primary">
                  {formatVnCurrency(output.cost)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
