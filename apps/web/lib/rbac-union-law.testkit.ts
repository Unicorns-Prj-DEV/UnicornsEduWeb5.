/**
 * Harness luật hợp quyền cho test web (bản port của
 * `apps/api/test/rbac/union-law.ts` — giữ hai bản cùng ngữ nghĩa; web không
 * import chéo sang thư mục API để mỗi app tự chạy test độc lập).
 *
 * Người kiêm nhiều role có **hợp** quyền của từng role:
 * - cờ cấp quyền: `f(S)[k] = OR_{r ∈ S} f({r})[k]`, thêm role không làm mất quyền;
 * - cờ khoá / ẩn / chế độ hạn chế (tên khớp `denyKeyPattern`): `AND` — chỉ hạn
 *   chế khi **mọi** role đều hạn chế.
 *
 * Chỉ dùng trong `*.test.ts`.
 */

export type Flags = Record<string, boolean>;

export const DEFAULT_DENY_KEY_PATTERN =
  /(^|\.)(lock|locked|readOnly|readonly|hidden|disabled|deny|denied|restricted|forbidden)|Locked$|ReadOnly$|Hidden$|Disabled$/i;

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function combinations<T>(items: readonly T[], size: number): T[][] {
  if (size === 0) return [[]];
  const result: T[][] = [];
  items.forEach((item, index) => {
    for (const rest of combinations(items.slice(index + 1), size - 1)) {
      result.push([item, ...rest]);
    }
  });
  return result;
}

export function roleSetsToCheck<T>(
  universe: readonly T[],
  options: {
    exhaustiveUpTo: number;
    sampleCount: number;
    sampleSize: [min: number, max: number];
    seed: number;
  },
): T[][] {
  const sets: T[][] = [];
  for (let size = 2; size <= options.exhaustiveUpTo; size += 1) {
    sets.push(...combinations(universe, size));
  }
  const random = seededRandom(options.seed);
  const [min, max] = options.sampleSize;
  for (let i = 0; i < options.sampleCount; i += 1) {
    const size = min + Math.floor(random() * (max - min + 1));
    const pool = [...universe];
    const picked: T[] = [];
    while (picked.length < Math.min(size, universe.length)) {
      picked.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
    }
    sets.push(picked);
  }
  sets.push([...universe]);
  return sets;
}

export function findUnionLawViolations<R>(check: {
  universe: readonly R[];
  sets: readonly (readonly R[])[];
  evaluate: (roles: readonly R[]) => Flags;
  denyKeyPattern?: RegExp;
  /**
   * Cờ hạn chế có phạm vi: `{ cờHạnChế: cờVàoĐược }`. Cờ hạn chế kiểu «thấy
   * X nhưng không sửa» chỉ có nghĩa với role vào được trang — role không vào
   * được không góp vào phép giao. Cờ trong đây luôn tính là cờ hạn chế.
   */
  denyScope?: Readonly<Record<string, string>>;
  ignoreKeys?: readonly string[];
}): string[] {
  const denyPattern = check.denyKeyPattern ?? DEFAULT_DENY_KEY_PATTERN;
  const scope = check.denyScope ?? {};
  const ignored = new Set(check.ignoreKeys ?? []);
  const label = (roles: readonly R[]) => `[${roles.join(", ")}]`;
  const isDeny = (key: string) => key in scope || denyPattern.test(key);

  const base = check.evaluate([]);
  const singles = new Map<R, Flags>();
  for (const role of check.universe) singles.set(role, check.evaluate([role]));

  const keysOf = (...maps: Flags[]) => {
    const keys = new Set<string>();
    for (const map of maps) Object.keys(map).forEach((key) => keys.add(key));
    return [...keys].filter((key) => !ignored.has(key)).sort();
  };

  const violations: string[] = [];
  for (const [role, flags] of singles) {
    for (const key of keysOf(base, flags)) {
      // Trước đó chưa vào được trang → hạn chế mới đi kèm quyền vào, hợp lệ.
      if (key in scope && base[scope[key]] !== true) continue;
      const before = base[key] === true;
      const after = flags[key] === true;
      if (isDeny(key) ? after && !before : before && !after) {
        violations.push(
          `${key}: ${label([role])} = ${after}, nhưng không role nào = ${before}`,
        );
      }
    }
  }
  for (const roles of check.sets) {
    const actual = check.evaluate(roles);
    const allParts = roles.map((role) => singles.get(role) as Flags);
    for (const key of keysOf(actual, base, ...allParts)) {
      const reachKey = scope[key];
      // Cờ hạn chế có phạm vi: chỉ xét khi vào được, chỉ role vào được góp phần.
      if (reachKey !== undefined && actual[reachKey] !== true) continue;
      const parts =
        reachKey === undefined
          ? allParts
          : allParts.filter((flags) => flags[reachKey] === true);
      if (parts.length === 0) continue;
      const expected = isDeny(key)
        ? parts.every((flags) => flags[key] === true)
        : parts.some((flags) => flags[key] === true);
      const got = actual[key] === true;
      if (got !== expected) {
        const from = roles.filter(
          (role) => (singles.get(role) as Flags)[key] === true,
        );
        violations.push(
          `${key}: ${label(roles)} = ${got}, kỳ vọng ${expected} ` +
            `(${isDeny(key) ? "giao" : "hợp"}; role đơn = true: ${label(from)})`,
        );
      }
    }
  }
  return violations;
}

/** Giữ các cờ boolean của một object kết quả, thêm `prefix.` trước tên. */
export function booleanFlags(
  prefix: string,
  value: object,
  flags: Flags = {},
): Flags {
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "boolean") flags[`${prefix}.${key}`] = entry;
  }
  return flags;
}

/** Mảng chuỗi → cờ `prefix[item]`. */
export function setToFlags(
  prefix: string,
  items: Iterable<string>,
  flags: Flags = {},
): Flags {
  for (const item of items) flags[`${prefix}[${item}]`] = true;
  return flags;
}

/**
 * Giá trị có thứ bậc (vd `none < self < cross`) → cờ `prefix>=level` cho mọi
 * bậc ≥ bậc thấp nhất. Bậc lạ → ném lỗi để test không âm thầm sai.
 */
export function ordinalFlags<T extends string | null>(
  prefix: string,
  value: T,
  orderLowToHigh: readonly T[],
  flags: Flags = {},
): Flags {
  const rank = orderLowToHigh.indexOf(value);
  if (rank < 0) {
    throw new Error(`${prefix}: giá trị ${String(value)} chưa có trong thứ bậc`);
  }
  orderLowToHigh.forEach((level, index) => {
    if (index > 0) flags[`${prefix}>=${String(level)}`] = rank >= index;
  });
  return flags;
}
