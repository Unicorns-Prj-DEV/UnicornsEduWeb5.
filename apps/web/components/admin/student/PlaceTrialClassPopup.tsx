"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { confirmUnsavedClose, useConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  ResponsiveActionFooter,
  ResponsiveDialog,
  ResponsiveDialogBody,
} from "@/components/ui/ResponsiveDialog";
import UpgradedSelect, { type UpgradedSelectOption } from "@/components/ui/UpgradedSelect";
import type { StudentDetail, StudentTrialClassOption } from "@/dtos/student.dto";
import * as studentApi from "@/lib/apis/student.api";
import { getMutationErrorMessage } from "@/lib/mutation-feedback";

type Props = {
  open: boolean;
  onClose: () => void;
  student: StudentDetail;
  /** Instance IT: nhắc quyền UNIOJ đổi theo. */
  showUniojNote?: boolean;
};

const SELECT_BUTTON_CLASS =
  "rounded-md border border-border-default bg-bg-surface px-3 py-2.5 text-text-primary focus:border-border-focus focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus";

/** Lớp đang chạy học sinh đang học (bỏ membership đã gỡ và lớp đã kết thúc). */
function getRunningClasses(student: StudentDetail) {
  return (student.studentClasses ?? [])
    .filter((item) => item.status !== "inactive" && item.class?.status !== "ended")
    .map((item) => ({ id: item.class.id, name: item.class.name }));
}

/**
 * CSKH chốt / đổi lớp học thử (08/12/2026): chọn khoá → lớp → xác nhận. API xếp học sinh
 * vào đúng lớp đó (gỡ lớp đang chạy khác) và chuyển sang Học thử trong một transaction.
 * Không chỉnh học phí: học sinh nhận học phí mặc định của lớp.
 */
