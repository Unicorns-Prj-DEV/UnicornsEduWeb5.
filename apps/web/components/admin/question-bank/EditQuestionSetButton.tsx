"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import SharedMaterialFormDialog from "@/components/admin/question-bank/SharedMaterialFormDialog";
import { useSharedMaterials } from "@/lib/hooks/useSharedMaterials";

/**
 * Bút sửa cả Bộ câu hỏi ngay trong tiết (thực hành / bài tập ôn nhẹ): mở đúng
 * dialog của ngân hàng — tên, phần đầu bộ, audio, câu trong bộ, «Xoá bộ».
 * Sửa ở đây là sửa bản gốc trong ngân hàng, mọi tiết dùng bộ đổi theo.
 */
export function EditQuestionSetButton({
  courseId,
  setId,
  title,
  className,
  confirmBeforeOpen,
  onClosed,
}: {
  courseId: string;
  setId: string;
  title: string;
  className?: string;
  /** Hỏi trước khi mở (vd. đề đã giao cho lớp); trả `false` để huỷ. */
  confirmBeforeOpen?: () => Promise<boolean>;
  /** Sau khi đóng dialog — làm mới dữ liệu tiết (tên bộ, câu trong bộ). */
  onClosed?: () => unknown;
}) {
  const [open, setOpen] = useState(false);
  const { data: sets } = useSharedMaterials(courseId);
  const set = sets?.find((item) => item.id === setId);

  const openDialog = async () => {
    if (confirmBeforeOpen && !(await confirmBeforeOpen())) return;
    setOpen(true);
  };

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={!set}
        onClick={() => void openDialog()}
        aria-label={`Sửa bộ ${title}`}
        title="Sửa bộ câu hỏi"
      >
        <Pencil className="size-4" aria-hidden />
      </button>
      {open && set ? (
        <SharedMaterialFormDialog
          courseId={courseId}
          material={set}
          onClose={() => {
            setOpen(false);
            void onClosed?.();
          }}
        />
      ) : null}
    </>
  );
}
