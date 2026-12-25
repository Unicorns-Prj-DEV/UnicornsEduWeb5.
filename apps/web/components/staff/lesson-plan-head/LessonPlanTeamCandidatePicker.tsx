"use client";

import { useId, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDebounce } from "use-debounce";
import { Loader2, Plus, Search } from "lucide-react";
import StaffListPagination from "@/components/admin/staff/StaffListPagination";
import {
  ResponsiveActionFooter,
  ResponsiveDialog,
  ResponsiveDialogBody,
} from "@/components/ui/ResponsiveDialog";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  LessonPlanTeamCandidate,
  LessonPlanTeamCandidateParams,
} from "@/dtos/lesson-plan-team.dto";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import {
  lessonPlanTeamKeys,
  listLessonPlanTeamRoleCandidates,
} from "@/lib/apis/lesson-plan-team.api";
import { LESSON_PLAN_ROLE_LABEL } from "@/lib/staff.constants";

const PAGE_SIZE = 20;

type Props = {
  onPick: (candidate: LessonPlanTeamCandidate) => void;
  onClose: () => void;
  /** Đang bật role cho người này — khoá danh sách, hiện spinner trên dòng. */
  pendingStaffId?: string;
};

/**
 * Trưởng ban Chuyên môn chọn nhân sự đang hoạt động chưa có role Ban Chuyên
 * môn để bật role (25/12/2026). Backend lọc ứng viên (không Admin / role trưởng
 * / chính mình) và chỉ trả họ tên.
 */
export default function LessonPlanTeamCandidatePicker({
  onPick,
  onClose,
  pendingStaffId,
}: Props) {
  const titleId = useId();
  const descId = useId();
  const [searchInput, setSearchInput] = useState("");
  const [search] = useDebounce(searchInput.trim(), 300);
  const [page, setPage] = useState(1);
  const params: LessonPlanTeamCandidateParams = {
    page,
    limit: PAGE_SIZE,
    ...(search ? { search } : {}),
  };
  const { data, isLoading, isError } = useQuery({
    queryKey: lessonPlanTeamKeys.roleCandidates(params),
    queryFn: () => listLessonPlanTeamRoleCandidates(params),
    placeholderData: keepPreviousData,
  });
  useQueryErrorToast(isError, "Không tải được danh sách nhân sự.");
  const candidates = data?.data ?? [];
  const currentPage = data?.meta.page ?? page;
  const busy = Boolean(pendingStaffId);

  return (
    <ResponsiveDialog
      size="md"
      labelledBy={titleId}
      describedBy={descId}
      onBackdropClick={busy ? undefined : onClose}
    >
      <div className="border-b border-border-default px-4 py-3 sm:px-5">
        <h2 id={titleId} className="text-base font-semibold text-text-primary">
          Thêm nhân sự vào {LESSON_PLAN_ROLE_LABEL}
        </h2>
        <p id={descId} className="mt-1 text-sm text-text-secondary">
          Nhân sự đang hoạt động chưa có role {LESSON_PLAN_ROLE_LABEL}. Chọn một
          người để bật role; role khác của họ giữ nguyên.
        </p>
      </div>
      <ResponsiveDialogBody>
        <label className="flex min-h-11 items-center gap-2 rounded-md border border-border-default bg-bg-surface px-3 focus-within:ring-2 focus-within:ring-border-focus">
          <Search className="size-4 shrink-0 text-text-muted" aria-hidden />
          <span className="sr-only">Tìm nhân sự</span>
          <input
            type="search"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(1);
            }}
            placeholder="Theo họ tên…"
            className="min-w-0 flex-1 border-0 bg-transparent py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none"
          />
        </label>

        <ul
          className="mt-3 divide-y divide-border-subtle"
          aria-label="Ứng viên"
        >
          {isLoading
            ? Array.from({ length: 4 }, (_, index) => (
                <li key={index} className="py-3">
                  <Skeleton className="h-10 w-full" />
                </li>
              ))
            : candidates.map((candidate) => (
                <li key={candidate.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onPick(candidate)}
                    className="flex min-h-12 w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-bg-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className="min-w-0 flex-1 text-sm font-medium text-text-primary wrap-anywhere">
                      {candidate.fullName.trim() || "Nhân sự"}
                    </span>
                    {pendingStaffId === candidate.id ? (
                      <Loader2
                        className="size-4 shrink-0 animate-spin text-text-muted"
                        aria-label="Đang bật role"
                      />
                    ) : (
                      <Plus
                        className="size-4 shrink-0 text-text-muted"
                        aria-hidden
                      />
                    )}
                  </button>
                </li>
              ))}
        </ul>
        {!isLoading && candidates.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-muted">
            {search
              ? "Không có nhân sự khớp tìm kiếm."
              : "Không còn nhân sự nào để thêm."}
          </p>
        ) : null}
        <StaffListPagination
          page={currentPage}
          pageSize={PAGE_SIZE}
          total={data?.meta.total ?? 0}
          onPrevious={() => setPage(Math.max(1, currentPage - 1))}
          onNext={() => setPage(currentPage + 1)}
        />
      </ResponsiveDialogBody>
      <ResponsiveActionFooter className="min-[380px]:grid-cols-1 sm:flex sm:justify-end">
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className="min-h-11 w-full rounded-md border border-border-default bg-bg-surface px-4 py-2.5 text-sm font-medium text-text-primary transition-colors hover:bg-bg-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:py-2"
        >
          Đóng
        </button>
      </ResponsiveActionFooter>
    </ResponsiveDialog>
  );
}
