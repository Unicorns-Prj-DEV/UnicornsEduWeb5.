"use client";

import { Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLessonPlansWorkspace } from "@/components/admin/lesson-plans";
import { LessonWorkspaceLoadingSkeleton } from "@/components/admin/lesson-plans/LessonOverviewSkeleton";
import { getFullProfile } from "@/lib/apis/auth.api";
import { resolveStaffLessonWorkspace } from "@/lib/staff-lesson-workspace";

export default function AdminLessonPlansPage() {
  const { data: fullProfile, isLoading: isProfileLoading } = useQuery({
    queryKey: ["auth", "full-profile"],
    queryFn: getFullProfile,
    retry: false,
    staleTime: 60_000,
  });
  // 24/12/2026: policy theo role thật (chung resolver với bản staff). Trợ lí
  // (#267) không còn bị coi là Admin; role không có quyền giáo án → không render
  // thay vì rơi về policy "admin".
  const {
    participantMode,
    workspacePolicy,
    workAccessMode,
    createOutputAccessMode,
    canEditOutputPaymentStatus,
  } = resolveStaffLessonWorkspace(fullProfile);

  if (isProfileLoading && !fullProfile) {
    return <LessonWorkspaceLoadingSkeleton />;
  }

  if (!workspacePolicy) {
    return null;
  }

  return (
    <Suspense fallback={<LessonWorkspaceLoadingSkeleton />}>
      <AdminLessonPlansWorkspace
        participantMode={participantMode}
        workspacePolicy={workspacePolicy}
        workAccessMode={workAccessMode ?? undefined}
        createOutputAccessMode={createOutputAccessMode}
        canEditOutputPaymentStatus={canEditOutputPaymentStatus}
        currentUserId={fullProfile?.id ?? null}
      />
    </Suspense>
  );
}
