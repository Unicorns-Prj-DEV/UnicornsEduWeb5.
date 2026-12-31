import { AttendanceStatus } from '../../generated/client';
import {
  findOneTimeChargedAmounts,
  resolveOneTimeShortfall,
} from './one-time-charge.util';

type Row = { studentId: string; tuitionFee: number | null };

function mockDb(rows: Row[]) {
  const findMany = jest
    .fn<Promise<Row[]>, [{ where: Record<string, unknown> }]>()
    .mockResolvedValue(rows);
  return { db: { attendance: { findMany } } as never, findMany };
}

describe('findOneTimeChargedAmounts', () => {
  it('sums the tuition actually charged per student', async () => {
    const { db, findMany } = mockDb([
      { studentId: 's1', tuitionFee: 1600000 },
      { studentId: 's1', tuitionFee: 399000 },
      { studentId: 's2', tuitionFee: 1999000 },
    ]);

    const result = await findOneTimeChargedAmounts(db, {
      classId: 'c1',
      studentIds: ['s1', 's2', 's3'],
      excludeSessionId: 'sess-1',
    });

    expect(result).toEqual(
      new Map([
        ['s1', 1999000],
        ['s2', 1999000],
      ]),
    );
    expect(result.has('s3')).toBe(false);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          studentId: { in: ['s1', 's2', 's3'] },
          status: {
            in: [
              AttendanceStatus.present,
              AttendanceStatus.excused,
              AttendanceStatus.absent,
            ],
          },
          tuitionFee: { gt: 0 },
          session: { classId: 'c1', id: { not: 'sess-1' } },
        },
      }),
    );
  });

  it('scans the whole class when no students are given', async () => {
    const { db, findMany } = mockDb([]);

    await findOneTimeChargedAmounts(db, { classId: 'c1' });

    const { where } = findMany.mock.calls[0][0];
    expect(where.studentId).toBeUndefined();
    expect(where.session).toEqual({ classId: 'c1' });
  });

  it('skips the query for an empty student list', async () => {
    const { db, findMany } = mockDb([]);

    const result = await findOneTimeChargedAmounts(db, {
      classId: 'c1',
      studentIds: [],
    });

    expect(result.size).toBe(0);
    expect(findMany).not.toHaveBeenCalled();
  });
});

describe('resolveOneTimeShortfall', () => {
  it('returns the missing part of the package', () => {
    expect(resolveOneTimeShortfall(1999000, 1600001)).toBe(398999);
  });

  it('never goes negative when overcharged', () => {
    expect(resolveOneTimeShortfall(1600000, 1999000)).toBe(0);
  });

  it('returns 0 for an empty package', () => {
    expect(resolveOneTimeShortfall(null, 1600000)).toBe(0);
    expect(resolveOneTimeShortfall(0, 1600000)).toBe(0);
  });
});
