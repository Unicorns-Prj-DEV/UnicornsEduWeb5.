"use client";

import { BLANK_EXPLANATION_MAX_LENGTH } from "@/dtos/question.dto";

/**
 * Ô giải thích riêng của một ô trống (chữ thường). Học sinh thấy ngay dưới ô
 * đó khi xem lại bài đã công bố kết quả. Để trống = ô không có giải thích.
 */
export default function BlankExplanationInput({
  blank,
  value,
  onChange,
}: {
  /** Vị trí ô (0-based). */
  blank: number;
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-text-muted">
        Giải thích ô 【{blank + 1}】 (tuỳ chọn)
      </span>
      <textarea
        value={value}
        rows={2}
        maxLength={BLANK_EXPLANATION_MAX_LENGTH}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Vì sao chọn đáp án này..."
        className="block w-full resize-y rounded-md border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-border-focus focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
      />
    </label>
  );
}
