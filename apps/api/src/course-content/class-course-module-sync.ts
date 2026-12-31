import { Prisma } from '../../generated/client';
import { ClassContentHiddenReason, LessonKind } from 'generated/enums';
import { appendClassTimelineContentItems } from 'src/class-timeline/append-timeline-item';
import { findRootModuleId, moduleTreeLessonWhere } from './module-tree';

type Tx = Prisma.TransactionClient;

/**
 * Thêm cả chuyên đề (chốt một lần): đưa mọi tiết lý thuyết + thực hành **đang có**
 * (chưa lưu trữ) của chuyên đề **và mọi chuyên đề con** vào lớp — tạo `ClassContentItem`
 * + dòng timeline cho tiết còn thiếu, lý thuyết trước rồi thực hành, mỗi loại theo chuyên
 * đề (gốc trước, rồi từng con theo thứ tự khoá) rồi theo thứ tự tiết. Tiết
 * thực hành thành lần giao với `openAt`/`closeAt` truyền vào. Item đã có (kể cả
 * đang ẩn hoặc đã gỡ — đưa về bằng `restoreClassModuleItems`) giữ nguyên. Idempotent.
 * Trả ID item vừa tạo.
 */
export async function syncClassModuleLessons(
  tx: Tx,
  input: {
    classId: string;
    moduleId: string;
    openAt: Date;
    closeAt: Date | null;
  },
): Promise<string[]> {
  const { classId, moduleId, openAt, closeAt } = input;
  const found = await tx.lesson.findMany({
    where: { ...moduleTreeLessonWhere(moduleId), archivedAt: null },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      kind: true,
      moduleId: true,
      module: { select: { sortOrder: true } },
    },
  });
  if (found.length === 0) return [];
  // Tiết của chính chuyên đề trước, rồi từng chuyên đề con theo thứ tự khoá (sort ổn định).
  const moduleRank = (lesson: (typeof found)[number]) =>
    lesson.moduleId === moduleId ? -1 : (lesson.module?.sortOrder ?? 0);
  const ordered = found.toSorted(
    (a, b) =>
      moduleRank(a) - moduleRank(b) ||
      (a.moduleId ?? '').localeCompare(b.moduleId ?? ''),
  );
  const lessons = [
    ...ordered.filter((lesson) => lesson.kind !== LessonKind.practice),
    ...ordered.filter((lesson) => lesson.kind === LessonKind.practice),
  ];

  const existing = await tx.classContentItem.findMany({
    where: { classId, lessonId: { in: lessons.map((lesson) => lesson.id) } },
    select: { lessonId: true },
  });
  const existingLessonIds = new Set(existing.map((item) => item.lessonId));
  const missing = lessons.filter((lesson) => !existingLessonIds.has(lesson.id));

  const createdItemIds: string[] = [];
  if (missing.length > 0) {
    const maxSort = await tx.classContentItem.aggregate({
      where: { classId },
      _max: { sortOrder: true },
    });
    const baseSort = (maxSort._max.sortOrder ?? -1) + 1;
    // created_at lệch 1ms/tiết: timeline sắp theo thời gian giữ đúng thứ tự tiết.
    const baseMs = Date.now();
    for (const [idx, lesson] of missing.entries()) {
      const created = await tx.classContentItem.create({
        data: {
          classId,
          lessonId: lesson.id,
          kind: 'lesson',
          sortOrder: baseSort + idx,
          createdAt: new Date(baseMs + idx),
          ...(lesson.kind === LessonKind.practice
            ? { openAt, closeAt, shuffleQuestions: true }
            : {}),
        },
        select: { id: true },
      });
      createdItemIds.push(created.id);
    }
    await appendClassTimelineContentItems(tx, classId, createdItemIds);
  }

  return createdItemIds;
}

