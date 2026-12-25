import type { Prisma } from '../../generated/client';

/**
 * Năm sinh áp dụng của lần giao (Lớp test đầu vào, ENG): tập rỗng = mọi học sinh
 * thấy; học sinh chưa có năm sinh thấy mọi lần giao.
 */
export function isVisibleForBirthYear(
  targetBirthYears: readonly number[] | null | undefined,
  birthYear: number | null | undefined,
): boolean {
  if (birthYear == null) return true;
  if (!targetBirthYears || targetBirthYears.length === 0) return true;
  return targetBirthYears.includes(birthYear);
}

/** Điều kiện Prisma tương đương `isVisibleForBirthYear` cho truy vấn lần giao. */
export function birthYearVisibleWhere(
  birthYear: number | null | undefined,
): Prisma.ClassContentItemWhereInput {
  if (birthYear == null) return {};
  return {
    OR: [
      { targetBirthYears: { isEmpty: true } },
      { targetBirthYears: { has: birthYear } },
    ],
  };
}
