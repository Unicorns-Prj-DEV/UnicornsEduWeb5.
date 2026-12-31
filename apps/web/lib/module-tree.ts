import type {
  ClassContentItemDto,
  ClassContentModuleGroupDto,
} from "@/dtos/class-content.dto";

/**
 * Cây chuyên đề 2 tầng (ADR 2026-12-30-nested-modules): chuyên đề gốc
 * (`parentId = null`) chứa tiết và/hoặc chuyên đề con; con chỉ chứa tiết.
 */

type TreeModule = {
  id: string;
  parentId: string | null;
  title: string;
  sortOrder: number;
};

export type ModuleTreeRow<T extends TreeModule> = T & {
  /** 0 = gốc, 1 = con. */
  depth: 0 | 1;
  /** «Cha › Con» với chuyên đề con, tên với gốc. */
  pathLabel: string;
};

const bySortOrder = (a: TreeModule, b: TreeModule) =>
  a.sortOrder - b.sortOrder || a.id.localeCompare(b.id);

/**
 * Danh sách phẳng xếp theo cây: mỗi gốc rồi tới các con của nó. Con mồ côi (cha không
 * có trong danh sách) coi như gốc để không mất khỏi dropdown.
 */
export function orderModulesAsTree<T extends TreeModule>(
  modules: readonly T[],
): ModuleTreeRow<T>[] {
  const ids = new Set(modules.map((m) => m.id));
  const isRoot = (m: T) => !m.parentId || !ids.has(m.parentId);
  const childrenOf = new Map<string, T[]>();
  for (const m of modules) {
    if (isRoot(m)) continue;
    const siblings = childrenOf.get(m.parentId!) ?? [];
    siblings.push(m);
    childrenOf.set(m.parentId!, siblings);
  }
  return modules
    .filter(isRoot)
    .toSorted(bySortOrder)
    .flatMap((root) => [
      { ...root, depth: 0 as const, pathLabel: root.title },
      ...(childrenOf.get(root.id) ?? []).toSorted(bySortOrder).map((child) => ({
        ...child,
        depth: 1 as const,
        pathLabel: `${root.title} › ${child.title}`,
      })),
    ]);
}

/**
 * Option cho dropdown chọn chuyên đề (`UpgradedSelect`): xếp theo cây, nhãn
 * «Cha › Con» để phân biệt chuyên đề con trùng tên ở hai gốc khác nhau.
 */
export function moduleSelectOptions<T extends TreeModule>(modules: T[]) {
  return orderModulesAsTree(modules).map((m) => ({
    value: m.id,
    label: m.pathLabel,
    searchLabel: m.pathLabel,
  }));
}

/** id → nhãn «Cha › Con» (hiện chuyên đề của câu/bộ trong danh sách). */
export function modulePathLabelById<T extends TreeModule>(modules: T[]) {
  return new Map(orderModulesAsTree(modules).map((m) => [m.id, m.pathLabel]));
}

export interface ModuleSubgroup {
  /** Chuyên đề con; `null` = tiết đặt thẳng trong chuyên đề gốc. */
  moduleId: string | null;
  title: string;
  theoryItems: ClassContentItemDto[];
  practiceItems: ClassContentItemDto[];
}

/**
 * Tách nhóm nội dung lớp (theo chuyên đề gốc) thành mục: tiết của chính gốc trước
 * (`moduleId: null`, chỉ có khi có tiết), rồi từng chuyên đề con theo `moduleSortOrder`
 * (thứ tự trong khoá). Không xếp theo thứ tự item xuất hiện: lý thuyết và thực hành là
 * hai dãy riêng, con chỉ có thực hành sẽ bị đẩy sai chỗ.
 */
export function splitGroupBySubmodule(
  group: Pick<
    ClassContentModuleGroupDto,
    "moduleId" | "theoryItems" | "practiceItems"
  >,
): ModuleSubgroup[] {
  const sections = new Map<string | null, ModuleSubgroup>();
  const sortOrderOf = new Map<string, number>();
  const sectionFor = (item: ClassContentItemDto) => {
    const isChild =
      group.moduleId !== null &&
      item.moduleId !== undefined &&
      item.moduleId !== group.moduleId;
    const key = isChild ? item.moduleId! : null;
    let section = sections.get(key);
    if (!section) {
      section = {
        moduleId: key,
        title: isChild ? (item.moduleTitle ?? "") : "",
        theoryItems: [],
        practiceItems: [],
      };
      sections.set(key, section);
      if (key !== null) {
        sortOrderOf.set(key, item.moduleSortOrder ?? Number.MAX_SAFE_INTEGER);
      }
    }
    return section;
  };
  for (const item of group.theoryItems) sectionFor(item).theoryItems.push(item);
  for (const item of group.practiceItems) {
    sectionFor(item).practiceItems.push(item);
  }
  const own = sections.get(null);
  const children = [...sections.values()]
    .filter((section) => section.moduleId !== null)
    .sort(
      (a, b) =>
        sortOrderOf.get(a.moduleId!)! - sortOrderOf.get(b.moduleId!)! ||
        a.moduleId!.localeCompare(b.moduleId!),
    );
  return [...(own ? [own] : []), ...children];
}
