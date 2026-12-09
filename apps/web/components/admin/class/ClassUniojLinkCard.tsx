"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import ClassCard from "@/components/admin/class/ClassCard";
import { confirmUnsavedClose, useConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  ResponsiveActionFooter,
  ResponsiveDialog,
  ResponsiveDialogBody,
} from "@/components/ui/ResponsiveDialog";
import UpgradedSelect from "@/components/ui/UpgradedSelect";
import {
  CLASS_UNIOJ_LINK_MODE_LABELS,
  CLASS_UNIOJ_LINK_MODE_OPTIONS,
  type ClassDetail,
  type ClassUniojLinkMode,
} from "@/dtos/class.dto";
import * as classApi from "@/lib/apis/class.api";
import { useAppConfig } from "@/lib/hooks/useAppConfig";
import { getMutationErrorMessage } from "@/lib/mutation-feedback";
import { classKeys } from "@/lib/query-keys";

/** Cùng luật backend (`parseUniojOrganizationUrl`): /organization/<số>-<tên>. */
const UNIOJ_ORGANIZATION_URL_PATTERN = /\/organization\/\d+-[A-Za-z0-9_-]+/;

const INPUT_CLASS =
  "min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-border-focus focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus/40";

const MODE_HINTS: Record<ClassUniojLinkMode, string> = {
  role: "Học sinh chính thức của lớp được role unistudent trên OJ, không vào lớp OJ nào.",
  organization:
    "Học sinh chính thức được thêm vào lớp OJ theo link bên dưới, không gán role unistudent. Đổi link sau vẫn được.",
};

type Props = {
  classDetail: Pick<ClassDetail, "id" | "uniojLinkMode" | "uniojOrganizationUrl" | "course">;
  /** Admin + Trưởng ban Đào tạo + Trưởng phòng Sale & CSKH (cùng quyền Thông tin lớp). */
  canEdit: boolean;
};

/** Card **Liên kết OJ** trên trang chi tiết lớp — chỉ instance IT. */
export default function ClassUniojLinkCard({ classDetail, canEdit }: Props) {
  const { data: appConfig } = useAppConfig();
  const [open, setOpen] = useState(false);
  if (appConfig?.profile !== "it") return null;

  const mode = classDetail.uniojLinkMode ?? "role";
  const url = classDetail.uniojOrganizationUrl ?? null;
  // Không liên kết OJ (THPTQG) đặt ở cấp khoá; khi tắt, cài đặt của lớp không có hiệu lực.
  const courseUnlinked = classDetail.course?.uniojLinked === false;

  if (courseUnlinked) {
    return (
      <ClassCard title="Liên kết OJ">
        <p className="font-medium">Không liên kết OJ</p>
        <p className="mt-1 text-xs text-text-muted">
          Khoá {classDetail.course?.name ? `«${classDetail.course.name}» ` : ""}đã tắt Liên kết OJ
          (vd THPTQG): học sinh của lớp không được gán role unistudent, không thêm vào lớp OJ. Bật
          lại ở trang sửa khoá học.
        </p>
      </ClassCard>
    );
  }

  return (
    <ClassCard
      title="Liên kết OJ"
      action={
        canEdit ? (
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
      <p className="font-medium">{CLASS_UNIOJ_LINK_MODE_LABELS[mode]}</p>
      {mode === "organization" ? (
        url ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 block break-all text-xs text-primary underline-offset-2 hover:underline"
          >
            {url}
          </a>
        ) : (
          <p className="mt-1 text-xs text-error">Chưa có link lớp OJ.</p>
        )
      ) : null}
      <p className="mt-1 text-xs text-text-muted">{MODE_HINTS[mode]}</p>
      {open ? (
        <EditClassUniojLinkDialog
          classId={classDetail.id}
          initialMode={mode}
          initialUrl={url ?? ""}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </ClassCard>
  );
}

function EditClassUniojLinkDialog({
  classId,
  initialMode,
  initialUrl,
  onClose,
}: {
  classId: string;
  initialMode: ClassUniojLinkMode;
  initialUrl: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { confirm, dialog } = useConfirmDialog();
  const [mode, setMode] = useState<ClassUniojLinkMode>(initialMode);
  const [url, setUrl] = useState(initialUrl);
  const [urlError, setUrlError] = useState<string | null>(null);
  const isDirty = mode !== initialMode || url.trim() !== initialUrl;

  const mutation = useMutation({
    mutationFn: () =>
      classApi.updateClassUniojLink(classId, {
        mode,
        organization_url: mode === "organization" ? url.trim() : null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: classKeys.detail(classId) });
      toast.success("Đã lưu liên kết OJ của lớp.");
      onClose();
    },
    onError: (error) => {
      toast.error(getMutationErrorMessage(error, "Không lưu được liên kết OJ."));
    },
  });

  const requestClose = async () => {
    if (mutation.isPending) return;
    if (await confirmUnsavedClose(confirm, isDirty)) onClose();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mode === "organization" && !UNIOJ_ORGANIZATION_URL_PATTERN.test(url.trim())) {
      setUrlError(
        "Link lớp OJ phải có dạng https://oj.uniedu.vn/organization/<số>-<tên>.",
      );
      return;
    }
    setUrlError(null);
    mutation.mutate();
  };

  return (
    <>
      <ResponsiveDialog
        size="lg"
        labelledBy="edit-class-unioj-link-title"
        onBackdropClick={() => void requestClose()}
      >
        <div className="border-b border-border-default px-4 py-3 sm:px-6">
          <h2 id="edit-class-unioj-link-title" className="text-lg font-semibold text-text-primary">
            Liên kết OJ của lớp
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            Lưu xong, quyền OJ của học sinh trong lớp được đồng bộ lại.
          </p>
        </div>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <ResponsiveDialogBody className="space-y-4">
            <label className="flex flex-col gap-1 text-sm text-text-secondary">
              <span>Cách liên kết</span>
              <UpgradedSelect
                name="unioj-link-mode"
                value={mode}
                onValueChange={(value) => setMode(value as ClassUniojLinkMode)}
                options={CLASS_UNIOJ_LINK_MODE_OPTIONS}
                buttonClassName="min-h-11 rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary focus:border-border-focus focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                menuClassName="rounded-2xl border border-border-default bg-bg-surface p-1.5 shadow-2xl"
              />
              <span className="text-xs text-text-muted">{MODE_HINTS[mode]}</span>
            </label>
            {mode === "organization" ? (
              <label htmlFor="unioj-organization-url" className="flex flex-col gap-1 text-sm text-text-secondary">
                <span>
                  Link lớp OJ<span className="text-error"> *</span>
                </span>
                <input
                  id="unioj-organization-url"
                  name="organization_url"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://oj.uniedu.vn/organization/<số>-<tên>"
                  aria-invalid={Boolean(urlError)}
                  className={INPUT_CLASS}
                />
                {urlError ? <span className="text-xs text-error">{urlError}</span> : null}
              </label>
            ) : null}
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
