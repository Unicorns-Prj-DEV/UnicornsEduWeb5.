import { describe, expect, it } from "vitest";
import {
  checkScoring,
  formatPoints,
  parsePoints,
  scoringUnitsOf,
  splitEvenly,
} from "./lesson-scoring";

describe("formatPoints / parsePoints", () => {
  it("bỏ số 0 thừa, dùng dấu phẩy", () => {
    expect(formatPoints(1000)).toBe("10");
    expect(formatPoints(250)).toBe("2,5");
    expect(formatPoints(125)).toBe("1,25");
    expect(formatPoints(0)).toBe("0");
  });

  it("đọc cả dấu phẩy và dấu chấm, chặn quá 2 chữ số lẻ", () => {
    expect(parsePoints("2,5")).toBe(250);
    expect(parsePoints("0.25")).toBe(25);
    expect(parsePoints("0,125")).toBeNull();
    expect(parsePoints("-1")).toBeNull();
  });
});

describe("splitEvenly", () => {
  it("chia đều, phần dư +0,01 từ câu đầu", () => {
    expect(splitEvenly(1000, ["a", "b", "c"])).toEqual({
      a: "3,34",
      b: "3,33",
      c: "3,33",
    });
  });

  it("mỗi ô trống ngang một câu: 9 câu, câu 1 có 2 ô, tổng 10 → câu 1 = 2", () => {
    const ids = ["q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8", "q9"];
    const result = splitEvenly(1000, ids, { q1: 2 });
    expect(result.q1).toBe("2");
    expect(ids.slice(1).every((id) => result[id] === "1")).toBe(true);
  });

  it("phần dư rải theo phần điểm, tổng luôn khớp", () => {
    // 3 phần: a (2 ô) + b → 3,34 + 3,33 + 3,33
    expect(splitEvenly(1000, ["a", "b"], { a: 2 })).toEqual({ a: "6,67", b: "3,33" });
  });
});

describe("scoringUnitsOf", () => {
  it("câu điền ô trống = số ô, câu khác = 1", () => {
    expect(scoringUnitsOf({ type: "fill_blank", blankAnswerKey: [["a"], ["b"], ["c"]] })).toBe(3);
    expect(scoringUnitsOf({ type: "fill_blank", blankAnswerKey: null })).toBe(1);
    expect(scoringUnitsOf({ type: "single_choice", blankAnswerKey: null })).toBe(1);
  });
});

describe("checkScoring", () => {
  it("Σ khớp tổng → ok", () => {
    expect(checkScoring("10", { a: "7,5", b: "2.5" }, ["a", "b"])).toEqual({
      ok: true,
      total: 1000,
      scores: [
        { linkId: "a", score: 750 },
        { linkId: "b", score: 250 },
      ],
    });
  });

  it("thiếu / dư điểm → báo lệch", () => {
    const short = checkScoring("10", { a: "5", b: "4,5" }, ["a", "b"]);
    expect(short).toMatchObject({ ok: false, reason: "Còn thiếu 0,5 điểm.", sum: 950 });
    const over = checkScoring("10", { a: "6", b: "5" }, ["a", "b"]);
    expect(over).toMatchObject({ ok: false, reason: "Dư 1 điểm." });
  });

  it("ô trống tính 0, ô sai chặn lưu", () => {
    expect(checkScoring("10", { a: "10", b: "" }, ["a", "b"]).ok).toBe(true);
    expect(checkScoring("10", { a: "abc", b: "10" }, ["a", "b"])).toMatchObject({
      ok: false,
      sum: null,
    });
    expect(checkScoring("0", { a: "0" }, ["a"]).ok).toBe(false);
  });
});
