"use client";

import { useId } from "react";
import { Switch } from "@/components/ui/switch";

type Props = {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
  className?: string;
};

/**
 * Toggle «Không cần điểm danh» của lớp (lớp quá đông — BE tự sinh Attendance
 * present cho mọi học sinh). Dùng chung cho dialog tạo lớp và sửa Thông tin lớp.
 * Admin + hai role trưởng được bật/tắt (24/12/2026).
 */
export default function ClassNoAttendanceField({
  checked,
  onCheckedChange,
  disabled,
  className,
}: Props) {
  const labelId = useId();
  const hintId = useId();
  return (
    <div className={className ?? "flex flex-col gap-1 text-sm md:col-span-2"}>
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border-default bg-bg-surface px-3 py-2">
        <div className="flex min-w-0 flex-col">
          <span id={labelId} className="font-medium text-text-primary">
            Không cần điểm danh
          </span>
          <span id={hintId} className="text-xs text-text-muted">
            Lớp quá đông — hệ thống tự sinh Attendance present cho mọi học sinh.
          </span>
        </div>
        <Switch
          checked={checked}
          onCheckedChange={onCheckedChange}
          disabled={disabled}
          aria-labelledby={labelId}
          aria-describedby={hintId}
        />
      </div>
    </div>
  );
}
