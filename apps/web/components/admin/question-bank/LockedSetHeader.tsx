"use client";

import { Lock } from "lucide-react";
import type { Question } from "@/dtos/question.dto";
import type { SharedMaterial } from "@/dtos/shared-material.dto";
import SetHeaderPreview from "./SetHeaderPreview";

/**
 * Phần đầu Bộ câu hỏi chỉ xem, cho người không sửa được bộ (`viewerCanModify`
 * false: gia sư / Trưởng ban Đào tạo mà bộ có câu của người khác). Vị trí trống
 * đánh số theo thứ tự câu trong bộ.
 */
export default function LockedSetHeader({
  set,
  moduleTitle,
  questions,
}: {
  set: SharedMaterial;
  moduleTitle?: string;
  /** Câu của bộ theo thứ tự bộ. */
  questions: Question[];
}) {
  const gapNumbers = new Map(questions.map((q, i) => [q.id, i + 1]));

  return (
    <div className="space-y-3">
      <p
        role="note"
        className="flex items-start gap-2 rounded-md border border-info/30 bg-info/5 px-3 py-2 text-xs text-text-primary"
      >
        <Lock className="mt-0.5 size-3.5 shrink-0 text-info" aria-hidden />
        <span>
          Bộ có câu của người khác nên chỉ đội chuyên môn của khoá hoặc Admin
          sửa phần đầu bộ, đổi thứ tự câu hay xoá bộ. Bạn vẫn thêm câu mới và
          chuyển câu của mình vào / ra bộ.
        </span>
      </p>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-xs font-medium text-text-muted">
            Tên (chỉ người soạn thấy)
          </dt>
          <dd className="break-words text-text-primary">{set.title}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs font-medium text-text-muted">Chuyên đề</dt>
          <dd className="break-words text-text-primary">
            {moduleTitle ?? "—"}
          </dd>
        </div>
      </dl>
      <div>
        <span className="mb-1 block text-xs font-medium text-text-muted">
          Phần đầu bộ
        </span>
        <SetHeaderPreview set={set} gapNumbers={gapNumbers} />
      </div>
    </div>
  );
}
