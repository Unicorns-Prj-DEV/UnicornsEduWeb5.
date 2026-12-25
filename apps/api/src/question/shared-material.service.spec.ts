jest.mock('src/prisma/prisma.service', () => ({
  PrismaService: class PrismaServiceMock {},
}));

import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { lmsProfileConfig } from '../lms-profile/lms-profile';
import {
  QUESTION_SET_AUTHOR_ONLY_MESSAGE,
  SharedMaterialService,
} from './shared-material.service';

describe('SharedMaterialService — chuyên đề của bộ', () => {
  const prisma = {
    sharedMaterial: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    question: {
      updateMany: jest.fn(),
      count: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      aggregate: jest.fn(),
    },
    questionLink: {
      deleteMany: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    lessonQuiz: {
      deleteMany: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    module: { findUnique: jest.fn() },
    $transaction: jest.fn(),
  };
  const actionHistory = {
    recordCreate: jest.fn(),
    recordUpdate: jest.fn(),
    recordDelete: jest.fn(),
  };
  const courseAccess = {
    assertCourseExists: jest.fn(),
    resolveActor: jest.fn(),
    assertCanWriteCourseQuestions: jest.fn(),
    resolveCourseQuestionWriteScope: jest.fn(),
  };
  const actor = { userId: 'u1' };
  let service: SharedMaterialService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(
      (cb: (tx: typeof prisma) => unknown) => cb(prisma),
    );
    prisma.module.findUnique.mockResolvedValue({ courseId: 'c1' });
    prisma.question.count.mockResolvedValue(2);
    // Mặc định: đội chuyên môn của khoá (phạm vi `all`).
    courseAccess.resolveActor.mockResolvedValue({
      userId: 'u1',
      staffId: 'staff-lp',
      roles: ['lesson_plan'],
      isAdminUser: false,
    });
    courseAccess.assertCanWriteCourseQuestions.mockResolvedValue('all');
    service = new SharedMaterialService(
      prisma as never,
      actionHistory as never,
      courseAccess as never,
      { config: lmsProfileConfig('jp') } as never,
    );
  });

  it('tạo bộ lưu chuyên đề của bộ', async () => {
    prisma.sharedMaterial.create.mockResolvedValue({ id: 's1', audioId: null });
    const res = await service.create(
      { courseId: 'c1', moduleId: 'm1', title: 'Bài nghe 1', content: '<p>Đoạn văn</p>' },
      actor,
    );
    expect(prisma.sharedMaterial.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ moduleId: 'm1' }) as unknown,
    });
    // Bộ mới chưa có câu → người tạo sửa / xoá được.
    expect(res.viewerCanModify).toBe(true);
  });

  it('chuyên đề khác khoá bị từ chối', async () => {
    prisma.module.findUnique.mockResolvedValue({ courseId: 'c2' });
    await expect(
      service.create(
        { courseId: 'c1', moduleId: 'm9', title: 'X', content: '<p>Đoạn</p>' },
        actor,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.sharedMaterial.create).not.toHaveBeenCalled();
  });

  it('đổi chuyên đề của bộ thì mọi câu trong bộ đi theo', async () => {
    prisma.sharedMaterial.findUnique.mockResolvedValue({
      id: 's1',
      courseId: 'c1',
      moduleId: 'm1',
      content: '<p>Đoạn</p>',
      audioId: null,
    });
    prisma.sharedMaterial.update.mockResolvedValue({
      id: 's1',
      moduleId: 'm2',
      audioId: null,
    });
    await service.update('s1', { moduleId: 'm2' }, actor);
    expect(prisma.question.updateMany).toHaveBeenCalledWith({
      where: { sharedMaterialId: 's1' },
      data: { moduleId: 'm2' },
    });
  });

  describe('phần đầu bộ', () => {
    it('thiếu cả văn bản, ảnh lẫn audio → từ chối', async () => {
      await expect(
        service.create(
          { courseId: 'c1', moduleId: 'm1', title: 'X', content: '<p> &nbsp;</p>' },
          actor,
        ),
      ).rejects.toThrow('Phần đầu bộ cần có văn bản, ảnh hoặc audio.');
      expect(prisma.sharedMaterial.create).not.toHaveBeenCalled();
    });

    it('chỉ có ảnh vẫn hợp lệ', async () => {
      prisma.sharedMaterial.create.mockResolvedValue({ id: 's1', audioId: null });
      await service.create(
        {
          courseId: 'c1',
          moduleId: 'm1',
          title: 'X',
          content: '<p><img src="https://x/a.png"></p>',
        },
        actor,
      );
      expect(prisma.sharedMaterial.create).toHaveBeenCalled();
    });

    it('sửa xoá hết văn bản của bộ chỉ có văn bản → từ chối', async () => {
      prisma.sharedMaterial.findUnique.mockResolvedValue({
        id: 's1',
        courseId: 'c1',
        moduleId: 'm1',
        content: '<p>Đoạn</p>',
        audioId: null,
      });
      await expect(
        service.update('s1', { content: '<p></p>' }, actor),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.sharedMaterial.update).not.toHaveBeenCalled();
    });
  });

  describe('sắp thứ tự câu trong bộ', () => {
    beforeEach(() => {
      prisma.sharedMaterial.findUnique.mockResolvedValue({
        id: 's1',
        courseId: 'c1',
        moduleId: 'm1',
        content: '<p>Đoạn</p>',
        audioId: null,
      });
      prisma.question.findMany.mockResolvedValue([{ id: 'q1' }, { id: 'q2' }]);
    });

    it('lưu vị trí theo thứ tự gửi lên', async () => {
      await service.reorderQuestions('s1', ['q2', 'q1'], actor);
      expect(prisma.question.update).toHaveBeenCalledWith({
        where: { id: 'q2' },
        data: { setPosition: 0 },
      });
      expect(prisma.question.update).toHaveBeenCalledWith({
        where: { id: 'q1' },
        data: { setPosition: 1 },
      });
    });

    it('danh sách không khớp đúng các câu của bộ → từ chối', async () => {
      await expect(
        service.reorderQuestions('s1', ['q1', 'q9'], actor),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.reorderQuestions('s1', ['q1'], actor),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.question.update).not.toHaveBeenCalled();
    });
  });

  describe('chuyển câu vào / ra bộ', () => {
    beforeEach(() => {
      prisma.sharedMaterial.findUnique.mockResolvedValue({
        id: 's1',
        courseId: 'c1',
        moduleId: 'm1',
        content: '<p>Đoạn</p>',
        audioId: null,
      });
      prisma.question.aggregate.mockResolvedValue({
        _max: { setPosition: 2 },
      });
      prisma.questionLink.findMany.mockResolvedValue([]);
      prisma.lessonQuiz.findMany.mockResolvedValue([]);
    });

    it('câu lẻ vào bộ: gỡ mọi link lẻ, nhận chuyên đề bộ, đứng cuối bộ, vào các tiết dùng bộ', async () => {
      prisma.question.findUnique.mockResolvedValue({
        id: 'q9',
        courseId: 'c1',
        moduleId: 'm7',
        sharedMaterialId: null,
        deletedAt: null,
      });
      prisma.questionLink.findMany.mockResolvedValue([
        { lessonId: 'L1', order: 4 },
      ]);
      await service.moveQuestionIn('s1', 'q9', actor);
      expect(prisma.questionLink.deleteMany).toHaveBeenCalledWith({
        where: { questionId: 'q9' },
      });
      expect(prisma.lessonQuiz.deleteMany).toHaveBeenCalledWith({
        where: { questionId: 'q9' },
      });
      expect(prisma.question.update).toHaveBeenCalledWith({
        where: { id: 'q9' },
        data: { sharedMaterialId: 's1', setPosition: 3, moduleId: 'm1' },
      });
      expect(prisma.questionLink.create).toHaveBeenCalledWith({
        data: { lessonId: 'L1', questionId: 'q9', order: 5, points: null },
      });
    });

    it('câu đang thuộc bộ khác → từ chối, không đụng link', async () => {
      prisma.question.findUnique.mockResolvedValue({
        id: 'q9',
        courseId: 'c1',
        moduleId: 'm1',
        sharedMaterialId: 's2',
        deletedAt: null,
      });
      await expect(service.moveQuestionIn('s1', 'q9', actor)).rejects.toThrow(
        'Câu đang thuộc bộ khác — đưa ra khỏi bộ đó trước.',
      );
      expect(prisma.questionLink.deleteMany).not.toHaveBeenCalled();
    });

    it('câu ra khỏi bộ: biến mất khỏi mọi tiết / bài ôn, thành câu lẻ', async () => {
      prisma.question.findUnique.mockResolvedValue({
        id: 'q2',
        courseId: 'c1',
        moduleId: 'm1',
        sharedMaterialId: 's1',
        deletedAt: null,
      });
      await service.moveQuestionOut('s1', 'q2', actor);
      expect(prisma.questionLink.deleteMany).toHaveBeenCalledWith({
        where: { questionId: 'q2' },
      });
      expect(prisma.lessonQuiz.deleteMany).toHaveBeenCalledWith({
        where: { questionId: 'q2' },
      });
      expect(prisma.question.update).toHaveBeenCalledWith({
        where: { id: 'q2' },
        data: { sharedMaterialId: null, setPosition: null },
      });
      expect(prisma.questionLink.create).not.toHaveBeenCalled();
    });

    it('câu không thuộc bộ này → 404 khi đưa ra', async () => {
      prisma.question.findUnique.mockResolvedValue({
        id: 'q2',
        courseId: 'c1',
        moduleId: 'm1',
        sharedMaterialId: null,
        deletedAt: null,
      });
      await expect(service.moveQuestionOut('s1', 'q2', actor)).rejects.toThrow(
        'Câu không thuộc bộ này.',
      );
    });
  });

  describe('xoá bộ', () => {
    beforeEach(() => {
      prisma.sharedMaterial.findUnique.mockResolvedValue({
        id: 's1',
        courseId: 'c1',
        moduleId: 'm1',
        content: '<p>Đoạn</p>',
        audioId: null,
        deletedAt: null,
      });
      prisma.sharedMaterial.update.mockResolvedValue({ id: 's1' });
    });

    it('xoá mềm bộ và mọi câu trong bộ, gỡ khỏi mọi tiết / bài ôn', async () => {
      await service.delete('s1', actor);
      const inSet = { question: { sharedMaterialId: 's1' } };
      expect(prisma.questionLink.deleteMany).toHaveBeenCalledWith({
        where: inSet,
      });
      expect(prisma.lessonQuiz.deleteMany).toHaveBeenCalledWith({
        where: inSet,
      });
      expect(prisma.question.updateMany).toHaveBeenCalledWith({
        where: { sharedMaterialId: 's1', deletedAt: null },
        data: { deletedAt: expect.any(Date) as unknown },
      });
      expect(prisma.sharedMaterial.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: { deletedAt: expect.any(Date) as unknown },
      });
    });

    it('giữ nguyên dòng bộ để lượt đã bắt đầu / đã nộp còn xem lại được', async () => {
      await service.delete('s1', actor);
      expect(prisma.sharedMaterial.delete).not.toHaveBeenCalled();
      // Câu giữ liên kết bộ: xem lại lượt đọc snapshot + bộ qua id.
      expect(prisma.question.updateMany).not.toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ sharedMaterialId: null }) as unknown,
        }),
      );
    });

    it('bộ đã xoá không còn sửa / xoá được', async () => {
      prisma.sharedMaterial.findUnique.mockResolvedValue({
        id: 's1',
        courseId: 'c1',
        moduleId: 'm1',
        content: '<p>Đoạn</p>',
        audioId: null,
        deletedAt: new Date(),
      });
      await expect(service.delete('s1', actor)).rejects.toThrow(
        'Không tìm thấy tư liệu.',
      );
    });
  });

  describe('tác giả câu hỏi trong bộ (gia sư / Trưởng ban Đào tạo)', () => {
    const set = {
      id: 's1',
      courseId: 'c1',
      moduleId: 'm1',
      content: '<p>Đoạn</p>',
      audioId: null,
      deletedAt: null,
    };
    const loose = (createdByStaffId: string | null) => ({
      id: 'q9',
      courseId: 'c1',
      moduleId: 'm1',
      sharedMaterialId: null,
      createdByStaffId,
      deletedAt: null,
    });

    beforeEach(() => {
      courseAccess.resolveActor.mockResolvedValue({
        userId: 'u-teacher',
        staffId: 'staff-teacher',
        roles: ['teacher'],
        isAdminUser: false,
      });
      courseAccess.assertCanWriteCourseQuestions.mockResolvedValue('own');
      prisma.sharedMaterial.findUnique.mockResolvedValue(set);
      prisma.sharedMaterial.update.mockResolvedValue({ id: 's1' });
      prisma.question.aggregate.mockResolvedValue({ _max: { setPosition: 0 } });
      prisma.questionLink.findMany.mockResolvedValue([]);
      prisma.lessonQuiz.findMany.mockResolvedValue([]);
    });

    it('chuyển câu của mình vào bộ được', async () => {
      prisma.question.findUnique.mockResolvedValue(loose('staff-teacher'));
      await service.moveQuestionIn('s1', 'q9', actor);
      expect(prisma.question.update).toHaveBeenCalled();
    });

    it.each([
      ['câu của người khác', 'staff-other'],
      ['câu của đội (không rõ tác giả)', null],
    ])('chuyển %s vào bộ → 403, không gỡ link', async (_l, author) => {
      prisma.question.findUnique.mockResolvedValue(loose(author));
      await expect(
        service.moveQuestionIn('s1', 'q9', actor),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.questionLink.deleteMany).not.toHaveBeenCalled();
    });

    it('đưa câu của người khác ra khỏi bộ → 403', async () => {
      prisma.question.findUnique.mockResolvedValue({
        ...loose('staff-other'),
        sharedMaterialId: 's1',
      });
      await expect(
        service.moveQuestionOut('s1', 'q9', actor),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.question.update).not.toHaveBeenCalled();
    });

    it('xoá bộ còn câu của người khác → 403, không xoá gì', async () => {
      prisma.question.count.mockResolvedValue(1);
      await expect(service.delete('s1', actor)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.question.count).toHaveBeenCalledWith({
        where: {
          sharedMaterialId: 's1',
          deletedAt: null,
          OR: [
            { createdByStaffId: null },
            { createdByStaffId: { not: 'staff-teacher' } },
          ],
        },
      });
      expect(prisma.question.updateMany).not.toHaveBeenCalled();
      expect(prisma.sharedMaterial.update).not.toHaveBeenCalled();
    });

    it('xoá bộ mà mọi câu đều của mình → xoá được', async () => {
      prisma.question.count.mockResolvedValue(0);
      await service.delete('s1', actor);
      expect(prisma.sharedMaterial.update).toHaveBeenCalled();
    });

    it('đội chuyên môn xoá bộ có câu của người khác, không đếm tác giả', async () => {
      courseAccess.assertCanWriteCourseQuestions.mockResolvedValue('all');
      await service.delete('s1', actor);
      expect(prisma.question.count).not.toHaveBeenCalled();
      expect(prisma.sharedMaterial.update).toHaveBeenCalled();
    });

    it('403 nêu rõ lý do và số câu của người khác', async () => {
      prisma.question.count.mockResolvedValue(2);
      await expect(service.delete('s1', actor)).rejects.toThrow(
        `${QUESTION_SET_AUTHOR_ONLY_MESSAGE} Bộ này có 2 câu của người khác.`,
      );
    });

    it.each([
      ['sửa phần đầu bộ', () => service.update('s1', { title: 'Mới' }, actor)],
      [
        'đổi thứ tự câu trong bộ',
        () => service.reorderQuestions('s1', ['q2', 'q1'], actor),
      ],
    ])(
      '%s khi bộ có câu của người khác → 403, không ghi gì',
      async (_l, run) => {
        prisma.question.count.mockResolvedValue(1);
        prisma.question.findMany.mockResolvedValue([
          { id: 'q1' },
          { id: 'q2' },
        ]);
        await expect(run()).rejects.toThrow(
          `${QUESTION_SET_AUTHOR_ONLY_MESSAGE} Bộ này có 1 câu của người khác.`,
        );
        expect(prisma.question.count).toHaveBeenCalledWith({
          where: {
            sharedMaterialId: 's1',
            deletedAt: null,
            OR: [
              { createdByStaffId: null },
              { createdByStaffId: { not: 'staff-teacher' } },
            ],
          },
        });
        expect(prisma.sharedMaterial.update).not.toHaveBeenCalled();
        expect(prisma.question.update).not.toHaveBeenCalled();
        expect(prisma.question.updateMany).not.toHaveBeenCalled();
      },
    );

    it('sửa phần đầu bộ mà mọi câu đều của mình → sửa được', async () => {
      prisma.question.count.mockResolvedValue(0);
      prisma.sharedMaterial.update.mockResolvedValue({
        id: 's1',
        moduleId: 'm1',
        audioId: null,
      });
      const res = await service.update('s1', { title: 'Mới' }, actor);
      expect(prisma.sharedMaterial.update).toHaveBeenCalled();
      expect(res.viewerCanModify).toBe(true);
    });

    it('đổi thứ tự câu mà mọi câu đều của mình → lưu', async () => {
      prisma.question.count.mockResolvedValue(0);
      prisma.question.findMany.mockResolvedValue([{ id: 'q1' }, { id: 'q2' }]);
      await service.reorderQuestions('s1', ['q2', 'q1'], actor);
      expect(prisma.question.update).toHaveBeenCalledTimes(2);
    });

    it('đội chuyên môn sửa phần đầu / đổi thứ tự bộ có câu của người khác', async () => {
      courseAccess.assertCanWriteCourseQuestions.mockResolvedValue('all');
      prisma.question.findMany.mockResolvedValue([{ id: 'q1' }, { id: 'q2' }]);
      prisma.sharedMaterial.update.mockResolvedValue({
        id: 's1',
        moduleId: 'm1',
        audioId: null,
      });
      await service.update('s1', { title: 'Mới' }, actor);
      await service.reorderQuestions('s1', ['q2', 'q1'], actor);
      expect(prisma.sharedMaterial.update).toHaveBeenCalled();
      expect(prisma.question.update).toHaveBeenCalledTimes(2);
      // Chỉ còn đếm số câu cho response, không đếm câu của người khác.
      expect(prisma.question.count).not.toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.anything() as unknown,
          }) as unknown,
        }),
      );
    });
  });

  describe('viewerCanModify trong danh sách bộ', () => {
    const ids = ['s-own', 's-mixed', 's-empty'];

    beforeEach(() => {
      prisma.sharedMaterial.findMany.mockResolvedValue([
        {
          id: 's-own',
          courseId: 'c1',
          audioId: null,
          _count: { questions: 2 },
        },
        {
          id: 's-mixed',
          courseId: 'c1',
          audioId: null,
          _count: { questions: 3 },
        },
        {
          id: 's-empty',
          courseId: 'c1',
          audioId: null,
          _count: { questions: 0 },
        },
      ]);
      courseAccess.resolveActor.mockResolvedValue({
        userId: 'u-teacher',
        staffId: 'staff-teacher',
        roles: ['teacher'],
        isAdminUser: false,
      });
    });

    const flags = (rows: { id: string; viewerCanModify: boolean }[]) =>
      Object.fromEntries(rows.map((r) => [r.id, r.viewerCanModify]));

    it('gia sư: chỉ bộ mà mọi câu là của mình (bộ chưa có câu cũng được)', async () => {
      courseAccess.resolveCourseQuestionWriteScope.mockResolvedValue('own');
      prisma.question.findMany.mockResolvedValue([
        { sharedMaterialId: 's-mixed' },
      ]);
      const rows = await service.list('c1', actor);
      expect(flags(rows)).toEqual({
        's-own': true,
        's-mixed': false,
        's-empty': true,
      });
      expect(prisma.question.findMany).toHaveBeenCalledWith({
        where: {
          sharedMaterialId: { in: ids },
          deletedAt: null,
          OR: [
            { createdByStaffId: null },
            { createdByStaffId: { not: 'staff-teacher' } },
          ],
        },
        distinct: ['sharedMaterialId'],
        select: { sharedMaterialId: true },
      });
    });

    it('đội chuyên môn / Admin: mọi bộ được, không tra tác giả', async () => {
      courseAccess.resolveCourseQuestionWriteScope.mockResolvedValue('all');
      const rows = await service.list('c1', actor);
      expect(flags(rows)).toEqual({
        's-own': true,
        's-mixed': true,
        's-empty': true,
      });
      expect(prisma.question.findMany).not.toHaveBeenCalled();
    });

    it('không ghi được ngân hàng của khoá: mọi bộ không được', async () => {
      courseAccess.resolveCourseQuestionWriteScope.mockResolvedValue(null);
      const rows = await service.list('c1', actor);
      expect(Object.values(flags(rows))).toEqual([false, false, false]);
    });
  });
});
