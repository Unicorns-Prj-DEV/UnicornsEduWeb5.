"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDebouncedCallback } from "use-debounce";
import { UserCheck } from "lucide-react";
import { StaffListTableSkeleton } from "@/components/admin/staff";
import StaffListPagination from "@/components/admin/staff/StaffListPagination";
import HeadCreateStaffButton from "@/components/staff/HeadCreateStaffButton";
import LessonPlanTeamCandidatePicker from "@/components/staff/lesson-plan-head/LessonPlanTeamCandidatePicker";
import { useLessonPlanRoleToggle } from "@/components/staff/lesson-plan-head/useLessonPlanRoleToggle";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import UpgradedSelect from "@/components/ui/UpgradedSelect";
import type { LessonPlanTeamListParams } from "@/dtos/lesson-plan-team.dto";
import type { StaffStatus } from "@/dtos/staff.dto";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { buildAdminLikePath } from "@/lib/admin-shell-paths";
import {
  lessonPlanTeamKeys,
  listLessonPlanTeamMembers,
} from "@/lib/apis/lesson-plan-team.api";
import {
  canRemoveLessonPlanRole,
  LESSON_PLAN_ROLE_LAST_ROLE_HINT,
} from "@/lib/lesson-plan-team-roles";
import { LESSON_PLAN_ROLE_LABEL } from "@/lib/staff.constants";

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 600;

const STATUS_OPTIONS: Array<{ value: "" | StaffStatus; label: string }> = [
  { value: "", label: "Tất cả trạng thái" },
  { value: "active", label: "Hoạt động" },
  { value: "inactive", label: "Ngừng hoạt động" },
];

/**
 * `/staff/staffs` cho Trưởng ban Chuyên môn (12/2026, mục 26): danh sách
 * **cấp dưới** (role Ban Chuyên môn, không phải chính mình / Admin / người
 * mang role trưởng) kèm số sản phẩm; bấm một người mở `/staff/staffs/:id`
 * (khối Sản phẩm). «Tạo nhân sự» chỉ gán được role Ban Chuyên môn.
 * 25/12/2026: công tắc mỗi dòng tắt role Ban Chuyên môn (người đó rời danh
 * sách), «Thêm vào đội» bật role cho nhân sự khác (`useLessonPlanRoleToggle`).
 * State lọc giữ cục bộ (không ghi URL) để không đụng tham số của danh sách
 * khác khi trang ghép nhiều khối theo hợp quyền.
 */
