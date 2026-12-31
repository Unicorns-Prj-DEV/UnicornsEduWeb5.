"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import StaffCard from "@/components/admin/staff/StaffCard";
import { Badge } from "@/components/ui/badge";
import {
  UNIOJ_MENTOR_LINK_STATUS_LABELS,
  UNIOJ_MENTOR_USERNAME_PATTERN,
  type UniojMentorLinkStatus,
  type UniojMentorLinkView,
} from "@/dtos/unioj-mentor-link.dto";
import * as mentorLinkApi from "@/lib/apis/unioj-mentor-link.api";
import { useRefreshAuthSession } from "@/hooks/use-refresh-auth-session";
import { formatDateTime } from "@/lib/class.helpers";
import { getMutationErrorMessage } from "@/lib/mutation-feedback";
import {
  AUTH_FULL_PROFILE_QUERY_KEY,
  PROFILE_FULL_QUERY_KEY,
} from "@/lib/profile-full-query";
import {
  isUniojUnavailableError,
  toastUniojUnavailable,
} from "@/lib/unioj-student-sync-error";

const INPUT_CLASS =
  "min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-border-focus focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus/40";

const STATUS_VARIANTS: Record<UniojMentorLinkStatus, "success" | "warning" | "destructive" | "secondary"> = {
  linked: "success",
  pending: "warning",
  declined: "destructive",
  cancelled: "secondary",
};

type Props =
  | {
      mode: "self";
      staffId?: undefined;
      /**
       * Hồ sơ (bản DB lúc tải trang) chưa tính liên kết là đủ — vd gia sư bị gate đẩy về
       * `/user-profile` vì liên kết còn chờ. Lần `GET` này thấy «Đã liên kết» thì tải lại
       * session + hồ sơ để mở khoá ngay, không phải F5 lần nữa.
       */
      unlockWhenLinked?: boolean;
    }
  | { mode: "admin"; staffId: string; unlockWhenLinked?: undefined };

export const uniojMentorLinkQueryKey = (mode: Props["mode"], staffId?: string) =>
  ["unioj-mentor-link", mode, staffId ?? "me"] as const;

/**
 * Instance IT: nối nhân sự Gia sư với tài khoản OJ để nhận role unimentor.
 * LMS gửi yêu cầu, mentor bấm xác nhận trên OJ (chuông thông báo). Trạng thái đọc lại từ UNIOJ mỗi lần mở trang.
 * Ẩn hẳn khi tích hợp tắt (`enabled = false`).
 */
