"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Layers, Plus } from "lucide-react";
import { classKeys } from "@/lib/query-keys";
import type {
  ClassContentAccessDto,
  ClassContentRemovalTarget,
  TheoryProgressTarget,
} from "@/dtos/class-content.dto";
import { useClassContentAccess } from "@/hooks/use-class-content-access";
import { Skeleton } from "@/components/ui/skeleton";
import ClassContentManager from "@/components/admin/ClassContentManager";
import ClassModulesDialog from "@/components/admin/ClassModulesDialog";
import ClassModuleGroups from "@/components/admin/class/ClassModuleGroups";
import TheoryProgressDialog from "@/components/admin/class/TheoryProgressDialog";
import RemoveClassContentItemDialog from "@/components/admin/class/RemoveClassContentItemDialog";

const TOOLBAR_BUTTON_CLASS =
  "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-bg-surface px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-bg-secondary";

const NO_ACCESS_MESSAGE =
  "Nội dung chuyên đề chỉ hiển thị cho Admin, gia sư của lớp, Quản lý lớp, Trưởng ban Đào tạo và Trưởng phòng Sale & CSKH.";

/**
 * Tab **Chuyên đề** trang lớp admin/staff: thêm/gỡ chuyên đề, thêm/gỡ lẻ tiết,
 * nhóm nội dung theo thứ tự của lớp (kéo-thả khi quản lý được).
 *
 * Quyền theo lớp lấy từ `GET /class/:id/content/access` (hợp quyền theo role,
 * 24/12/2026): **quản lý** = Admin, gia sư đang dạy lớp, Quản lý lớp, Trưởng
 * ban Đào tạo; **chỉ xem** = Trưởng phòng Sale & CSKH (xem tiết, Tiến độ, Kết
 * quả, In đề; không thêm/gỡ/ẩn/sắp thứ tự, không chấm). 404 → thông báo.
 */
export default function ClassModulesTab({
  classId,
  canViewContent,
  practiceActionsBasePath,
  entranceTestClass = false,
}: {
  classId: string;
  /** Lớp test đầu vào → lần giao có «Năm sinh áp dụng». */
  entranceTestClass?: boolean;
  /**
   * Gợi ý theo role (`mayReachClassContent`): `false` → hiện thông báo, không
   * gọi API. Quyền thật (xem / quản lý / chấm) do server trả.
   */
  canViewContent: boolean;
  /** Có thì hiện nút Kết quả / Chấm bài / In đề cho tiết thực hành. */
  practiceActionsBasePath?: string | null;
}) {
  const accessQuery = useClassContentAccess(classId, canViewContent);

  if (!canViewContent) {
    return <NoContentAccess />;
  }

  if (accessQuery.isLoading) {
    return (
      <div className="space-y-2">
        {[1, 2].map((i) => (
          <Skeleton key={i} className="h-14 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  if (!accessQuery.data) {
    return <NoContentAccess />;
  }

  return (
    <ClassModulesWorkspace
      classId={classId}
      access={accessQuery.data}
      practiceActionsBasePath={practiceActionsBasePath}
      entranceTestClass={entranceTestClass}
    />
  );
}

function NoContentAccess() {
  return (
    <div className="rounded-xl border border-dashed border-border-default p-6 text-center text-sm text-text-muted">
      {NO_ACCESS_MESSAGE}
    </div>
  );
}

function ClassModulesWorkspace({
  classId,
  access,
  practiceActionsBasePath,
  entranceTestClass,
}: {
  classId: string;
  access: ClassContentAccessDto;
  practiceActionsBasePath?: string | null;
  entranceTestClass: boolean;
}) {
  const canManage = access.canManage;
  const queryClient = useQueryClient();
  const [practiceAddOpen, setPracticeAddOpen] = useState(false);
  const [modulesOpen, setModulesOpen] = useState(false);
  const [openContent, setOpenContent] = useState<{
    id: string;
    token: number;
  } | null>(null);
  const [theoryProgressItem, setTheoryProgressItem] =
    useState<TheoryProgressTarget | null>(null);
  const [removeItem, setRemoveItem] =
    useState<ClassContentRemovalTarget | null>(null);

  return (
    <div className="space-y-3">
      {canManage ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setModulesOpen(true)}
            className={TOOLBAR_BUTTON_CLASS}
          >
            <Layers className="size-3.5" />
            Chuyên đề
          </button>
          <button
            type="button"
            onClick={() => setPracticeAddOpen(true)}
            className={TOOLBAR_BUTTON_CLASS}
          >
            <Plus className="size-3.5" />
            Thêm tiết
          </button>
        </div>
      ) : (
        <p className="rounded-xl border border-border-default bg-bg-secondary/40 px-3 py-2 text-xs text-text-secondary">
          Bạn đang xem nội dung lớp ở chế độ chỉ xem. Thêm, gỡ, ẩn tiết, đổi
          lịch lần giao hay chấm bài cần Admin, gia sư của lớp, Quản lý lớp hoặc
          Trưởng ban Đào tạo.
        </p>
      )}

      <ClassModuleGroups
        classId={classId}
        canReorder={canManage}
        canGrade={access.canGrade}
        practiceActionsBasePath={practiceActionsBasePath}
        onOpenItem={(id) => setOpenContent({ id, token: Date.now() })}
        onOpenTheoryProgress={setTheoryProgressItem}
        onRemoveItem={canManage ? setRemoveItem : undefined}
      />

      <ClassContentManager
        classId={classId}
        canManage={canManage}
        canGrade={access.canGrade}
        canEditCourseContent={access.canEditCourseContent}
        entranceTestClass={entranceTestClass}
        practiceActionsBasePath={practiceActionsBasePath}
        addOnly
        addOpen={practiceAddOpen}
        onAddOpenChange={setPracticeAddOpen}
        autoOpenContentItemId={openContent?.id ?? null}
        autoOpenToken={openContent?.token ?? 0}
        onChanged={() => {
          void queryClient.invalidateQueries({
            queryKey: classKeys.contentGroups(classId),
          });
        }}
      />

      {canManage && modulesOpen ? (
        <ClassModulesDialog
          classId={classId}
          onClose={() => setModulesOpen(false)}
        />
      ) : null}

      {canManage ? (
        <RemoveClassContentItemDialog
          classId={classId}
          target={removeItem}
          onClose={() => setRemoveItem(null)}
        />
      ) : null}

      {theoryProgressItem ? (
        <TheoryProgressDialog
          classId={classId}
          item={theoryProgressItem}
          onClose={() => setTheoryProgressItem(null)}
        />
      ) : null}
    </div>
  );
}