export default function LessonPlanHeadStaffPanel() {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"" | StaffStatus>("");
  const [page, setPage] = useState(1);
  const [pickingCandidate, setPickingCandidate] = useState(false);
  const roleToggle = useLessonPlanRoleToggle();
  const applySearch = useDebouncedCallback((value: string) => {
    setSearch(value.trim());
    setPage(1);
  }, SEARCH_DEBOUNCE_MS);

  const params: LessonPlanTeamListParams = {
    page,
    limit: PAGE_SIZE,
    ...(search ? { search } : {}),
    ...(status ? { status } : {}),
  };
  const { data, isLoading, isError } = useQuery({
    queryKey: lessonPlanTeamKeys.list(params),
    queryFn: () => listLessonPlanTeamMembers(params),
    placeholderData: keepPreviousData,
  });
  useQueryErrorToast(isError, "Không tải được đội Ban Chuyên môn.");

  const members = data?.data ?? [];
  const total = data?.meta.total ?? 0;
  const currentPage = data?.meta.page ?? page;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 bg-bg-primary p-3 pb-8 sm:p-6">
      <section className="rounded-xl border border-border-default bg-bg-surface p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-text-primary sm:text-2xl">
              Đội {LESSON_PLAN_ROLE_LABEL}
            </h1>
            <p className="mt-1 text-sm text-text-secondary">
              Cấp dưới của bạn: nhân sự {LESSON_PLAN_ROLE_LABEL} không giữ role
              trưởng. Mở một người để xem sản phẩm; tắt công tắc để gỡ role{" "}
              {LESSON_PLAN_ROLE_LABEL}. «Tạo nhân sự» chỉ gán được role{" "}
              {LESSON_PLAN_ROLE_LABEL}.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            <button
              type="button"
              onClick={() => setPickingCandidate(true)}
              className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-md border border-border-default bg-bg-surface px-4 py-2.5 text-sm font-medium text-text-primary transition-colors hover:bg-bg-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:w-auto sm:py-2"
            >
              <UserCheck className="size-4 shrink-0" aria-hidden />
              Thêm vào đội
            </button>
            <HeadCreateStaffButton
              invalidateQueryKeys={[lessonPlanTeamKeys.all]}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="search"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              applySearch(event.target.value);
            }}
            placeholder="Tìm theo họ tên"
            aria-label="Tìm cấp dưới theo họ tên"
            className="min-h-11 w-full rounded-md border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-border-focus focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus/40 sm:max-w-sm"
          />
          <div className="sm:w-56">
            <UpgradedSelect
              name="lesson-plan-team-status"
              ariaLabel="Lọc theo trạng thái"
              value={status}
              options={STATUS_OPTIONS}
              onValueChange={(next) => {
                setStatus(next as "" | StaffStatus);
                setPage(1);
              }}
            />
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-border-default bg-bg-surface p-3 shadow-sm sm:p-5">
        {isLoading ? (
          <StaffListTableSkeleton rows={5} />
        ) : members.length === 0 ? (
          <p className="py-8 text-center text-sm text-text-muted">
            {search || status
              ? "Không có cấp dưới khớp bộ lọc."
              : "Chưa có cấp dưới nào."}
          </p>
        ) : (
          <>
            <ul
              className="divide-y divide-border-default"
              aria-label="Cấp dưới"
            >
              {members.map((member) => {
                const removable = canRemoveLessonPlanRole(member);
                const pending = roleToggle.pendingStaffId === member.id;
                return (
                  <li key={member.id} className="flex items-center gap-2 py-1">
                    <Link
                      href={buildAdminLikePath(
                        "/staff",
                        `staffs/${encodeURIComponent(member.id)}`,
                      )}
                      className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-bg-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text-primary">
                          {member.fullName}
                        </p>
                        <p className="mt-0.5 text-xs text-text-muted">
                          {member.outputCount} sản phẩm
                        </p>
                        {removable ? null : (
                          <p className="mt-0.5 text-xs text-text-muted">
                            {LESSON_PLAN_ROLE_LAST_ROLE_HINT}
                          </p>
                        )}
                      </div>
                      <Badge
                        variant={
                          member.status === "active" ? "success" : "secondary"
                        }
                        className="shrink-0"
                      >
                        {member.status === "active"
                          ? "Hoạt động"
                          : "Ngừng hoạt động"}
                      </Badge>
                    </Link>
                    <div
                      className="flex min-h-11 min-w-11 shrink-0 items-center justify-center"
                      title={
                        removable ? undefined : LESSON_PLAN_ROLE_LAST_ROLE_HINT
                      }
                    >
                      <Switch
                        checked
                        disabled={!removable || roleToggle.isPending}
                        aria-label={`Role ${LESSON_PLAN_ROLE_LABEL} của ${member.fullName}`}
                        className={pending ? "animate-pulse" : undefined}
                        onCheckedChange={(next) => {
                          if (!next) void roleToggle.requestRemove(member);
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
            <StaffListPagination
              page={currentPage}
              pageSize={PAGE_SIZE}
              total={total}
              onPrevious={() => setPage(Math.max(1, currentPage - 1))}
              onNext={() => setPage(currentPage + 1)}
            />
          </>
        )}
      </section>

      {pickingCandidate ? (
        <LessonPlanTeamCandidatePicker
          pendingStaffId={roleToggle.pendingStaffId}
          onClose={() => setPickingCandidate(false)}
          onPick={(candidate) => {
            void roleToggle.requestAdd(candidate).then((added) => {
              if (added) setPickingCandidate(false);
            });
          }}
        />
      ) : null}
      {roleToggle.dialog}
    </div>
  );
}