export default function UniojMentorLinkCard({ mode, staffId, unlockWhenLinked }: Props) {
  const queryClient = useQueryClient();
  const refreshAuthSession = useRefreshAuthSession();
  const queryKey = uniojMentorLinkQueryKey(mode, staffId);
  const [username, setUsername] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);

  const { data, isError, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () =>
      mode === "self"
        ? mentorLinkApi.getMyUniojMentorLink()
        : mentorLinkApi.getStaffUniojMentorLink(staffId),
    // UNIOJ không báo ngược: dò `GET` mỗi lần tải / mở lại trang (mount), không dò khi quay
    // lại tab — mentor tự bấm «Làm mới» sau khi xác nhận trên OJ.
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });

  // `undefined` = chưa có lần đọc nào; dùng để nhận ra chuyển sang «Đã liên kết» trong phiên.
  const prevStatusRef = useRef<UniojMentorLinkStatus | null | undefined>(undefined);
  const linkedHandledRef = useRef(false);
  useEffect(() => {
    if (!data) return;
    const status = data.link?.status ?? null;
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;
    if (status !== "linked" || linkedHandledRef.current) return;
    const becameLinked = prev !== undefined && prev !== "linked";
    if (!becameLinked && !unlockWhenLinked) return;
    linkedHandledRef.current = true;
    toast.success(`Đã liên kết tài khoản OJ «${data.link?.username ?? ""}».`);
    if (mode === "self") {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: PROFILE_FULL_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: AUTH_FULL_PROFILE_QUERY_KEY }),
        refreshAuthSession(),
      ]);
    }
  }, [data, mode, unlockWhenLinked, queryClient, refreshAuthSession]);

  const mutation = useMutation({
    mutationFn: (value: string) =>
      mode === "self"
        ? mentorLinkApi.requestMyUniojMentorLink({ username: value })
        : mentorLinkApi.requestStaffUniojMentorLink(staffId, { username: value }),
    onSuccess: (view: UniojMentorLinkView) => {
      queryClient.setQueryData(queryKey, view);
      setUsername("");
      // «Đã liên kết» ngay: toast + mở khoá do effect chuyển trạng thái lo.
      if (view.link?.status !== "linked") {
        toast.success(`Đã gửi yêu cầu liên kết tới «${view.link?.username ?? ""}».`, {
          description:
            mode === "self"
              ? "Đăng nhập OJ, bấm chuông thông báo và xác nhận để nhận role mentor."
              : "Nhân sự cần đăng nhập OJ, bấm chuông thông báo và xác nhận.",
        });
      }
    },
    onError: (error) => {
      if (isUniojUnavailableError(error)) {
        toastUniojUnavailable("Chưa gửi được yêu cầu liên kết.");
        return;
      }
      toast.error(getMutationErrorMessage(error, "Không gửi được yêu cầu liên kết OJ."));
    },
  });

  if (isError) {
    return (
      <StaffCard title="Tài khoản OJ (mentor)">
        <p className="text-sm text-error" role="alert">
          Không tải được trạng thái liên kết OJ.
        </p>
      </StaffCard>
    );
  }
  if (!data?.enabled) return null;

  const link = data.link;
  const isLinked = link?.status === "linked";

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = username.trim();
    if (!UNIOJ_MENTOR_USERNAME_PATTERN.test(value)) {
      setInputError("Tên đăng nhập OJ không được trống hoặc chứa khoảng trắng, /, \\, ?, #.");
      return;
    }
    mutation.mutate(value);
  };

  return (
    <StaffCard title="Tài khoản OJ (mentor)">
      <div className="space-y-3">
        {link ? (
          <div className="flex flex-col gap-2 rounded-xl border border-border-default bg-bg-secondary/40 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <p className="truncate font-medium text-text-primary">{link.username}</p>
              <p className="text-xs text-text-muted">
                {link.requestedAt ? `Gửi yêu cầu ${formatDateTime(link.requestedAt)}` : null}
                {link.decidedAt ? ` · Phản hồi ${formatDateTime(link.decidedAt)}` : null}
              </p>
              {isLinked && link.roleActive === false ? (
                <p className="text-xs text-warning">
                  Tài khoản đang không có role mentor (nhân sự nghỉ hoặc không còn là Gia sư).
                </p>
              ) : null}
            </div>
            <Badge variant={STATUS_VARIANTS[link.status]}>
              {UNIOJ_MENTOR_LINK_STATUS_LABELS[link.status]}
            </Badge>
          </div>
        ) : (
          <p className="text-text-muted">Chưa liên kết tài khoản OJ.</p>
        )}

        {data.stale ? (
          <p className="text-xs text-warning" role="status">
            Không đọc được OJ lúc này, đang hiện trạng thái lưu lúc{" "}
            {link ? formatDateTime(link.checkedAt) : "trước"}.
          </p>
        ) : null}

        {link?.status === "pending" ? (
          <p className="rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-text-secondary">
            {mode === "self" ? "Đăng nhập" : "Nhân sự cần đăng nhập"} OJ bằng tài khoản{" "}
            <strong>{link.username}</strong>, bấm chuông thông báo
            {data.confirmUrl ? " (hoặc «Mở trang xác nhận trên OJ»)" : ""} và xác nhận liên kết.
            Sau đó quay lại đây bấm «Làm mới».
          </p>
        ) : null}

        {!data.eligible && !isLinked ? (
          <p className="text-xs text-text-muted">
            Chỉ nhân sự đang hoạt động và có role Gia sư mới gửi được yêu cầu liên kết.
          </p>
        ) : null}

        {link?.status === "pending" && data.confirmUrl ? (
          <a
            href={data.confirmUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-medium text-text-inverse hover:bg-primary/90 sm:w-auto"
          >
            Mở trang xác nhận trên OJ
          </a>
        ) : null}

        {data.eligible && !isLinked ? (
          <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <label className="flex flex-1 flex-col gap-1 text-sm text-text-secondary">
              <span className="sr-only">Tên đăng nhập OJ</span>
              <input
                name="unioj_mentor_username"
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={150}
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  setInputError(null);
                }}
                placeholder="Tên đăng nhập trên OJ"
                aria-invalid={Boolean(inputError)}
                className={INPUT_CLASS}
              />
              {inputError ? (
                <span className="text-xs text-error">{inputError}</span>
              ) : (
                <span className="text-xs text-text-muted">
                  Lấy ở trang hồ sơ OJ (oj.uniedu.vn/user/&lt;tên&gt;).
                </span>
              )}
            </label>
            <button
              type="submit"
              disabled={mutation.isPending || username.trim().length === 0}
              className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-text-inverse hover:bg-primary/90 disabled:opacity-50"
            >
              {mutation.isPending
                ? "Đang gửi…"
                : link?.status === "pending"
                  ? "Gửi lại yêu cầu"
                  : "Gửi yêu cầu liên kết"}
            </button>
          </form>
        ) : null}

        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="min-h-11 rounded-xl border border-border-default px-4 py-2 text-sm text-text-secondary hover:bg-bg-secondary/40 disabled:opacity-50"
        >
          {isFetching ? "Đang làm mới…" : "Làm mới"}
        </button>
      </div>
    </StaffCard>
  );
}
