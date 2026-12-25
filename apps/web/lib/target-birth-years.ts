/**
 * Năm sinh áp dụng (Lớp test đầu vào): các năm hiện ra để chọn.
 * Học sinh phổ thông 5–19 tuổi → năm hiện tại −19 … −5, mới nhất trước;
 * giữ cả năm đã lưu nằm ngoài khoảng để không mất lựa chọn cũ.
 */
export function birthYearOptions(currentYear: number, selected: readonly number[] = []): number[] {
  const years = new Set<number>(selected);
  for (let age = 5; age <= 19; age += 1) years.add(currentYear - age);
  return [...years].sort((a, b) => b - a);
}

/** Bật/tắt một năm; kết quả tăng dần, không trùng. */
export function toggleBirthYear(selected: readonly number[], year: number): number[] {
  const next = new Set(selected);
  if (next.has(year)) next.delete(year);
  else next.add(year);
  return [...next].sort((a, b) => a - b);
}

/** So hai tập năm (không quan tâm thứ tự). */
export function sameBirthYears(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((year) => set.has(year));
}
