"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getMyEntranceTest } from "@/lib/apis/student-class.api";
import { studentSelfKeys } from "@/lib/query-keys";

/**
 * Đích của Link test đầu vào: vào thẳng đề khi năm sinh chỉ khớp 1 đề, không thì
 * vào Lớp test đầu vào; không trong lớp thì báo không có bài.
 */
export default function StudentEntranceTestPage() {
  const router = useRouter();
  const { data, isLoading, isError } = useQuery({
    queryKey: studentSelfKeys.entranceTest(),
    queryFn: getMyEntranceTest,
    retry: false,
  });
  const classId = data?.classId ?? null;
  const assignmentId = data?.assignmentId ?? null;

  useEffect(() => {
    if (!classId) return;
    // Năm sinh khớp đúng 1 đề → vào thẳng trang đề; nhiều đề → trang lớp để tự chọn.
    router.replace(
      assignmentId
        ? `/student/classes/${classId}/assignments/${assignmentId}`
        : `/student/classes/${classId}`,
    );
  }, [classId, assignmentId, router]);

  if (isLoading || classId) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-3 px-4 py-10">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-4 w-full" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-4 px-4 py-12 text-center">
      <ClipboardList className="size-10 text-text-muted" aria-hidden />
      <h1 className="text-lg font-semibold text-text-primary">
        {isError ? "Không kiểm tra được bài test đầu vào" : "Bạn không có bài test đầu vào nào"}
      </h1>
      <p className="text-sm text-text-muted">
        {isError
          ? "Vui lòng thử lại sau hoặc liên hệ trung tâm."
          : "Bài test đầu vào dành cho học sinh mới đăng ký. Nếu bạn cần làm bài, hãy liên hệ trung tâm."}
      </p>
      <Link
        href="/student"
        className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-text-inverse hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
      >
        Về trang chủ
      </Link>
    </div>
  );
}
