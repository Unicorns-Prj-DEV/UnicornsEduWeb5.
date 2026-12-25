import { describe, expect, it } from "vitest";
import { birthYearOptions, sameBirthYears, toggleBirthYear } from "./target-birth-years";

describe("target-birth-years", () => {
  it("năm hiện ra: 5–19 tuổi, mới nhất trước, giữ năm đã lưu ngoài khoảng", () => {
    const years = birthYearOptions(2026, [2000]);
    expect(years[0]).toBe(2021);
    expect(years).toContain(2016);
    expect(years).toContain(2012);
    expect(years).toContain(2007);
    expect(years.at(-1)).toBe(2000);
  });

  it("bật/tắt năm, sắp tăng dần", () => {
    expect(toggleBirthYear([2016], 2012)).toEqual([2012, 2016]);
    expect(toggleBirthYear([2012, 2016], 2012)).toEqual([2016]);
  });

  it("so tập năm không theo thứ tự", () => {
    expect(sameBirthYears([2012, 2016], [2016, 2012])).toBe(true);
    expect(sameBirthYears([2012], [])).toBe(false);
  });
});
