import { describe, expect, it } from "vitest";
import type { ClassContentItemDto } from "@/dtos/class-content.dto";
import {
  orderModulesAsTree,
  splitGroupBySubmodule,
} from "@/lib/module-tree";

const mod = (
  id: string,
  sortOrder: number,
  parentId: string | null = null,
) => ({ id, parentId, title: id.toUpperCase(), sortOrder });

function item(
  id: string,
  lessonKind: "theory" | "practice",
  moduleId: string,
  moduleSortOrder?: number,
): ClassContentItemDto {
  return {
    id,
    lessonId: `l-${id}`,
    kind: "lesson",
    lessonKind,
    sortOrder: 0,
    title: id,
    kindLabel: "",
    source: "course",
    moduleId,
    moduleTitle: `Chuyên đề ${moduleId}`,
    moduleSortOrder,
    openAt: null,
    closeAt: null,
    durationMinutes: null,
    shuffleQuestions: true,
    targetBirthYears: [],
    isOpen: true,
    hiddenAt: null,
    hiddenByStaffId: null,
    hiddenReason: null,
  };
}

describe("orderModulesAsTree", () => {
  it("xếp gốc theo sortOrder, mỗi gốc kèm các con ngay sau, có nhãn «Cha › Con»", () => {
    const rows = orderModulesAsTree([
      mod("vocab", 1, "hn"),
      mod("other", 1),
      mod("grammar", 0, "hn"),
      mod("hn", 0),
    ]);
    expect(rows.map((r) => [r.id, r.depth, r.pathLabel])).toEqual([
      ["hn", 0, "HN"],
      ["grammar", 1, "HN › GRAMMAR"],
      ["vocab", 1, "HN › VOCAB"],
      ["other", 0, "OTHER"],
    ]);
  });

  it("con mồ côi (cha không có trong danh sách) hiện như gốc", () => {
    const rows = orderModulesAsTree([mod("child", 0, "ghost")]);
    expect(rows.map((r) => [r.id, r.depth])).toEqual([["child", 0]]);
  });
});

describe("splitGroupBySubmodule", () => {
  it("tiết của gốc trước, rồi từng chuyên đề con; con chỉ có thực hành vẫn đúng chỗ", () => {
    const sections = splitGroupBySubmodule({
      moduleId: "hn",
      theoryItems: [item("t-hn", "theory", "hn"), item("t-vocab", "theory", "vocab")],
      practiceItems: [
        item("p-grammar", "practice", "grammar"),
        item("p-vocab", "practice", "vocab"),
      ],
    });
    expect(
      sections.map((s) => [
        s.moduleId,
        s.theoryItems.map((i) => i.id),
        s.practiceItems.map((i) => i.id),
      ]),
    ).toEqual([
      [null, ["t-hn"], []],
      ["grammar", [], ["p-grammar"]],
      ["vocab", ["t-vocab"], ["p-vocab"]],
    ]);
    expect(sections[1].title).toBe("Chuyên đề grammar");
  });

  it("xếp chuyên đề con theo moduleSortOrder, kể cả khi lý thuyết/thực hành rời nhau", () => {
    const sections = splitGroupBySubmodule({
      moduleId: "hn",
      theoryItems: [item("t-tongon", "theory", "tongon", 0)],
      practiceItems: [item("p-test", "practice", "testgiai", 2)],
    });
    expect(sections.map((s) => s.moduleId)).toEqual(["tongon", "testgiai"]);
  });

  it("nhóm không có chuyên đề con → một mục duy nhất của gốc", () => {
    const sections = splitGroupBySubmodule({
      moduleId: "m1",
      theoryItems: [item("t1", "theory", "m1")],
      practiceItems: [item("p1", "practice", "m1")],
    });
    expect(sections).toHaveLength(1);
    expect(sections[0].moduleId).toBeNull();
  });
});
