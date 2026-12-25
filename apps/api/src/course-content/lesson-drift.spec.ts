import { driftedQuestions } from './lesson-drift';

const live = [
  { questionId: 'q1', content: 'Câu 1', options: ['A', 'B', 'C', 'D'] },
  { questionId: 'q2', content: 'Câu 2', options: null },
];

const answer = (
  questionId: string,
  content: string,
  options: unknown,
  optionOrder: number[] = [],
) => ({ questionId, content, options, optionOrder });

describe('driftedQuestions (Đề lệch, 25/12/2026)', () => {
  it('chưa có bài làm → không lệch', () => {
    expect(driftedQuestions(live, [])).toEqual([]);
  });

  it('bài làm khớp đề, kể cả phương án đã đảo → không lệch', () => {
    const attempts = [
      {
        answers: [
          // hiển thị D, A, B, C = gốc 3, 0, 1, 2
          answer('q1', 'Câu 1', ['D', 'A', 'B', 'C'], [3, 0, 1, 2]),
          answer('q2', 'Câu 2', null),
        ],
      },
    ];
    expect(driftedQuestions(live, attempts)).toEqual([]);
  });

  it('câu thêm sau khi bài bắt đầu → lệch, đếm số bài thiếu câu', () => {
    const attempts = [
      { answers: [answer('q1', 'Câu 1', ['A', 'B', 'C', 'D'])] },
      {
        answers: [
          answer('q1', 'Câu 1', ['A', 'B', 'C', 'D']),
          answer('q2', 'Câu 2', null),
        ],
      },
      { answers: [answer('q1', 'Câu 1', ['A', 'B', 'C', 'D'])] },
    ];
    expect(driftedQuestions(live, attempts)).toEqual([
      { questionId: 'q2', staleAttempts: 2 },
    ]);
  });

  it('sửa lời câu hoặc phương án → lệch', () => {
    const attempts = [
      {
        answers: [
          answer('q1', 'Câu 1', ['A', 'B', 'C', 'X']),
          answer('q2', 'Câu 2 cũ', null),
        ],
      },
    ];
    expect(driftedQuestions(live, attempts)).toEqual([
      { questionId: 'q1', staleAttempts: 1 },
      { questionId: 'q2', staleAttempts: 1 },
    ]);
  });

  it('câu đã bỏ khỏi tiết không được báo', () => {
    const attempts = [
      {
        answers: [
          answer('q1', 'Câu 1', ['A', 'B', 'C', 'D']),
          answer('q2', 'Câu 2', null),
          answer('q-removed', 'Câu bỏ', null),
        ],
      },
    ];
    expect(driftedQuestions(live, attempts)).toEqual([]);
  });
});
