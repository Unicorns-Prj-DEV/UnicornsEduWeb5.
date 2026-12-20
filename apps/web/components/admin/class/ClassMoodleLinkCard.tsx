"use client";

import { useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import ClassCard from "@/components/admin/class/ClassCard";
import { confirmUnsavedClose, useConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  ResponsiveActionFooter,
  ResponsiveDialog,
  ResponsiveDialogBody,
} from "@/components/ui/ResponsiveDialog";
import type { ClassDetail } from "@/dtos/class.dto";
import { MOODLE_COURSE_URL_EXAMPLE, MOODLE_COURSE_URLS_MAX } from "@/dtos/moodle-student-sync.dto";
import * as classApi from "@/lib/apis/class.api";
import { useAppConfig } from "@/lib/hooks/useAppConfig";
import { useMoodleStudentSyncStatus } from "@/lib/hooks/useMoodleStudentSyncStatus";
import {
  cleanMoodleCourseUrls as cleanUrls,
  parseMoodleCourseId,
  validateMoodleCourseUrls,
} from "@/lib/moodle-course-urls";
import { getMutationErrorMessage } from "@/lib/mutation-feedback";
import { classKeys } from "@/lib/query-keys";

const INPUT_CLASS =
  "min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-border-focus focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus/40";

const HINT =
  "Học sinh đang học lớp được ghi danh vào các khoá Moodle này; rời lớp thì treo ghi danh, Nghỉ học thì treo mọi ghi danh.";

type Props = {
  classDetail: Pick<ClassDetail, "id" | "moodleCourseUrls">;
  /** Admin + Trưởng ban Đào tạo + Trưởng phòng Sale & CSKH (cùng quyền Thông tin lớp). */
  canEdit: boolean;
};

/**
 * Card **Liên kết Moodle** trên trang chi tiết lớp — chỉ instance IT. Mỗi lớp gắn khoá Moodle
 * THPTQG riêng (vd lớp A → id=2 cơ bản, lớp B → id=3 nâng cao).
 */
export default function ClassMoodleLinkCard({ classDetail, canEdit }: Props) {
  const { data: appConfig } = useAppConfig();
  const moodleStatus = useMoodleStudentSyncStatus(canEdit);
  const [open, setOpen] = useState(false);
  if (appConfig?.profile !== "it") return null;

  const urls = classDetail.moodleCourseUrls ?? [];
  // Công tắc Moodle tắt: chỉ hiện khi lớp đã có link (để biết cấu hình), không cho sửa.
  const canEditNow = canEdit && moodleStatus.enabled;
  if (!canEditNow && urls.length === 0) return null;

  return (
    <ClassCard
      title="Liên kết Moodle"
      action={
        canEditNow ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-md border border-border-default bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-primary transition-colors duration-200 hover:bg-bg-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:min-h-0 sm:w-auto"
          >
            Chỉnh sửa
          </button>
        ) : null
      }
    >
      {urls.length > 0 ? (
        <ul className="space-y-0.5">
          {urls.map((url) => {
            const id = parseMoodleCourseId(url);
            return (
              <li key={url} className="flex flex-wrap items-baseline gap-x-1.5">
                {id !== null ? (
                  <span className="text-xs font-medium text-text-primary">Khoá #{id}</span>
                ) : null}
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-w-0 break-all text-xs text-primary underline-offset-2 hover:underline"
                >
                  {url}
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="font-medium">Chưa gắn khoá Moodle</p>
      )}
      <p className="mt-1 text-xs text-text-muted">{HINT}</p>
      {canEdit && !moodleStatus.enabled && !moodleStatus.isLoading ? (
        <p className="mt-1 text-xs text-text-muted">Đồng bộ Moodle đang tắt, chưa sửa được.</p>
      ) : null}
      {open ? (
        <EditClassMoodleLinkDialog
          classId={classDetail.id}
          initialUrls={urls}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </ClassCard>
  );
}

function EditClassMoodleLinkDialog({
  classId,
  initialUrls,
  onClose,
}: {
  classId: string;
  initialUrls: string[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { confirm, dialog } = useConfirmDialog();
  const [urls, setUrls] = useState<string[]>(initialUrls.length > 0 ? initialUrls : [""]);
  const [urlErrors, setUrlErrors] = useState<(string | null)[]>([]);
  const isDirty = cleanUrls(urls).join("\n") !== cleanUrls(initialUrls).join("\n");
  const canAddRow = urls.length < MOODLE_COURSE_URLS_MAX;
  const removesCourse =
    initialUrls.length > 0 &&
    initialUrls.some((url) => !cleanUrls(urls).includes(url.trim()));

  const mutation = useMutation({
    mutationFn: () => classApi.updateClassMoodleLink(classId, { course_urls: cleanUrls(urls) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: classKeys.detail(classId) });
      toast.success("Đã lưu liên kết Moodle của lớp.");
      onClose();
    },
    onError: (error) => {
      toast.error(getMutationErrorMessage(error, "Không lưu được liên kết Moodle."));
    },
  });

  const updateUrl = (index: number, value: string) => {
    setUrls((current) => current.map((url, i) => (i === index ? value : url)));
    setUrlErrors((current) => current.map((error, i) => (i === index ? null : error)));
  };

  const removeUrl = (index: number) => {
    setUrls((current) => {
      const next = current.filter((_, i) => i !== index);
      return next.length > 0 ? next : [""];
    });
    setUrlErrors((current) => current.filter((_, i) => i !== index));
  };

  const addUrl = () => {
    if (!canAddRow) return;
    setUrls((current) => [...current, ""]);
  };

  const requestClose = async () => {
    if (mutation.isPending) return;
    if (await confirmUnsavedClose(confirm, isDirty)) onClose();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const errors = validateMoodleCourseUrls(urls);
    setUrlErrors(errors);
    if (errors.some(Boolean)) return;
    mutation.mutate();
  };

  return (
    <>
      <ResponsiveDialog
        size="lg"
        labelledBy="edit-class-moodle-link-title"
        onBackdropClick={() => void requestClose()}
      >
        <div className="border-b border-border-default px-4 py-3 sm:px-6">
          <h2 id="edit-class-moodle-link-title" className="text-lg font-semibold text-text-primary">
            Liên kết Moodle của lớp
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            Lưu xong, quyền Moodle của học sinh trong lớp được đồng bộ lại.
          </p>
        </div>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <ResponsiveDialogBody className="space-y-4">
            <fieldset className="flex flex-col gap-2 text-sm text-text-secondary">
              <legend className="mb-1">
                Link khoá Moodle
                <span className="ml-1 text-xs text-text-muted">
                  (tối đa {MOODLE_COURSE_URLS_MAX}; để trống = không cấp khoá Moodle nào)
                </span>
              </legend>
              {urls.map((url, index) => {
                const error = urlErrors[index] ?? null;
                const inputId = `moodle-course-url-${index}`;
                return (
                  <div key={index} className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <label htmlFor={inputId} className="sr-only">
                        Link khoá Moodle {index + 1}
                      </label>
                      <input
                        id={inputId}
                        name="course_urls"
                        type="url"
                        inputMode="url"
                        autoComplete="off"
                        spellCheck={false}
                        value={url}
                        onChange={(event) => updateUrl(index, event.target.value)}
                        placeholder={MOODLE_COURSE_URL_EXAMPLE}
                        aria-invalid={Boolean(error)}
                        className={`${INPUT_CLASS} min-w-0 flex-1`}
                      />
                      <button
                        type="button"
                        onClick={() => removeUrl(index)}
                        disabled={urls.length === 1 && !url}
                        aria-label={`Xoá link khoá Moodle ${index + 1}`}
                        className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-border-default text-text-muted hover:bg-bg-secondary/40 hover:text-error focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:opacity-40"
                      >
                        <X className="size-4" aria-hidden />
                      </button>
                    </div>
                    {error ? <span className="text-xs text-error">{error}</span> : null}
                  </div>
                );
              })}
              <button
                type="button"
                onClick={addUrl}
                disabled={!canAddRow}
                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border-default px-3 py-2 text-sm text-text-secondary hover:bg-bg-secondary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:opacity-50 sm:w-auto sm:self-start"
              >
                <Plus className="size-4" aria-hidden />
                Thêm khoá Moodle
              </button>
              <span className="text-xs text-text-muted">{HINT}</span>
              {removesCourse ? (
                <span className="text-xs text-warning">
                  Khoá Moodle bị bỏ khỏi danh sách sẽ bị treo ghi danh với học sinh của lớp (trừ khi
                  còn học lớp khác gắn khoá đó).
                </span>
              ) : null}
            </fieldset>
          </ResponsiveDialogBody>
          <ResponsiveActionFooter>
            <button
              type="button"
              onClick={() => void requestClose()}
              disabled={mutation.isPending}
              className="min-h-11 rounded-xl border border-border-default px-4 py-2 text-sm text-text-secondary hover:bg-bg-secondary/40 disabled:opacity-50"
            >
              Huỷ
            </button>
            <button
              type="submit"
              disabled={mutation.isPending || !isDirty}
              className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-text-inverse hover:bg-primary/90 disabled:opacity-50"
            >
              {mutation.isPending ? "Đang lưu…" : "Lưu"}
            </button>
          </ResponsiveActionFooter>
        </form>
      </ResponsiveDialog>
      {dialog}
    </>
  );
}
