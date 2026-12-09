"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { confirmUnsavedClose, useConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  ResponsiveActionFooter,
  ResponsiveDialog,
  ResponsiveDialogBody,
} from "@/components/ui/ResponsiveDialog";
import { UNIOJ_USERNAME_PATTERN, UNIOJ_USERNAME_RULE } from "@/dtos/student.dto";
import * as studentApi from "@/lib/apis/student.api";
import { getMutationErrorMessage } from "@/lib/mutation-feedback";

const INPUT_CLASS =
  "min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-border-focus focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus/40";

type Props = {
  studentId: string;
  studentName: string;
  onClose: () => void;
};

/**
 * Ghép tài khoản UNIOJ học sinh tự tạo từ trước vào hồ sơ (instance IT, 8.7 hướng A).
 * Không gỡ ghép được trên LMS nên hỏi xác nhận trước khi gửi.
 */
export default function LinkUniojAccountPopup({ studentId, studentName, onClose }: Props) {
  const queryClient = useQueryClient();
  const { confirm, dialog } = useConfirmDialog();
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const trimmed = username.trim();
  const isDirty = trimmed.length > 0;

  const mutation = useMutation({
    mutationFn: () => studentApi.linkStudentUniojAccount(studentId, { username: trimmed }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["student", "detail", studentId] });
      toast.success(`Đã ghép tài khoản UNIOJ «${result.uniojUsername}».`, {
        description: result.accessSyncQueued
          ? "Quyền OJ của học sinh đang được đồng bộ theo LMS."
          : "Đồng bộ quyền OJ đang tắt; quyền sẽ cập nhật khi bật đồng bộ.",
      });
      onClose();
    },
    onError: (mutationError) => {
      toast.error(getMutationErrorMessage(mutationError, "Không ghép được tài khoản UNIOJ."));
    },
  });

  const requestClose = async () => {
    if (mutation.isPending) return;
    if (await confirmUnsavedClose(confirm, isDirty)) onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!UNIOJ_USERNAME_PATTERN.test(trimmed)) {
      setError(UNIOJ_USERNAME_RULE);
      return;
    }
    setError(null);
    const ok = await confirm({
      title: "Ghép tài khoản UNIOJ?",
      description: (
        <>
          Gắn tài khoản <strong>{trimmed}</strong> vào học sinh <strong>{studentName}</strong>.
          Sau khi ghép, LMS quản role và lớp OJ của tài khoản này; không gỡ ghép được trên LMS.
        </>
      ),
      confirmLabel: "Ghép",
    });
    if (ok) mutation.mutate();
  };

  return (
    <>
      <ResponsiveDialog
        size="md"
        labelledBy="link-unioj-account-title"
        describedBy="link-unioj-account-desc"
        onBackdropClick={() => void requestClose()}
      >
        <div className="border-b border-border-default px-4 py-3 sm:px-6">
          <h2 id="link-unioj-account-title" className="text-lg font-semibold text-text-primary">
            Ghép tài khoản UNIOJ
          </h2>
          <p id="link-unioj-account-desc" className="mt-1 text-sm text-text-secondary">
            Cho học sinh đã tự có tài khoản trên OJ nhưng chưa gắn với LMS. Mật khẩu và lịch sử nộp
            bài giữ nguyên.
          </p>
        </div>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <ResponsiveDialogBody className="space-y-3">
            <label className="flex flex-col gap-1 text-sm text-text-secondary">
              <span>
                Tên đăng nhập trên OJ<span className="text-error"> *</span>
              </span>
              <input
                name="unioj_username"
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={50}
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  setError(null);
                }}
                placeholder="vd minh.nguyen"
                aria-invalid={Boolean(error)}
                className={INPUT_CLASS}
              />
              {error ? (
                <span className="text-xs text-error">{error}</span>
              ) : (
                <span className="text-xs text-text-muted">
                  Lấy ở trang hồ sơ OJ của em (oj.uniedu.vn/user/&lt;tên&gt;). Không phân biệt hoa
                  thường.
                </span>
              )}
            </label>
            <p className="rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-text-secondary">
              Khi đồng bộ OJ bật, role unistudent và lớp OJ của em sẽ theo giai đoạn học và lớp đang
              học trên LMS (vd học chính thức mà chưa có lớp nào thì bị gỡ role).
            </p>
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
              {mutation.isPending ? "Đang ghép…" : "Ghép tài khoản"}
            </button>
          </ResponsiveActionFooter>
        </form>
      </ResponsiveDialog>
      {dialog}
    </>
  );
}
