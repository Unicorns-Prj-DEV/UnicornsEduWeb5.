/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaServiceMock {},
}));

jest.mock('../../generated/client', () => ({}));

jest.mock('../action-history/action-history.service', () => ({
  ActionHistoryService: class ActionHistoryServiceMock {},
}));

import { NotFoundException } from '@nestjs/common';
import { LessonKind, StaffRole, UserRole } from 'generated/enums';
import { FormerClassTeacherForbiddenException } from 'src/class/standing-teacher-filter';
import { CourseAccessService } from '../class/course-access.service';
import { ClassLessonViewService } from './class-lesson-view.service';
import { PracticeQuestionLinkService } from './practice-question-link.service';

const question = (id: string, content: string, options: string[] | null) => ({
  id,
  courseId: 'course-1',
  moduleId: 'mod-1',
  difficultyLevelId: 'd-1',
  skills: [],
  type: 'single_choice',
  content,
  options,
  correctIndex: 0,
  tfAnswerKey: [],
  explanation: `Giải thích ${id}`,
  answerGuide: null,
  essayInputSize: null,
  essayMaxChars: null,
  tfLabelStyle: null,
  blankAnswerKey: null,
  blankChoices: null,
  blankExplanations: null,
  sharedMaterialId: null,
  setPosition: null,
  sharedMaterial: null,
  audioId: null,
  audio: null,
});

