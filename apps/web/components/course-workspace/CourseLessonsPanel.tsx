"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as classApi from "@/lib/apis/class.api";
import { courseKeys } from "@/lib/query-keys";
import { invalidateCoursePracticeLessonQueries } from "@/lib/query-invalidation";
import { CourseContentListSkeleton } from "@/components/course-workspace/CourseWorkspaceSkeletons";
import {
  confirmOrderDirtyLeave,
  useConfirmDialog,
} from "@/components/ui/ConfirmDialog";
import type { CourseLesson } from "@/dtos/course-content.dto";
import {
  lessonKindBadgeClass,
  lessonKindLabel,
} from "@/lib/course-content-labels";
import { RowActionsMenu } from "@/components/course-workspace/RowActionsMenu";
import {
  OrderSaveBar,
  SortableOrderList,
  SortableRow,
  useOrderDraft,
} from "@/components/course-workspace/SortableOrderList";
import { CourseModulesPanel } from "@/components/course-workspace/CourseModulesPanel";
import { useAppConfig } from "@/lib/hooks/useAppConfig";

function lessonMeta(lesson: CourseLesson): string {
  if (lesson.kind === "theory") {
    const n = lesson.quizCount ?? 0;
    return `${n} bài tập ôn nhẹ`;
  }
  const n = lesson.questionCount ?? 0;
  return `${n} câu hỏi`;
}

