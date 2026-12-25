"use client";

import { PencilSquareIcon, UserMinusIcon } from "@heroicons/react/24/outline";
import type { MouseEvent } from "react";
import { cn } from "@/lib/utils";

type Props = {
  studentName: string;
  /** «Điều chỉnh gói» (`PATCH /class/:id/student-tuition`). */
  canEditPackage: boolean;
  /** «Nghỉ học» (`PATCH /class/:id/students`). */
  canStopLearning: boolean;
  onEditPackage: () => void;
  onStopLearning: () => void;
  /** Đang lưu «Nghỉ học» của chính dòng này. */
  stopPending?: boolean;
  /** Đang lưu «Nghỉ học» của dòng khác — khoá nút để tránh ghi roster chồng nhau. */
  stopDisabled?: boolean;
  /** `mobile`: nút có nhãn, chạm 36px; `desktop`: nút icon trong cột «Thao tác». */
  layout: "mobile" | "desktop";
  className?: string;
};

/**
 * Thao tác từng học sinh trên roster chi tiết lớp cho Admin / Trưởng phòng Sale
 * & CSKH / Kế toán thu (gói học phí riêng) và Admin / Trưởng phòng (nghỉ học).
 * Dùng ở workspace `/staff/classes/:id`; page tự hỏi xác nhận trước khi «Nghỉ học».
 */
export default function ClassStudentHeadActions({
  studentName,
  canEditPackage,
  canStopLearning,
  onEditPackage,
  onStopLearning,
  stopPending = false,
  stopDisabled = false,
  layout,
  className,
}: Props) {
  if (!canEditPackage && !canStopLearning) return null;

  const stop = (handler: () => void) => (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    handler();
  };
  const isMobile = layout === "mobile";

  return (
    <div
      className={cn(
        isMobile ? "flex flex-wrap gap-2" : "flex justify-end gap-1.5",
        className,
      )}
    >
      {canEditPackage ? (
        <button
          type="button"
          onClick={stop(onEditPackage)}
          className={cn(
            "inline-flex items-center rounded-md border border-border-default bg-bg-surface text-text-primary transition-colors hover:bg-bg-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus",
            isMobile
              ? "min-h-9 gap-1.5 px-2.5 py-1 text-xs font-medium"
              : "size-8 justify-center",
          )}
          aria-label={isMobile ? undefined : `Điều chỉnh gói học phí của ${studentName}`}
          title="Điều chỉnh gói học phí"
        >
          <PencilSquareIcon className="size-3.5" aria-hidden />
          {isMobile ? "Điều chỉnh gói" : null}
        </button>
      ) : null}
      {canStopLearning ? (
        <button
          type="button"
          onClick={stop(onStopLearning)}
          disabled={stopPending || stopDisabled}
          className={cn(
            "inline-flex items-center rounded-md border border-error/30 bg-error/5 text-error transition-colors hover:bg-error/10 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus",
            isMobile
              ? "min-h-9 gap-1.5 px-2.5 py-1 text-xs font-medium"
              : "size-8 justify-center",
          )}
          aria-label={isMobile ? undefined : `Chuyển ${studentName} sang nghỉ học lớp này`}
          title="Nghỉ học"
        >
          <UserMinusIcon className="size-3.5" aria-hidden />
          {isMobile ? (stopPending ? "Đang lưu…" : "Nghỉ học") : null}
        </button>
      ) : null}
    </div>
  );
}
