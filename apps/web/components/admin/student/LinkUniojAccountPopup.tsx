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
  /** Có giá trị = hồ sơ đã ghép, popup chuyển sang «Đổi tài khoản UNIOJ». */
  currentUsername?: string | null;
  onClose: () => void;
};

/**
 * Instance IT: ghép tài khoản UNIOJ học sinh tự tạo vào hồ sơ chưa có tài khoản (8.7 hướng A),
 * hoặc đổi tài khoản đã ghép sang tài khoản khác (`currentUsername`). Hỏi xác nhận trước khi gửi.
 */
export default function LinkUniojAccountPopup({
  studentId,
  studentName,
  currentUsername,
  onClose,
}: Props) {
  const queryClient = useQueryClient();
  const { confirm, dialog } = useConfirmDialog();
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const trimmed = username.trim();
  const isDirty = trimmed.length > 0;
  const isChange = Boolean(currentUsername);
  const verb = isChange ? "đổi" : "ghép";

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = { username: trimmed };
      if (!isChange) {
        const result = await studentApi.linkStudentUniojAccount(studentId, payload);
        return { ...result, previousUniojUsername: null as string | null };
      }
      return studentApi.changeStudentUniojAccount(studentId, payload);
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["student", "detail", studentId] });
      if (result.previousUniojUsername) {
        toast.success(
          `Đã đổi tài khoản UNIOJ «${result.previousUniojUsername}» → «${result.uniojUsername}».`,
          {
            description: result.accessSyncQueued
              ? "Tài khoản cũ đang được gỡ role và lớp OJ do LMS thêm; tài khoản mới đồng bộ theo LMS."
              : "Đồng bộ quyền OJ đang tắt: tài khoản cũ chưa bị gỡ quyền, cần gỡ tay trên OJ.",
          },
        );
      } else {
        toast.success(`Đã ghép tài khoản UNIOJ «${result.uniojUsername}».`, {
          description: result.accessSyncQueued
            ? "Quyền OJ của học sinh đang được đồng bộ theo LMS."
            : "Đồng bộ quyền OJ đang tắt; quyền sẽ cập nhật khi bật đồng bộ.",
        });
      }
      onClose();
    },
    onError: (mutationError) => {
      toast.error(getMutationErrorMessage(mutationError, `Không ${verb} được tài khoản UNIOJ.`));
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
    if (currentUsername && currentUsername.toLowerCase() === trimmed.toLowerCase()) {
      setError("Học sinh đang dùng đúng tài khoản này.");
      return;
    }
    setError(null);
    const ok = await confirm(
      currentUsername
        ? {
            title: "Đổi tài khoản UNIOJ?",
            description: (
              <>
                Học sinh <strong>{studentName}</strong> chuyển từ <strong>{currentUsername}</strong>{" "}
                sang <strong>{trimmed}</strong>. Tài khoản <strong>{currentUsername}</strong> sẽ bị
                gỡ role unistudent và rời các lớp OJ do LMS thêm (lớp em tự vào giữ nguyên); LMS
                không quản tài khoản đó nữa.
              </>
            ),
            confirmLabel: "Đổi",
            variant: "destructive",
          }
        : {
            title: "Ghép tài khoản UNIOJ?",
            description: (
              <>
                Gắn tài khoản <strong>{trimmed}</strong> vào học sinh <strong>{studentName}</strong>.
                Sau khi ghép, LMS quản role và lớp OJ của tài khoản này.
              </>
            ),
            confirmLabel: "Ghép",
          },
    );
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
            {isChange ? "Đổi tài khoản UNIOJ" : "Ghép tài khoản UNIOJ"}
          </h2>
          <p id="link-unioj-account-desc" className="mt-1 text-sm text-text-secondary">
            {isChange ? (
              <>
                Đang gắn <strong className="text-text-primary">{currentUsername}</strong>. Dùng khi
                tài khoản thật của em là tài khoản khác (vd LMS lỡ tạo tài khoản trùng). Mật khẩu và
                lịch sử nộp bài của tài khoản mới giữ nguyên.
              </>
            ) : (
              "Cho học sinh đã tự có tài khoản trên OJ nhưng chưa gắn với LMS. Mật khẩu và lịch sử nộp bài giữ nguyên."
            )}
          </p>
        </div>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <ResponsiveDialogBody className="space-y-3">
            <label className="flex flex-col gap-1 text-sm text-text-secondary">
              <span>
                {isChange ? "Tên đăng nhập OJ mới" : "Tên đăng nhập trên OJ"}
                <span className="text-error"> *</span>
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
              Khi đồng bộ OJ bật, role unistudent và lớp OJ của tài khoản này sẽ theo giai đoạn học
              và lớp đang học trên LMS (vd nghỉ học thì bị gỡ role và rời mọi lớp OJ).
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
              {mutation.isPending
                ? isChange
                  ? "Đang đổi…"
                  : "Đang ghép…"
                : isChange
                  ? "Đổi tài khoản"
                  : "Ghép tài khoản"}
            </button>
          </ResponsiveActionFooter>
        </form>
      </ResponsiveDialog>
      {dialog}
    </>
  );
}