/**
 * Gỡ khỏi lớp (một tiết hoặc cả chuyên đề): đánh dấu `removedAt` mọi item **còn trong lớp**
 * khớp `where`. Item đang hiện bị ẩn kèm (lý do `module_removed`) cùng dòng timeline để mọi
 * truy vấn `hiddenAt` phía học sinh vẫn đúng; item đang Ẩn tay giữ `manual` để thêm lại vẫn ẩn.
 * Attempt/điểm/lượt xem giữ nguyên. Trả ID item đã gỡ.
 */
export async function removeClassContentItems(
  tx: Tx,
  input: {
    classId: string;
    where: Prisma.ClassContentItemWhereInput;
    removedAt: Date;
    hiddenByStaffId: string | null;
  },
): Promise<string[]> {
  const { classId, where, removedAt, hiddenByStaffId } = input;
  const items = await tx.classContentItem.findMany({
    where: { ...where, classId, removedAt: null },
    select: { id: true, hiddenAt: true },
  });
  const itemIds = items.map((item) => item.id);
  if (itemIds.length === 0) return [];
  const visibleIds = items
    .filter((item) => item.hiddenAt === null)
    .map((item) => item.id);
  await tx.classContentItem.updateMany({
    where: { id: { in: itemIds } },
    data: { removedAt },
  });
  if (visibleIds.length > 0) {
    await tx.classContentItem.updateMany({
      where: { id: { in: visibleIds } },
      data: {
        hiddenAt: removedAt,
        hiddenByStaffId,
        hiddenReason: ClassContentHiddenReason.module_removed,
      },
    });
    await tx.classTimelineItem.updateMany({
      where: { classContentItemId: { in: visibleIds } },
      data: { hiddenAt: removedAt, hiddenByStaffId },
    });
  }
  return itemIds;
}

/**
 * Thêm lại tiết/chuyên đề: đưa item đã gỡ khớp `where` về lớp (xoá `removedAt`). Chỉ item
 * bị ẩn **do gỡ** hiện lại; item từng Ẩn tay (`manual`) vẫn ẩn. Tiết đã lưu trữ bỏ qua.
 * Trả ID item đã đưa về.
 */
export async function restoreRemovedClassContentItems(
  tx: Tx,
  input: { classId: string; where: Prisma.ClassContentItemWhereInput },
): Promise<string[]> {
  const { classId, where } = input;
  const items = await tx.classContentItem.findMany({
    where: {
      ...where,
      classId,
      removedAt: { not: null },
      NOT: { lesson: { is: { archivedAt: { not: null } } } },
    },
    select: { id: true, hiddenReason: true },
  });
  const itemIds = items.map((item) => item.id);
  if (itemIds.length === 0) return [];
  const unhideIds = items
    .filter(
      (item) => item.hiddenReason === ClassContentHiddenReason.module_removed,
    )
    .map((item) => item.id);
  await tx.classContentItem.updateMany({
    where: { id: { in: itemIds } },
    data: { removedAt: null },
  });
  if (unhideIds.length > 0) {
    await tx.classContentItem.updateMany({
      where: { id: { in: unhideIds } },
      data: { hiddenAt: null, hiddenByStaffId: null, hiddenReason: null },
    });
    await tx.classTimelineItem.updateMany({
      where: { classContentItemId: { in: unhideIds } },
      data: { hiddenAt: null, hiddenByStaffId: null },
    });
  }
  return itemIds;
}

/**
 * Gỡ cả chuyên đề: gỡ mọi item còn trong lớp của chuyên đề (lý thuyết lẫn lần giao),
 * kể cả tiết của chuyên đề con khi `moduleId` là chuyên đề gốc.
 */
export function removeClassModuleItems(
  tx: Tx,
  input: {
    classId: string;
    moduleId: string;
    removedAt: Date;
    hiddenByStaffId: string | null;
  },
): Promise<string[]> {
  const { moduleId, ...rest } = input;
  return removeClassContentItems(tx, {
    ...rest,
    where: { lesson: { is: moduleTreeLessonWhere(moduleId) } },
  });
}

