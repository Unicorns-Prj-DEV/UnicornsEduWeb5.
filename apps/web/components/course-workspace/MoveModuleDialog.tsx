"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as classApi from "@/lib/apis/class.api";
import { courseKeys } from "@/lib/query-keys";
import { invalidateCoursePracticeLessonQueries } from "@/lib/query-invalidation";
import {
  ResponsiveActionFooter,
  ResponsiveDialog,
  ResponsiveDialogBody,
} from "@/components/ui/ResponsiveDialog";
import UpgradedSelect from "@/components/ui/UpgradedSelect";
import type { CourseModule } from "@/dtos/course-content.dto";

/** Giá trị select cho «đưa về gốc» (id thật không bao giờ rỗng). */
const ROOT_VALUE = "__root__";

/**
 * Chuyển chuyên đề vào một chuyên đề gốc khác, hoặc đưa chuyên đề con ra làm gốc.
 * Chỉ mở cho chuyên đề không có con (luật 2 tầng; backend chặn lại lần nữa).
 */
export function MoveModuleDialog({
  courseId,
  courseModule,
  modules,
  onClose,
  onMoved,
}: {
  courseId: string;
  courseModule: CourseModule;
  /** Mọi chuyên đề của khoá (để chọn cha đích). */
  modules: CourseModule[];
  onClose: () => void;
  /** Gọi sau khi chuyển thành công (vd bỏ draft thứ tự đang dở). */
  onMoved?: () => void;
}) {
  const queryClient = useQueryClient();
  const targets = modules.filter(
    (m) =>
      !m.parentId && m.id !== courseModule.id && m.id !== courseModule.parentId,
  );
  const options = [
    ...(courseModule.parentId
      ? [{ value: ROOT_VALUE, label: "Đưa ra ngoài — thành chuyên đề gốc" }]
      : []),
    ...targets.map((m) => ({ value: m.id, label: m.title, searchLabel: m.title })),
  ];
  const [target, setTarget] = useState(options[0]?.value ?? "");

  const moveMutation = useMutation({
    mutationFn: (parentId: string | null) =>
      classApi.updateModule(courseId, courseModule.id, { parentId }),
    onSuccess: () => {
      toast.success("Đã chuyển chuyên đề.");
      void invalidateCoursePracticeLessonQueries(queryClient, courseId);
      void queryClient.invalidateQueries({
        queryKey: courseKeys.module(courseId, courseModule.id),
      });
      onMoved?.();
      onClose();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      toast.error(err?.response?.data?.message || "Không thể chuyển chuyên đề.");
    },
  });

  const submit = () => {
    if (!target || moveMutation.isPending) return;
    moveMutation.mutate(target === ROOT_VALUE ? null : target);
  };

  return (
    <ResponsiveDialog
      labelledBy="move-module-title"
      onBackdropClick={() => {
        if (!moveMutation.isPending) onClose();
      }}
      size="sm"
    >
      <div className="border-b border-border-default px-4 py-3">
        <h3
          id="move-module-title"
          className="text-base font-semibold text-text-primary"
        >
          Chuyển chuyên đề “{courseModule.title}”
        </h3>
      </div>
      <ResponsiveDialogBody>
        {options.length === 0 ? (
          <p className="text-sm text-text-secondary">
            Khoá chưa có chuyên đề gốc nào khác để chuyển vào.
          </p>
        ) : (
          <div className="space-y-2">
            <label
              id="move-module-target-label"
              className="block text-sm font-medium text-text-primary"
            >
              Chuyển vào
            </label>
            <UpgradedSelect
              labelId="move-module-target-label"
              value={target}
              onValueChange={setTarget}
              options={options}
              searchable={options.length > 8}
            />
            <p className="text-xs text-text-muted">
              Tiết học đi theo chuyên đề. Lớp đang có tiết của chuyên đề sẽ thấy nó
              trong nhóm của chuyên đề cha mới.
            </p>
          </div>
        )}
      </ResponsiveDialogBody>
      <ResponsiveActionFooter>
        <button
          type="button"
          onClick={onClose}
          disabled={moveMutation.isPending}
          className="min-h-11 rounded-md border border-border-default px-3 py-2 text-sm font-medium text-text-secondary sm:min-h-10"
        >
          Huỷ
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={!target || moveMutation.isPending}
          className="min-h-11 rounded-md bg-primary px-3 py-2 text-sm font-medium text-text-inverse disabled:opacity-60 sm:min-h-10"
        >
          {moveMutation.isPending ? "Đang chuyển..." : "Chuyển"}
        </button>
      </ResponsiveActionFooter>
    </ResponsiveDialog>
  );
}
