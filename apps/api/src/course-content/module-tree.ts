import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../generated/client';

type Tx = Prisma.TransactionClient;

/**
 * Cây chuyên đề 2 tầng (ADR 2026-12-30-nested-modules): chuyên đề gốc (`parentId = null`)
 * chứa tiết và/hoặc chuyên đề con; chuyên đề con chỉ chứa tiết.
 */

/** Tiết thuộc chuyên đề `moduleId` hoặc thuộc một chuyên đề con của nó. */
export function moduleTreeLessonWhere(
  moduleId: string,
): Prisma.LessonWhereInput {
  return {
    OR: [{ moduleId }, { module: { is: { parentId: moduleId } } }],
  };
}

/** Chuyên đề gốc của một chuyên đề (chính nó nếu đã là gốc). */
export function rootModuleIdOf(courseModule: {
  id: string;
  parentId: string | null;
}): string {
  return courseModule.parentId ?? courseModule.id;
}

/** Tra chuyên đề gốc theo id; null khi chuyên đề không tồn tại. */
export async function findRootModuleId(
  tx: Tx,
  moduleId: string,
): Promise<string | null> {
  const courseModule = await tx.module.findUnique({
    where: { id: moduleId },
    select: { id: true, parentId: true },
  });
  return courseModule ? rootModuleIdOf(courseModule) : null;
}

export interface ModuleParentCheck {
  /** Chuyên đề đang chuyển; null khi đang tạo mới. */
  moduleId: string | null;
  /** Khoá của chuyên đề đang tạo/chuyển. */
  courseId: string;
  /** Số chuyên đề con hiện có của chuyên đề đang chuyển (0 khi tạo mới). */
  childCount: number;
  /** Chuyên đề cha đích; null = chuyên đề gốc (luôn hợp lệ). */
  parent: { id: string; courseId: string; parentId: string | null } | null;
}

/**
 * Chặn (400) khi đặt `parent` làm cha là sai luật cây 2 tầng. Dùng chung cho tạo mới
 * và chuyển chuyên đề; thông báo hiện thẳng lên toast nên viết cho người soạn bài đọc.
 */
export function assertValidModuleParent(check: ModuleParentCheck): void {
  const { moduleId, courseId, childCount, parent } = check;
  if (!parent) return;
  // Thứ tự kiểm: lỗi "chọn nhầm chỗ" (khác khoá, chính nó) trước lỗi độ sâu, để
  // thông báo chỉ đúng nguyên nhân gốc khi nhiều luật cùng sai.
  if (parent.courseId !== courseId) {
    throw new BadRequestException(
      'Chuyên đề cha phải thuộc cùng khoá học. Tải lại trang rồi thử lại.',
    );
  }
  if (moduleId !== null && parent.id === moduleId) {
    throw new BadRequestException('Không thể chuyển chuyên đề vào chính nó.');
  }
  if (parent.parentId !== null) {
    throw new BadRequestException(
      'Chỉ chuyển được vào chuyên đề gốc — chuyên đề con không chứa thêm chuyên đề con (tối đa 2 tầng).',
    );
  }
  if (childCount > 0) {
    throw new BadRequestException(
      `Chuyên đề đang có ${childCount} chuyên đề con nên không chuyển vào chuyên đề khác được. Chuyển các chuyên đề con ra ngoài trước.`,
    );
  }
}
