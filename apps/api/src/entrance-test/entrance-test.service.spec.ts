import {
  LessonKind,
  StudentClassStatus,
  StudentLearningStage,
} from 'generated/enums';
import {
  AUTO_OFFICIAL_ON_TOPUP_DESCRIPTION,
  EntranceTestService,
} from './entrance-test.service';
import {
  birthYearVisibleWhere,
  isVisibleForBirthYear,
} from './birth-year-filter';

function makeTx() {
  return {
    class: { findFirst: jest.fn().mockResolvedValue({ id: 'cls-test' }) },
    studentInfo: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    studentClass: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    classContentItem: { findMany: jest.fn().mockResolvedValue([]) },
  };
}

function makeService(profile: string, tx = makeTx()) {
  const actionHistory = {
    recordUpdate: jest.fn().mockResolvedValue(undefined),
  };
  const accessSync = {
    enqueueAccessSync: jest.fn().mockResolvedValue(undefined),
  };
  const service = new EntranceTestService(
    tx as never,
    { config: { profile } } as never,
    actionHistory as never,
    accessSync as never,
  );
  return { service, tx, actionHistory, accessSync };
}

describe('EntranceTestService', () => {
  describe('findClassId', () => {
    it('ngoài ENG luôn null, không truy vấn', async () => {
      const { service, tx } = makeService('jp');
      await expect(service.findClassId()).resolves.toBeNull();
      expect(tx.class.findFirst).not.toHaveBeenCalled();
    });

    it('ENG trả lớp được đánh dấu', async () => {
      const { service, tx } = makeService('eng');
      await expect(service.findClassId()).resolves.toBe('cls-test');
      expect(tx.class.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { isEntranceTest: true } }),
      );
    });
  });

  describe('enrollNewStudents', () => {
    it('chỉ thêm hồ sơ giai đoạn test, bỏ người đã có bản ghi trong lớp', async () => {
      const { service, tx } = makeService('eng');
      tx.studentInfo.findMany.mockResolvedValue([{ id: 's1' }, { id: 's2' }]);
      tx.studentClass.findMany.mockResolvedValue([{ studentId: 's2' }]);

      await service.enrollNewStudents(tx as never, ['s1', 's2', 's3']);

      expect(tx.studentInfo.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: { in: ['s1', 's2', 's3'] },
            learningStage: StudentLearningStage.test,
          },
        }),
      );
      expect(tx.studentClass.createMany).toHaveBeenCalledWith({
        data: [
          {
            classId: 'cls-test',
            studentId: 's1',
            status: StudentClassStatus.active,
          },
        ],
      });
    });

    it('chưa lớp nào được đánh dấu → bỏ qua im lặng', async () => {
      const { service, tx } = makeService('eng');
      tx.class.findFirst.mockResolvedValue(null);
      await service.enrollNewStudents(tx as never, ['s1']);
      expect(tx.studentClass.createMany).not.toHaveBeenCalled();
    });

    it('ngoài ENG không thêm', async () => {
      const { service, tx } = makeService('it');
      await service.enrollNewStudents(tx as never, ['s1']);
      expect(tx.studentInfo.findMany).not.toHaveBeenCalled();
      expect(tx.studentClass.createMany).not.toHaveBeenCalled();
    });
  });

  describe('onLearningStageChanged', () => {
    it('rời giai đoạn test → rời lớp (inactive)', async () => {
      const { service, tx } = makeService('eng');
      await service.onLearningStageChanged(
        tx as never,
        's1',
        StudentLearningStage.test,
        StudentLearningStage.trial,
      );
      expect(tx.studentClass.updateMany).toHaveBeenCalledWith({
        where: {
          classId: 'cls-test',
          studentId: 's1',
          status: StudentClassStatus.active,
        },
        data: { status: StudentClassStatus.inactive },
      });
    });

    it('đổi về lại test không tự vào lại, trial→official không đụng lớp', async () => {
      const { service, tx } = makeService('eng');
      await service.onLearningStageChanged(
        tx as never,
        's1',
        StudentLearningStage.official,
        StudentLearningStage.test,
      );
      await service.onLearningStageChanged(
        tx as never,
        's1',
        StudentLearningStage.trial,
        StudentLearningStage.official,
      );
      expect(tx.studentClass.updateMany).not.toHaveBeenCalled();
      expect(tx.studentClass.createMany).not.toHaveBeenCalled();
    });
  });

  describe('promoteOnWalletTopup', () => {
    it.each([StudentLearningStage.test, StudentLearningStage.trial])(
      '%s + nạp dương → official, ghi lịch sử, đồng bộ quyền',
      async (stage) => {
        const { service, tx, actionHistory, accessSync } = makeService('jp');
        tx.studentInfo.findUnique.mockResolvedValue({
          id: 's1',
          learningStage: stage,
        });

        const changed = await service.promoteOnWalletTopup(tx as never, {
          studentId: 's1',
          amount: 500_000,
        });

        expect(changed).toBe(true);
        expect(tx.studentInfo.update).toHaveBeenCalledWith({
          where: { id: 's1' },
          data: { learningStage: StudentLearningStage.official },
        });
        expect(accessSync.enqueueAccessSync).toHaveBeenCalledWith(tx, ['s1']);
        expect(actionHistory.recordUpdate).toHaveBeenCalledWith(
          tx,
          expect.objectContaining({
            entityType: 'student',
            entityId: 's1',
            description: AUTO_OFFICIAL_ON_TOPUP_DESCRIPTION,
            beforeValue: { learningStage: stage },
            afterValue: { learningStage: StudentLearningStage.official },
          }),
        );
      },
    );

    it('ENG: test lên official thì rời Lớp test đầu vào', async () => {
      const { service, tx } = makeService('eng');
      tx.studentInfo.findUnique.mockResolvedValue({
        id: 's1',
        learningStage: StudentLearningStage.test,
      });
      await service.promoteOnWalletTopup(tx as never, {
        studentId: 's1',
        amount: 1,
      });
      expect(tx.studentClass.updateMany).toHaveBeenCalled();
    });

    it('số tiền ≤ 0 hoặc đã official → không đổi', async () => {
      const { service, tx, actionHistory } = makeService('eng');
      await expect(
        service.promoteOnWalletTopup(tx as never, {
          studentId: 's1',
          amount: 0,
        }),
      ).resolves.toBe(false);
      expect(tx.studentInfo.findUnique).not.toHaveBeenCalled();

      tx.studentInfo.findUnique.mockResolvedValue({
        id: 's1',
        learningStage: StudentLearningStage.official,
      });
      await expect(
        service.promoteOnWalletTopup(tx as never, {
          studentId: 's1',
          amount: 100,
        }),
      ).resolves.toBe(false);
      expect(tx.studentInfo.update).not.toHaveBeenCalled();
      expect(actionHistory.recordUpdate).not.toHaveBeenCalled();
    });
  });

  describe('resolveForUser', () => {
    const inClass = (birthYear: number | null) => ({
      classId: 'cls-test',
      student: { birthYear },
    });

    it('không trong lớp → cả hai null, không truy vấn lần giao', async () => {
      const { service, tx } = makeService('eng');
      tx.studentClass.findFirst.mockResolvedValueOnce(null);
      await expect(service.resolveForUser('u1')).resolves.toEqual({
        classId: null,
        assignmentId: null,
      });
      expect(tx.studentClass.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            classId: 'cls-test',
            status: StudentClassStatus.active,
            student: { userId: 'u1' },
          },
        }),
      );
      expect(tx.classContentItem.findMany).not.toHaveBeenCalled();
    });

    it('ngoài ENG → null, không truy vấn', async () => {
      const { service, tx } = makeService('jp');
      await expect(service.resolveForUser('u1')).resolves.toEqual({
        classId: null,
        assignmentId: null,
      });
      expect(tx.studentClass.findFirst).not.toHaveBeenCalled();
    });

    it('năm sinh khớp đúng 1 lần giao → assignmentId, lọc theo năm sinh', async () => {
      const { service, tx } = makeService('eng');
      tx.studentClass.findFirst.mockResolvedValueOnce(inClass(2016));
      tx.classContentItem.findMany.mockResolvedValueOnce([{ id: 'ci-56' }]);
      await expect(service.resolveForUser('u1')).resolves.toEqual({
        classId: 'cls-test',
        assignmentId: 'ci-56',
      });
      expect(tx.classContentItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            classId: 'cls-test',
            hiddenAt: null,
            lesson: { kind: LessonKind.practice, archivedAt: null },
            ...birthYearVisibleWhere(2016),
          }),
          take: 2,
        }),
      );
    });

    it('thấy nhiều hoặc 0 lần giao → assignmentId null (về trang lớp)', async () => {
      const { service, tx } = makeService('eng');
      tx.studentClass.findFirst.mockResolvedValueOnce(inClass(2012));
      tx.classContentItem.findMany.mockResolvedValueOnce([
        { id: 'ci-910' },
        { id: 'ci-hsg' },
      ]);
      await expect(service.resolveForUser('u1')).resolves.toEqual({
        classId: 'cls-test',
        assignmentId: null,
      });

      tx.studentClass.findFirst.mockResolvedValueOnce(inClass(2014));
      tx.classContentItem.findMany.mockResolvedValueOnce([]);
      await expect(service.resolveForUser('u1')).resolves.toEqual({
        classId: 'cls-test',
        assignmentId: null,
      });
    });

    it('chưa có năm sinh → không lọc năm sinh', async () => {
      const { service, tx } = makeService('eng');
      tx.studentClass.findFirst.mockResolvedValueOnce(inClass(null));
      tx.classContentItem.findMany.mockResolvedValueOnce([
        { id: 'a' },
        { id: 'b' },
      ]);
      await service.resolveForUser('u1');
      const where = tx.classContentItem.findMany.mock.calls[0][0].where;
      expect(where).not.toHaveProperty('OR');
    });
  });
});

describe('birth-year filter', () => {
  it('danh sách rỗng hoặc học sinh chưa có năm sinh → thấy', () => {
    expect(isVisibleForBirthYear([], 2012)).toBe(true);
    expect(isVisibleForBirthYear([2016], null)).toBe(true);
    expect(isVisibleForBirthYear([2012], 2012)).toBe(true);
    expect(isVisibleForBirthYear([2012], 2016)).toBe(false);
  });

  it('where Prisma: null → không lọc; có năm → rỗng hoặc chứa năm', () => {
    expect(birthYearVisibleWhere(null)).toEqual({});
    expect(birthYearVisibleWhere(2012)).toEqual({
      OR: [
        { targetBirthYears: { isEmpty: true } },
        { targetBirthYears: { has: 2012 } },
      ],
    });
  });
});
