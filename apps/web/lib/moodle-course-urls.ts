import { MOODLE_COURSE_URL_PATTERN } from "@/dtos/moodle-student-sync.dto";

/** Id khoá Moodle trong link `…/course/view.php?id=N`; sai dạng hoặc `id ≤ 1` (trang chủ) → null. */
export function parseMoodleCourseId(url: string): number | null {
  if (!MOODLE_COURSE_URL_PATTERN.test(url)) return null;
  const match = /[?&]id=(\d+)/.exec(url);
  const id = match ? Number(match[1]) : NaN;
  return Number.isSafeInteger(id) && id > 1 ? id : null;
}

/** Bỏ khoảng trắng hai đầu + dòng trống (dòng trống không gửi lên API). */
export function cleanMoodleCourseUrls(urls: readonly string[]): string[] {
  return urls.map((url) => url.trim()).filter(Boolean);
}

/**
 * Lỗi từng dòng của form Liên kết Moodle của lớp: sai dạng hoặc trùng khoá Moodle với dòng trên.
 * Dòng trống → null (bỏ qua). Backend kiểm tra lại chính thức.
 */
export function validateMoodleCourseUrls(urls: readonly string[]): (string | null)[] {
  const seen = new Map<number, number>();
  return urls.map((raw, index) => {
    const url = raw.trim();
    if (!url) return null;
    const id = parseMoodleCourseId(url);
    if (id === null) return "Sai dạng https://tinthpt.uniedu.vn/course/view.php?id=<số>.";
    const firstRow = seen.get(id);
    if (firstRow !== undefined) return `Trùng khoá Moodle ở dòng ${firstRow + 1}.`;
    seen.set(id, index);
    return null;
  });
}
