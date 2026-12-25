import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { LessonKind } from 'generated/enums';
import { withAudioRefs } from 'src/question/audio-asset.service';
import type {
  ClassLessonDriftDto,
  ClassLessonViewDto,
  CompoundQuestionResponseDto,
  QuestionLinkResponseDto,
} from 'src/dtos/course-content.dto';
import type { SharedMaterialResponseDto } from 'src/dtos/shared-material.dto';
import { PRESENT_CONTENT_ITEM } from './archived-lesson-filter';
import {
  ActionHistoryActor,
  CourseContentSupportService,
} from './course-content-support.service';
import { driftedQuestions } from './lesson-drift';
import {
  LINK_QUESTION_SELECT,
  PracticeQuestionLinkService,
  toLinkQuestion,
} from './practice-question-link.service';
import { ActionHistoryService } from 'src/action-history/action-history.service';
import { CourseAccessService } from 'src/class/course-access.service';
import { PrismaService } from 'src/prisma/prisma.service';

export const CLASS_LESSON_VIEW_NOT_FOUND_MESSAGE = 'Content item not found';

/**
 * Xem tiết trên lớp (CONTEXT.md, 25/12/2026): ai xem được nội dung lớp thì mở
 * một tiết lớp đã thêm (kể cả đã ẩn, không gồm đã gỡ) là thấy đủ câu kèm đáp
 * án, giải thích — quyền theo lớp, không cần vào đội chuyên môn của khoá. Chỉ
 * đọc. Tiết thực hành kèm **Đề lệch** của lần giao.
 */
@Injectable()
export class ClassLessonViewService extends CourseContentSupportService {
  protected readonly logger = new Logger(ClassLessonViewService.name);

  constructor(
    prisma: PrismaService,
    actionHistory: ActionHistoryService,
    courseAccess: CourseAccessService,
    private readonly questionLinks: PracticeQuestionLinkService,
  ) {
    super(prisma, actionHistory, courseAccess);
  }

  async getLessonView(
    classId: string,
    itemId: string,
    actor: ActionHistoryActor,
  ): Promise<ClassLessonViewDto> {
    // Ngoài phạm vi xem → 404; gia sư đã nghỉ dạy lớp → 403.
    await this.assertClassContentView(classId, actor);
    const item = await this.prisma.classContentItem.findFirst({
      where: { id: itemId, classId, ...PRESENT_CONTENT_ITEM },
      select: {
        id: true,
        lesson: {
          select: {
            id: true,
            kind: true,
            courseId: true,
            elective1Name: true,
            elective2Name: true,
            class: { select: { courseId: true } },
          },
        },
      },
    });
    if (!item?.lesson) {
      throw new NotFoundException(CLASS_LESSON_VIEW_NOT_FOUND_MESSAGE);
    }
    const { lesson } = item;
    const courseId = lesson.courseId ?? lesson.class?.courseId ?? null;
    const practice = lesson.kind === LessonKind.practice;

    const [questions, compounds] = await Promise.all([
      practice
        ? this.questionLinks.listLessonLinks(lesson.id)
        : this.listQuizQuestions(lesson.id),
      this.listCompounds(lesson.id),
    ]);
    const [summary, sets, drift] = await Promise.all([
      practice ? this.questionLinks.getQuestionLinkSummary(lesson.id) : null,
      this.listSets(questions),
      practice ? this.computeDrift(item.id, questions) : null,
    ]);

    return {
      itemId: item.id,
      lessonId: lesson.id,
      lessonKind: lesson.kind,
      courseId,
      elective1Name: lesson.elective1Name,
      elective2Name: lesson.elective2Name,
      questions,
      summary,
      compounds,
      sets,
      drift,
    };
  }

  /** Câu ôn nhẹ của tiết lý thuyết, cùng dạng câu của đề để web dùng chung khung hiển thị. */
  private async listQuizQuestions(
    lessonId: string,
  ): Promise<QuestionLinkResponseDto[]> {
    const rows = await this.prisma.lessonQuiz.findMany({
      where: { lessonId },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        lessonId: true,
        questionId: true,
        compoundId: true,
        order: true,
        question: { select: LINK_QUESTION_SELECT },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      lessonId: row.lessonId,
      questionId: row.questionId,
      compoundId: row.compoundId,
      order: row.order,
      points: null,
      score: null,
      slot: 'required',
      question: toLinkQuestion(row.question),
    }));
  }

  private async listCompounds(
    lessonId: string,
  ): Promise<CompoundQuestionResponseDto[]> {
    const rows = await this.prisma.compoundQuestion.findMany({
      where: { lessonId },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        lessonId: true,
        prompt: true,
        order: true,
        points: true,
      },
    });
    return rows;
  }

  /** Chỉ các Bộ câu hỏi tiết đang dùng — không lộ cả ngân hàng của khoá. */
  private async listSets(
    questions: QuestionLinkResponseDto[],
  ): Promise<SharedMaterialResponseDto[]> {
    const setIds = [
      ...new Set(
        questions.flatMap((q) =>
          q.question.sharedMaterialId ? [q.question.sharedMaterialId] : [],
        ),
      ),
    ];
    if (setIds.length === 0) return [];
    const rows = await this.prisma.sharedMaterial.findMany({
      where: { id: { in: setIds }, deletedAt: null },
      include: {
        _count: { select: { questions: { where: { deletedAt: null } } } },
      },
    });
    return withAudioRefs(
      this.prisma,
      rows.map(({ _count, ...set }) => ({
        ...set,
        questionCount: _count.questions,
        viewerCanModify: false,
      })),
    );
  }

  /** Đề lệch của lần giao: so đề hiện tại với snapshot của mọi bài làm (đang làm lẫn đã nộp). */
  private async computeDrift(
    assignmentId: string,
    questions: QuestionLinkResponseDto[],
  ): Promise<ClassLessonDriftDto> {
    const attempts = await this.prisma.attempt.findMany({
      where: { assignmentId },
      select: {
        answers: {
          select: {
            questionId: true,
            content: true,
            options: true,
            optionOrder: true,
          },
        },
      },
    });
    return {
      attemptCount: attempts.length,
      questions: driftedQuestions(
        questions.map((q) => ({
          questionId: q.questionId,
          content: q.question.content,
          options: q.question.options,
        })),
        attempts,
      ),
    };
  }
}
