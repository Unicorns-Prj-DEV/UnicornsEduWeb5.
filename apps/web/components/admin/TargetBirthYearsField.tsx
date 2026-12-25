"use client";

import { Cake } from "lucide-react";
import { birthYearOptions, toggleBirthYear } from "@/lib/target-birth-years";

/**
 * «Năm sinh áp dụng» của lần giao trên Lớp test đầu vào: chọn nhiều năm sinh.
 * Không chọn năm nào = mọi học sinh thấy; học sinh chưa có năm sinh thấy mọi lần giao.
 */
export function TargetBirthYearsField({
  value,
  onChange,
}: {
  value: number[];
  onChange: (next: number[]) => void;
}) {
  const options = birthYearOptions(new Date().getFullYear(), value);
  return (
    <fieldset className="rounded-xl border border-border-default bg-bg-surface p-3">
      <legend className="sr-only">Năm sinh áp dụng</legend>
      <div className="flex items-start gap-3">
        <Cake className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-text-primary">Năm sinh áp dụng</p>
          <p className="mt-0.5 text-xs text-text-muted">
            Chỉ học sinh sinh năm đã chọn thấy bài test này. Không chọn = mọi học sinh;
            học sinh chưa khai năm sinh thấy mọi bài. Nhớ đổi năm mỗi năm học
            (vd đề 5→6 năm nay là {new Date().getFullYear() - 10}).
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((year) => {
          const selected = value.includes(year);
          return (
            <button
              key={year}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(toggleBirthYear(value, year))}
              className={
                selected
                  ? "min-h-9 cursor-pointer rounded-lg border border-primary bg-primary px-3 text-sm font-semibold text-text-inverse"
                  : "min-h-9 cursor-pointer rounded-lg border border-border-default px-3 text-sm text-text-secondary hover:bg-bg-secondary"
              }
            >
              {year}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