export function CourseLessonsPanel({
  courseId,
  moduleId,
  canEdit,
  onBack,
  onOpenLesson,
  onCreateLesson,
  onOpenModule,
  onOrderDirtyChange,
}: {
  courseId: string;
  moduleId: string;
  canEdit: boolean;
  /** Quay lên một cấp: id chuyên đề cha, hoặc null = danh sách chuyên đề gốc. */
  onBack: (parentModuleId: string | null) => void;
  /** Mở chuyên đề con (chỉ dùng khi đang ở chuyên đề gốc). */
  onOpenModule: (moduleId: string) => void;
  onOpenLesson: (lesson: CourseLesson) => void;
  onCreateLesson: () => void;
  onOrderDirtyChange?: (dirty: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { confirm, dialog } = useConfirmDialog();
  const { data: appConfig } = useAppConfig();

  const { data: courseModule, isLoading: moduleLoading } = useQuery({
    queryKey: courseKeys.module(courseId, moduleId),
    queryFn: () => classApi.getModule(courseId, moduleId),
    enabled: Boolean(courseId && moduleId),
  });

  const { data: lessons = [], isLoading: lessonsLoading } = useQuery({
    queryKey: courseKeys.lessons(courseId, moduleId),
    queryFn: () => classApi.getLessonsByModule(courseId, moduleId),
    enabled: Boolean(courseId && moduleId),
  });

  // Danh sách chuyên đề dùng chung cache với CourseModulesPanel — lấy tên chuyên đề cha.
  const { data: modules = [] } = useQuery({
    queryKey: courseKeys.modules(courseId),
    queryFn: () => classApi.getModules(courseId),
    enabled: Boolean(courseId),
  });

  const {
    items,
    orderDirty: lessonOrderDirty,
    applyDrag,
    discard,
  } = useOrderDraft(lessons, `${courseId}:${moduleId}`);
  // Thứ tự chuyên đề con đang kéo dở (panel con nhúng bên dưới báo lên).
  const [childOrderDirty, setChildOrderDirty] = useState(false);
  const orderDirty = lessonOrderDirty || childOrderDirty;

  useEffect(() => {
    onOrderDirtyChange?.(orderDirty);
    return () => onOrderDirtyChange?.(false);
  }, [orderDirty, onOrderDirtyChange]);

  const invalidate = () => invalidateCoursePracticeLessonQueries(queryClient, courseId);

  const deleteMutation = useMutation({
    mutationFn: (lessonId: string) =>
      classApi.deleteCourseLesson(courseId, moduleId, lessonId),
    onSuccess: () => {
      toast.success("Đã xoá tiết học.");
      discard();
      void invalidate();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      toast.error(err?.response?.data?.message || "Không thể xoá tiết học.");
    },
  });

  const reorderMutation = useMutation({
    mutationFn: (lessonIds: string[]) =>
      classApi.reorderCourseLessons(courseId, moduleId, lessonIds),
    onSuccess: () => {
      toast.success("Đã lưu thứ tự tiết học.");
      discard();
      void invalidate();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      toast.error(err?.response?.data?.message || "Không thể sắp xếp tiết học.");
    },
  });

  const parentModuleId = courseModule?.parentId ?? null;
  const parentModule = parentModuleId
    ? modules.find((m) => m.id === parentModuleId)
    : undefined;
  // Luật 2 tầng + chỉ JP: chỉ chuyên đề gốc mới có mục chuyên đề con.
  const showChildModules = Boolean(appConfig?.nestedModules) && !parentModuleId;

  const goBack = async () => {
    if (!(await confirmOrderDirtyLeave(confirm, orderDirty))) return;
    discard();
    onBack(parentModuleId);
  };

  // Panel con tự hỏi khi thứ tự chuyên đề con đang dở; ở đây chỉ hỏi phần tiết học.
  const openChildModule = async (childId: string) => {
    if (!(await confirmOrderDirtyLeave(confirm, lessonOrderDirty))) return;
    discard();
    onOpenModule(childId);
  };

  const openLesson = async (lesson: CourseLesson) => {
    if (!(await confirmOrderDirtyLeave(confirm, orderDirty))) return;
    discard();
    onOpenLesson(lesson);
  };

  const createLesson = async () => {
    if (!(await confirmOrderDirtyLeave(confirm, orderDirty))) return;
    discard();
    onCreateLesson();
  };

  const requestDelete = async (lesson: CourseLesson) => {
    const ok = await confirm({
      title: "Xoá tiết học?",
      description: `Xoá tiết học "${lesson.title}"? Không xoá được nếu lớp đang dùng nội dung này.`,
      confirmLabel: "Xoá",
      variant: "destructive",
    });
    if (!ok) return;
    deleteMutation.mutate(lesson.id);
  };

  const isLoading = moduleLoading || lessonsLoading;
  const canReorder = canEdit && items.length > 1;

  if (isLoading) {
    return <CourseContentListSkeleton label="Đang tải tiết học" />;
  }

  if (!courseModule) {
    return (
      <section className="rounded-xl border border-border-default bg-bg-surface p-4 shadow-sm sm:p-5">
        <p className="text-sm text-error">Không tìm thấy chuyên đề.</p>
        <button
          type="button"
          onClick={() => onBack(null)}
          className="mt-3 text-sm text-primary underline"
        >
          Quay lại danh sách chuyên đề
        </button>
      </section>
    );
  }

  const header = (
    <>
      <button
        type="button"
        onClick={() => void goBack()}
        className="mb-2 inline-flex items-center gap-1 text-sm text-text-secondary hover:text-text-primary"
      >
        <svg className="size-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
        <span className="truncate">
          {parentModuleId ? (parentModule?.title ?? "Chuyên đề cha") : "Chuyên đề"}
        </span>
      </button>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          {parentModule ? (
            <p className="truncate text-xs text-text-muted">
              Chuyên đề con của {parentModule.title}
            </p>
          ) : null}
          <h2 className="text-base font-semibold text-text-primary">{courseModule.title}</h2>
          {showChildModules ? null : (
            <p className="mt-0.5 text-sm text-text-secondary">
              Bấm một tiết học để soạn. Kéo tay cầm để đổi thứ tự.
            </p>
          )}
        </div>
        {canEdit && !showChildModules ? (
          <button
            type="button"
            onClick={() => void createLesson()}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-text-inverse hover:bg-primary-hover sm:min-h-10"
          >
            Thêm tiết học
          </button>
        ) : null}
      </div>
    </>
  );

  const lessonList = (
    <>
      {items.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-border-default p-4 text-sm text-text-secondary">
          Chuyên đề này chưa có tiết học. Thêm tiết lý thuyết hoặc tiết thực hành.
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          <SortableOrderList items={items} canReorder={canReorder} onReorder={applyDrag}>
            {(lesson) => {
              return (
                <SortableRow
                  id={lesson.id}
                  canReorder={canReorder}
                  rowLabel={`Mở tiết học ${lesson.title}`}
                  onRowClick={() => void openLesson(lesson)}
                  menu={
                    canEdit ? (
                      <RowActionsMenu
                        label={`Thao tác tiết học ${lesson.title}`}
                        actions={[
                          {
                            label: "Xoá",
                            variant: "danger",
                            onSelect: () => void requestDelete(lesson),
                          },
                        ]}
                      />
                    ) : null
                  }
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-medium text-text-primary">
                        {lesson.title}
                      </p>
                      <span
                        className={`inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${lessonKindBadgeClass(lesson.kind)}`}
                      >
                        {lessonKindLabel(lesson.kind)}
                      </span>
                    </div>
                    <p className="text-xs text-text-muted">{lessonMeta(lesson)}</p>
                  </div>
                  <svg
                    className="size-4 shrink-0 text-text-muted"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 5l7 7-7 7"
                    />
                  </svg>
                </SortableRow>
              );
            }}
          </SortableOrderList>
          {canEdit ? (
            <OrderSaveBar
              dirty={lessonOrderDirty}
              saving={reorderMutation.isPending}
              onSave={() => {
                if (!lessonOrderDirty || reorderMutation.isPending) return;
                reorderMutation.mutate(items.map((row) => row.id));
              }}
              onDiscard={discard}
            />
          ) : null}
        </div>
      )}
    </>
  );

  const cardClass =
    "rounded-xl border border-border-default bg-bg-surface p-3 shadow-sm sm:p-5";

  if (!showChildModules) {
    return (
      <section className={cardClass}>
        {header}
        {lessonList}
        {dialog}
      </section>
    );
  }

  // Chuyên đề gốc (JP): tiêu đề → chuyên đề con → tiết học nằm thẳng trong chuyên đề.
  return (
    <div className="flex flex-col gap-4">
      <section className={cardClass}>{header}</section>
      <CourseModulesPanel
        courseId={courseId}
        canEdit={canEdit}
        parentId={moduleId}
        onOpenModule={(id) => void openChildModule(id)}
        onOrderDirtyChange={setChildOrderDirty}
      />
      <section className={cardClass}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-text-primary">Tiết học</h3>
            <p className="mt-0.5 text-sm text-text-secondary">
              Tiết nằm thẳng trong chuyên đề này. Bấm để soạn, kéo tay cầm để đổi thứ tự.
            </p>
          </div>
          {canEdit ? (
            <button
              type="button"
              onClick={() => void createLesson()}
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-text-inverse hover:bg-primary-hover sm:min-h-10"
            >
              Thêm tiết học
            </button>
          ) : null}
        </div>
        {lessonList}
        {dialog}
      </section>
    </div>
  );
}
