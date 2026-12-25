"use client";

import { CompoundUnitCard } from "@/components/admin/compound-question/CompoundUnitCard";
import { SetUnitCard } from "@/components/admin/PracticeLessonQuestionsCard";
import { PracticeQuestionLinkItem } from "@/components/admin/practice-lesson/PracticeQuestionLinkItem";
import SetHeaderPreview from "@/components/admin/question-bank/SetHeaderPreview";
import type { ClassLessonView, QuestionLink } from "@/dtos/course-content.dto";
import {
  compoundBlocks,
  compoundNumbers,
  layoutLabels,
  layoutUnits,
} from "@/lib/practice-units";

const noop = () => undefined;
const noConfirm = async () => false;

/**
 * Bài tập ôn nhẹ của tiết lý thuyết trong Xem tiết trên lớp (CONTEXT.md): đủ câu,
 * Bộ câu hỏi, câu lớn theo bố cục tiết, kèm đáp án / giải thích — chỉ đọc.
 */
export function ClassLessonQuizView({ view }: { view: ClassLessonView }) {
  const units = layoutUnits(view.questions, view.compounds);
  if (units.length === 0) return null;

  const labels = layoutLabels(units);
  const numbers = compoundNumbers(units);
  const compoundById = new Map(view.compounds.map((c) => [c.id, c]));
  const setsById = new Map(view.sets.map((set) => [set.id, set]));
  const gapNumbers = new Map(
    view.questions.map((link) => [link.questionId, labels.get(link.id) ?? ""] as const),
  );

  const renderLink = (link: QuestionLink) => (
    <PracticeQuestionLinkItem
      key={link.id}
      link={link}
      label={`Câu ${labels.get(link.id) ?? ""}`}
      lessonId={view.lessonId}
      courseId={view.courseId ?? ""}
      canEdit={false}
      assigned={false}
      hasElectives={false}
      isAbsolute={false}
      weighted={false}
      // Câu ôn nhẹ không có điểm: ô rỗng thay cho nút trọng số.
      scoreSlot={null}
      compact={false}
      canMoveUp={false}
      canMoveDown={false}
      onMove={noop}
      confirm={noConfirm}
      onSaved={noop}
    />
  );

  const renderSet = (setId: string, links: QuestionLink[]) => {
    const set = setsById.get(setId);
    return (
      <SetUnitCard
        key={setId}
        title={links[0]?.question.sharedMaterial?.title ?? "Bộ câu hỏi"}
        count={links.length}
        hasAudio={Boolean(set?.audio)}
        preview={set ? <SetHeaderPreview set={set} gapNumbers={gapNumbers} /> : null}
        canEdit={false}
        canMoveUp={false}
        canMoveDown={false}
        onMove={noop}
        onRemove={noop}
      >
        {links.map(renderLink)}
      </SetUnitCard>
    );
  };

  return (
    <section className="space-y-3 border-t border-border-default pt-4">
      <h3 className="text-sm font-semibold text-text-primary">
        Bài tập ôn nhẹ
        <span className="ml-1.5 text-xs font-normal text-text-muted">
          {view.questions.length} câu
        </span>
      </h3>
      <ul className="space-y-2">
        {units.map((unit) => {
          if (unit.kind === "compound") {
            const compound = compoundById.get(unit.compoundId);
            if (!compound) return null;
            return (
              <CompoundUnitCard
                key={unit.compoundId}
                number={numbers.get(unit.compoundId) ?? 0}
                prompt={compound.prompt}
                count={unit.links.length}
                canEdit={false}
                canMoveUp={false}
                canMoveDown={false}
                onMove={noop}
                onEdit={noop}
                onRemove={noop}
                onAddChild={noop}
              >
                {compoundBlocks(unit.links).map((block) =>
                  block.setId
                    ? renderSet(block.setId, block.links)
                    : renderLink(block.links[0]),
                )}
              </CompoundUnitCard>
            );
          }
          if (unit.kind === "set") return renderSet(unit.setId, unit.links);
          return renderLink(unit.links[0]);
        })}
      </ul>
    </section>
  );
}