/** Thêm lại chuyên đề: đưa về mọi item đã gỡ của chuyên đề (gồm chuyên đề con). */
export function restoreClassModuleItems(
  tx: Tx,
  input: { classId: string; moduleId: string },
): Promise<string[]> {
  return restoreRemovedClassContentItems(tx, {
    classId: input.classId,
    where: { lesson: { is: moduleTreeLessonWhere(input.moduleId) } },
  });
}

/**
 * Bảo đảm lớp có dòng thứ tự nhóm cho chuyên đề. Nhóm của lớp là **chuyên đề gốc**:
 * `moduleId` là chuyên đề con thì dòng thuộc về cha nó. Chuyên đề mới vào lớp đứng đầu
 * danh sách nhóm (`sortOrder = min − 1`); dòng đã có giữ nguyên vị trí.
 */
export async function ensureClassModuleGroupOnTop(
  tx: Tx,
  classId: string,
  moduleId: string,
): Promise<void> {
  const rootId = (await findRootModuleId(tx, moduleId)) ?? moduleId;
  const existing = await tx.classModule.findUnique({
    where: { classId_moduleId: { classId, moduleId: rootId } },
    select: { id: true },
  });
  if (existing) return;
  const min = await tx.classModule.aggregate({
    where: { classId },
    _min: { sortOrder: true },
  });
  await tx.classModule.create({
    data: {
      classId,
      moduleId: rootId,
      sortOrder: (min._min.sortOrder ?? 1) - 1,
    },
  });
}

/** Lớp còn tiết (chưa gỡ) nào của cây chuyên đề `rootId` không. */
export async function classHasModuleTreeItems(
  tx: Tx,
  classId: string,
  rootId: string,
): Promise<boolean> {
  const remaining = await tx.classContentItem.count({
    where: {
      classId,
      removedAt: null,
      lesson: { is: moduleTreeLessonWhere(rootId) },
    },
  });
  return remaining > 0;
}

/**
 * Gom lại dòng thứ tự nhóm (`class_modules`, chỉ cho chuyên đề gốc) sau khi chuyển
 * chuyên đề `moduleId` từ cha `oldParentId` sang `newParentId` (null = gốc). Gọi sau khi
 * đã cập nhật `modules.parent_id`, trong cùng transaction.
 * - Gốc → con của P: dòng của nó ở mỗi lớp chuyển cho P (giữ vị trí); lớp đã có dòng P thì bỏ.
 * - Rời cha cũ: lớp đang có tiết của nó cần dòng cho gốc mới (lên đầu nếu chưa có); dòng
 *   của cha cũ ở lớp đó bị bỏ nếu cây cha cũ không còn tiết nào trong lớp.
 */
export async function reconcileClassModuleRowsAfterMove(
  tx: Tx,
  input: {
    moduleId: string;
    oldParentId: string | null;
    newParentId: string | null;
  },
): Promise<void> {
  const { moduleId, oldParentId, newParentId } = input;
  if (oldParentId === newParentId) return;

  if (oldParentId === null && newParentId !== null) {
    const rows = await tx.classModule.findMany({
      where: { moduleId },
      select: { id: true, classId: true },
    });
    for (const row of rows) {
      const target = await tx.classModule.findUnique({
        where: {
          classId_moduleId: { classId: row.classId, moduleId: newParentId },
        },
        select: { id: true },
      });
      if (target) {
        await tx.classModule.delete({ where: { id: row.id } });
      } else {
        await tx.classModule.update({
          where: { id: row.id },
          data: { moduleId: newParentId },
        });
      }
    }
    return;
  }

  if (oldParentId !== null) {
    const newRootId = newParentId ?? moduleId;
    const classes = await tx.classContentItem.findMany({
      where: { removedAt: null, lesson: { is: { moduleId } } },
      select: { classId: true },
      distinct: ['classId'],
    });
    for (const { classId } of classes) {
      await ensureClassModuleGroupOnTop(tx, classId, newRootId);
      if (!(await classHasModuleTreeItems(tx, classId, oldParentId))) {
        await tx.classModule.deleteMany({
          where: { classId, moduleId: oldParentId },
        });
      }
    }
  }
}
