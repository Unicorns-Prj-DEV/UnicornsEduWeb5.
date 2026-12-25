import { orderingKeyOf } from 'src/attempt/shuffle';

/** Câu trong đề hiện tại của tiết (bản sống trong ngân hàng). */
export interface DriftLiveQuestion {
  questionId: string;
  content: string;
  options: unknown;
}

/** Snapshot một câu trong bài làm (`attempt_answers`). */
export interface DriftSnapshotAnswer {
  questionId: string;
  content: string;
  options: unknown;
  /** `optionOrder[i]` = chỉ số gốc của phương án hiển thị thứ i; rỗng = không đảo. */
  optionOrder: number[];
}

export interface DriftAttempt {
  answers: DriftSnapshotAnswer[];
}

/** Một câu lệch: số bài làm của lần giao đang dùng bản cũ (thiếu câu, hoặc lời câu / phương án khác). */
export interface DriftedQuestion {
  questionId: string;
  staleAttempts: number;
}

function stringOptions(options: unknown): string[] {
  return Array.isArray(options)
    ? options.map((o) => (typeof o === 'string' ? o : ''))
    : [];
}

function sameStrings(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

/** Snapshot giữ đúng lời câu và phương án (theo thứ tự gốc) của câu sống không. */
function snapshotMatches(
  live: DriftLiveQuestion,
  answer: DriftSnapshotAnswer,
): boolean {
  if (answer.content !== live.content) return false;
  // Phương án snapshot theo thứ tự hiển thị (đã đảo) → đưa về thứ tự gốc rồi so.
  const original = orderingKeyOf(
    stringOptions(answer.options),
    answer.optionOrder,
  );
  return sameStrings(original, stringOptions(live.options));
}

/**
 * Đề lệch (CONTEXT.md, 25/12/2026): xét từng câu **còn trong đề hiện tại**; câu
 * lệch khi có bài làm của lần giao không có câu đó, hoặc có với lời câu /
 * phương án khác. Câu đã bỏ khỏi tiết không xét. Đáp án, giải thích không so —
 * sửa chúng đã áp vào bài làm cũ (chấm lại). Trả theo thứ tự `live`, chỉ câu lệch.
 */
export function driftedQuestions(
  live: DriftLiveQuestion[],
  attempts: DriftAttempt[],
): DriftedQuestion[] {
  if (attempts.length === 0) return [];
  const byAttempt = attempts.map(
    (attempt) =>
      new Map(attempt.answers.map((answer) => [answer.questionId, answer])),
  );
  const result: DriftedQuestion[] = [];
  for (const question of live) {
    const staleAttempts = byAttempt.filter((answers) => {
      const answer = answers.get(question.questionId);
      return !answer || !snapshotMatches(question, answer);
    }).length;
    if (staleAttempts > 0) {
      result.push({ questionId: question.questionId, staleAttempts });
    }
  }
  return result;
}