/** Xem tiết trên lớp + Đề lệch (CONTEXT.md, 25/12/2026). */
describe('ClassLessonViewService — Xem tiết trên lớp', () => {
  let service: ClassLessonViewService;
  let mockPrisma: Record<string, any>;

  const staffActor = {
    userId: 'user-staff-1',
    userEmail: 'staff@test.com',
    roleType: UserRole.staff,
  };

  function asTeacher(status: string | null = 'active') {
    mockPrisma.staffInfo.findFirst.mockResolvedValue({
      id: 'staff-1',
      roles: [StaffRole.teacher],
    });
    mockPrisma.staffInfo.findUnique.mockResolvedValue({
      id: 'staff-1',
      roles: [StaffRole.teacher],
    });
    mockPrisma.classTeacher.findFirst.mockResolvedValue({
      teacherId: 'staff-1',
      status,
    });
    mockPrisma.class.findUnique.mockResolvedValue({
      id: 'cls-1',
      courseId: 'course-1',
      trainingManagerStaffId: 'staff-other',
    });
  }

  function practiceItem() {
    mockPrisma.classContentItem.findFirst.mockResolvedValue({
      id: 'item-1',
      lesson: {
        id: 'lesson-1',
        kind: LessonKind.practice,
        courseId: 'course-1',
        class: null,
      },
    });
  }

  beforeEach(() => {
    mockPrisma = {
      class: { findUnique: jest.fn() },
      staffInfo: { findFirst: jest.fn(), findUnique: jest.fn() },
      classTeacher: { findFirst: jest.fn() },
      classContentItem: { findFirst: jest.fn() },
      questionLink: {
        findMany: jest.fn().mockResolvedValue([]),
        aggregate: jest
          .fn()
          .mockResolvedValue({ _count: { id: 0 }, _sum: { points: 0 } }),
      },
      lesson: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'lesson-1',
          kind: LessonKind.practice,
          courseId: 'course-1',
          classId: null,
          totalPoints: null,
          archivedAt: null,
        }),
      },
      lessonQuiz: { findMany: jest.fn().mockResolvedValue([]) },
      compoundQuestion: { findMany: jest.fn().mockResolvedValue([]) },
      sharedMaterial: { findMany: jest.fn().mockResolvedValue([]) },
      attempt: { findMany: jest.fn().mockResolvedValue([]) },
      audioAsset: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const courseAccess = new CourseAccessService(mockPrisma as any);
    const links = new PracticeQuestionLinkService(
      mockPrisma as any,
      {} as any,
      courseAccess,
    );
    service = new ClassLessonViewService(
      mockPrisma as any,
      {} as any,
      courseAccess,
      links,
    );
  });

  it('gia sư lớp: thấy đủ câu kèm đáp án, giải thích trước khi có bài làm', async () => {
    asTeacher();
    practiceItem();
    mockPrisma.questionLink.findMany.mockResolvedValue([
      {
        id: 'link-1',
        lessonId: 'lesson-1',
        questionId: 'q1',
        compoundId: null,
        order: 0,
        points: null,
        score: null,
        slot: 'required',
        question: question('q1', 'Câu 1', ['A', 'B']),
      },
    ]);

    const view = await service.getLessonView('cls-1', 'item-1', staffActor);

    expect(view.lessonKind).toBe(LessonKind.practice);
    expect(view.questions).toHaveLength(1);
    expect(view.questions[0].question).toMatchObject({
      correctIndex: 0,
      explanation: 'Giải thích q1',
    });
    expect(view.drift).toEqual({ attemptCount: 0, questions: [] });
    // Chỉ lần giao còn trong lớp (chưa gỡ, tiết chưa lưu trữ).
    expect(mockPrisma.classContentItem.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'item-1',
          classId: 'cls-1',
          removedAt: null,
        }),
      }),
    );
  });

  it('báo Đề lệch theo từng câu, gộp mọi bài làm của lần giao', async () => {
    asTeacher();
    practiceItem();
    mockPrisma.questionLink.findMany.mockResolvedValue(
      ['q1', 'q2'].map((id, i) => ({
        id: `link-${id}`,
        lessonId: 'lesson-1',
        questionId: id,
        compoundId: null,
        order: i,
        points: null,
        score: null,
        slot: 'required',
        question: question(id, `Câu ${id}`, ['A', 'B']),
      })),
    );
    // Bài 1 bắt đầu trước khi thêm q2; bài 2 có đủ.
    mockPrisma.attempt.findMany.mockResolvedValue([
      {
        answers: [
          {
            questionId: 'q1',
            content: 'Câu q1',
            options: ['A', 'B'],
            optionOrder: [],
          },
        ],
      },
      {
        answers: [
          {
            questionId: 'q1',
            content: 'Câu q1',
            options: ['B', 'A'],
            optionOrder: [1, 0],
          },
          {
            questionId: 'q2',
            content: 'Câu q2',
            options: ['A', 'B'],
            optionOrder: [],
          },
        ],
      },
    ]);

    const view = await service.getLessonView('cls-1', 'item-1', staffActor);

    expect(mockPrisma.attempt.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { assignmentId: 'item-1' } }),
    );
    expect(view.drift).toEqual({
      attemptCount: 2,
      questions: [{ questionId: 'q2', staleAttempts: 1 }],
    });
  });

  it('tiết lý thuyết: trả câu ôn nhẹ cùng dạng câu của đề, không có Đề lệch', async () => {
    asTeacher();
    mockPrisma.classContentItem.findFirst.mockResolvedValue({
      id: 'item-2',
      lesson: {
        id: 'lesson-2',
        kind: LessonKind.theory,
        courseId: 'course-1',
        class: null,
      },
    });
    mockPrisma.lessonQuiz.findMany.mockResolvedValue([
      {
        id: 'quiz-1',
        lessonId: 'lesson-2',
        questionId: 'q9',
        compoundId: null,
        order: 0,
        question: question('q9', 'Ôn nhẹ', ['A', 'B']),
      },
    ]);

    const view = await service.getLessonView('cls-1', 'item-2', staffActor);

    expect(view.summary).toBeNull();
    expect(view.drift).toBeNull();
    expect(view.questions[0]).toMatchObject({
      id: 'quiz-1',
      points: null,
      slot: 'required',
      question: { explanation: 'Giải thích q9' },
    });
    expect(mockPrisma.attempt.findMany).not.toHaveBeenCalled();
  });

  it('tiết đã gỡ khỏi lớp / không thuộc lớp → 404', async () => {
    asTeacher();
    mockPrisma.classContentItem.findFirst.mockResolvedValue(null);
    await expect(
      service.getLessonView('cls-1', 'item-x', staffActor),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('gia sư đã nghỉ dạy lớp → 403', async () => {
    asTeacher('inactive');
    practiceItem();
    await expect(
      service.getLessonView('cls-1', 'item-1', staffActor),
    ).rejects.toThrow(new FormerClassTeacherForbiddenException());
    expect(mockPrisma.classContentItem.findFirst).not.toHaveBeenCalled();
  });

  it('gia sư lớp khác → 404 (ngoài phạm vi xem)', async () => {
    asTeacher();
    mockPrisma.classTeacher.findFirst.mockResolvedValue(null);
    await expect(
      service.getLessonView('cls-1', 'item-1', staffActor),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(mockPrisma.classContentItem.findFirst).not.toHaveBeenCalled();
  });
});