export default function PlaceTrialClassPopup({ open, onClose, student, showUniojNote }: Props) {
  const queryClient = useQueryClient();
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const isChange = student.learningStage === "trial";
  const runningClasses = useMemo(() => getRunningClasses(student), [student]);
  const currentClassIds = useMemo(
    () => new Set(runningClasses.map((item) => item.id)),
    [runningClasses],
  );

  const [pickedCourseId, setPickedCourseId] = useState<string | null>(null);
  const [classId, setClassId] = useState("");

  const {
    data: options = [],
    isLoading,
    isError,
  } = useQuery<StudentTrialClassOption[]>({
    queryKey: ["student", "trial-class-options"],
    queryFn: studentApi.getTrialClassOptions,
    enabled: open,
    staleTime: 60_000,
  });

  const courseOptions = useMemo<UpgradedSelectOption[]>(() => {
    const seen = new Map<string, string>();
    for (const item of options) seen.set(item.courseId, item.courseName);
    return Array.from(seen, ([value, label]) => ({ value, label }));
  }, [options]);

  // Mặc định mở đúng khoá của lớp đang học thử (nếu có).
  const defaultCourseId =
    options.find((item) => currentClassIds.has(item.id))?.courseId ?? "";
  const courseId = pickedCourseId ?? defaultCourseId;

  const classOptions = useMemo<UpgradedSelectOption[]>(
    () =>
      options
        .filter((item) => item.courseId === courseId)
        .map((item) => ({
          value: item.id,
          label: currentClassIds.has(item.id) ? `${item.name} (đang học)` : item.name,
          searchLabel: item.name,
          // Đã học thử đúng một lớp này → chọn lại không đổi gì. Học sinh test thì vẫn
          // chọn được lớp đang có để chốt học thử.
          disabled: isChange && currentClassIds.has(item.id) && runningClasses.length === 1,
        })),
    [options, courseId, currentClassIds, runningClasses.length, isChange],
  );

  const selectedClass = options.find((item) => item.id === classId) ?? null;
  const classesToRemove = runningClasses.filter((item) => item.id !== classId);
  const isDirty = pickedCourseId !== null || classId !== "";

  const placeMutation = useMutation({
    mutationFn: (targetClassId: string) =>
      studentApi.placeTrialClass(student.id, { class_id: targetClassId }),
    onSuccess: async () => {
      toast.success(isChange ? "Đã đổi lớp học thử." : "Đã chốt lớp học thử.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["student", "detail", student.id] }),
        queryClient.invalidateQueries({ queryKey: ["student", "list"] }),
        queryClient.invalidateQueries({ queryKey: ["class"] }),
      ]);
      onClose();
    },
    onError: (error: unknown) => {
      toast.error(getMutationErrorMessage(error, "Không thể xếp lớp học thử."));
    },
  });

  const requestClose = async () => {
    if (placeMutation.isPending) return;
    if (await confirmUnsavedClose(confirm, isDirty)) onClose();
  };

  const handleSubmit = async () => {
    if (!selectedClass) return;
    const ok = await confirm({
      title: isChange ? "Đổi lớp học thử?" : "Chốt lớp học thử?",
      description: (
        <span className="block space-y-1">
          <span className="block">
            {student.fullName} vào lớp <strong>{selectedClass.name}</strong> và chuyển sang giai
            đoạn <strong>Học thử</strong>.
          </span>
          {classesToRemove.length > 0 ? (
            <span className="block">
              Gỡ khỏi lớp: {classesToRemove.map((item) => item.name).join(", ")}.
            </span>
          ) : null}
        </span>
      ),
      confirmLabel: isChange ? "Đổi lớp" : "Chốt lớp",
      cancelLabel: "Xem lại",
    });
    if (ok) placeMutation.mutate(selectedClass.id);
  };

  if (!open) return null;

  return (
    <ResponsiveDialog onBackdropClick={() => void requestClose()} labelledBy="trial-class-title">
      {confirmDialog}
      <div className="border-b border-border-default px-4 py-4 sm:px-6">
        <h2 id="trial-class-title" className="text-lg font-semibold text-text-primary">
          {isChange ? "Đổi lớp học thử" : "Chốt lớp học thử"}
        </h2>
        <p className="text-sm text-text-secondary">{student.fullName}</p>
      </div>

      <ResponsiveDialogBody className="space-y-4">
        {runningClasses.length > 0 ? (
          <p className="text-sm text-text-secondary">
            Đang học: {runningClasses.map((item) => item.name).join(", ")}
          </p>
        ) : null}

        <label className="flex flex-col gap-1 text-sm text-text-secondary">
          <span>Khoá học</span>
          <UpgradedSelect
            name="trial-course"
            value={courseId}
            onValueChange={(value) => {
              setPickedCourseId(value);
              setClassId("");
            }}
            options={courseOptions}
            placeholder={isLoading ? "Đang tải…" : "Chọn khoá"}
            disabled={isLoading || isError}
            emptyStateLabel="Chưa có lớp đang chạy"
            buttonClassName={SELECT_BUTTON_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-sm text-text-secondary">
          <span>Lớp</span>
          <UpgradedSelect
            name="trial-class"
            value={classId}
            onValueChange={setClassId}
            options={classOptions}
            placeholder={courseId ? "Chọn lớp" : "Chọn khoá trước"}
            disabled={!courseId}
            searchable={classOptions.length > 8}
            noResultsLabel="Không có lớp khớp"
            emptyStateLabel="Khoá chưa có lớp đang chạy"
            buttonClassName={SELECT_BUTTON_CLASS}
          />
        </label>

        {isError ? (
          <p className="text-sm text-error">Không tải được danh sách lớp. Thử mở lại popup.</p>
        ) : null}

        <ul className="list-disc space-y-1 rounded-xl border border-border-default bg-bg-secondary/50 py-3 pl-8 pr-4 text-sm leading-6 text-text-secondary">
          <li>Học sinh chuyển sang giai đoạn Học thử.</li>
          <li>Lớp đang chạy khác bị gỡ; lớp đã kết thúc giữ nguyên.</li>
          <li>Học phí theo mặc định của lớp, không chỉnh ở đây.</li>
          {showUniojNote ? <li>Quyền UNIOJ (role, lớp OJ) tự cập nhật theo lớp mới.</li> : null}
        </ul>
      </ResponsiveDialogBody>

      <ResponsiveActionFooter>
        <button
          type="button"
          onClick={() => void requestClose()}
          disabled={placeMutation.isPending}
          className="min-h-11 rounded-lg border border-border-default px-4 py-2.5 text-sm font-medium text-text-secondary transition-colors hover:bg-bg-secondary disabled:opacity-60"
        >
          Huỷ
        </button>
        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={!selectedClass || placeMutation.isPending}
          className="min-h-11 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-text-inverse transition-colors hover:bg-[var(--ue-primary-hover)] disabled:opacity-60"
        >
          {placeMutation.isPending ? "Đang lưu…" : isChange ? "Đổi lớp" : "Chốt lớp"}
        </button>
      </ResponsiveActionFooter>
    </ResponsiveDialog>
  );
}
