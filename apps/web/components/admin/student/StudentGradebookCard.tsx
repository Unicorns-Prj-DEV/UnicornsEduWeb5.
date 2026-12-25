"use client";

import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  StudentGradebookDto,
  StudentGradebookRowDto,
} from "@/dtos/student-gradebook.dto";
import * as studentApi from "@/lib/apis/student.api";
import { formatVnDate } from "@/lib/formatters";
import { getMutationErrorMessage } from "@/lib/mutation-feedback";
import {
  gradebookScoreLabel,
  gradebookStatusBadge,
  groupGradebookRows,
} from "@/lib/student-gradebook";
import StudentInfoCard from "./StudentInfoCard";

export const STUDENT_DETAIL_GRADEBOOK_OPEN_KEY =
  "ue-student-detail-gradebook-open";

type Props = {
  studentId: string;
  className?: string;
};

function GradebookRow({ row }: { row: StudentGradebookRowDto }) {
  const badge = gradebookStatusBadge(row);
  const meta = [
    row.attemptCount > 0 ? `${row.attemptCount} lượt nộp` : null,
    row.scoredAt ? `Nộp ${formatVnDate(row.scoredAt)}` : null,
    row.closeAt ? `Hạn ${formatVnDate(row.closeAt)}` : null,
  ].filter(Boolean);

  return (
    <li className="flex flex-col gap-1.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div className="min-w-0">
        <p className="truncate font-medium text-text-primary">
          {row.title || "Lần giao không tên"}
        </p>
        {meta.length > 0 ? (
          <p className="text-xs text-text-muted">{meta.join(" · ")}</p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="font-semibold tabular-nums text-text-primary">
          {gradebookScoreLabel(row)}
        </span>
        <Badge variant={badge.variant}>{badge.label}</Badge>
      </div>
    </li>
  );
}

/**
 * Bảng điểm học sinh (CONTEXT.md): điểm đang tính từng lần giao, gom theo lớp.
 * Chỉ đọc, không link sang Bài làm — CSKH không được xem bài làm.
 * Caller chỉ render khi `canViewStudentGradebook`.
 */
export default function StudentGradebookCard({
  studentId,
  className = "",
}: Props) {
  const { data, isLoading, isError, error } = useQuery<StudentGradebookDto>({
    queryKey: ["student", "gradebook", studentId],
    queryFn: () => studentApi.getStudentGradebook(studentId),
    enabled: Boolean(studentId),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (isError) {
      toast.error(getMutationErrorMessage(error, "Không thể tải bảng điểm."));
    }
  }, [error, isError]);

  const groups = useMemo(() => groupGradebookRows(data), [data]);

  return (
    <StudentInfoCard
      title="Bảng điểm"
      collapsible
      defaultOpen={false}
      storageKey={STUDENT_DETAIL_GRADEBOOK_OPEN_KEY}
      className={className}
    >
      {isLoading ? (
        <div className="space-y-2" aria-busy="true">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : isError ? (
        <p className="text-sm text-text-secondary">
          Không tải được bảng điểm.
        </p>
      ) : groups.length === 0 ? (
        <p className="text-sm text-text-secondary">
          Học sinh chưa có lần giao luyện tập nào.
        </p>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <section key={group.classId} aria-label={group.className}>
              <div className="flex flex-wrap items-center gap-2 border-b border-border-subtle pb-1.5">
                <h3 className="text-sm font-semibold text-text-primary">
                  {group.className}
                </h3>
                {!group.inClass ? (
                  <Badge variant="secondary">Đã rời lớp</Badge>
                ) : null}
              </div>
              <ul className="divide-y divide-border-subtle">
                {group.rows.map((row) => (
                  <GradebookRow key={row.assignmentId} row={row} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </StudentInfoCard>
  );
}
