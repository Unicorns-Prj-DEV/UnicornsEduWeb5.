/**
 * Luật hợp quyền (CONTEXT «Phân quyền»): người kiêm nhiều role có **hợp** quyền
 * của từng role. Với một hàm quyền `f(roles)` trả về các cờ boolean:
 *
 * - cờ cấp quyền (grant): `f(S)[k] = OR_{r ∈ S} f({r})[k]`, và thêm role không
 *   bao giờ làm mất quyền đã có (`f({r}) ⊇ f(∅)`);
 * - cờ khoá / ẩn (deny — tên khớp `denyKeyPattern`): ngược lại,
 *   `f(S)[k] = AND_{r ∈ S} f({r})[k]` (chỉ khoá khi **mọi** role đều khoá).
 *
 * Harness này không biết gì về domain; spec nào dùng nó tự chuẩn hoá kết quả
 * thành `Record<string, boolean>` (mảng / Set → mỗi phần tử một cờ).
 */

export type Flags = Record<string, boolean>;

/** Mặc định: cờ có tên kiểu khoá / ẩn / chỉ đọc đi theo luật giao. */
export const DEFAULT_DENY_KEY_PATTERN =
  /(^|\.)(lock|locked|readOnly|readonly|hidden|disabled|deny|denied|restricted|forbidden)|Locked$|ReadOnly$|Hidden$|Disabled$/i;

/** Sinh số giả ngẫu nhiên có seed (mulberry32) — lặp lại được khi CI đỏ. */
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

/** Mọi tổ hợp kích thước `size` của `items` (thứ tự ổn định). */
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

/**
 * Bộ role để kiểm: mọi tổ hợp 2..`exhaustiveUpTo` phần tử + `sampleCount` bộ
 * ngẫu nhiên kích thước `sampleSize` + bộ đầy đủ.
 */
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

export interface UnionLawCheck<R> {
  universe: readonly R[];
  sets: readonly (readonly R[])[];
  evaluate: (roles: readonly R[]) => Flags;
  denyKeyPattern?: RegExp;
  /**
   * Cờ hạn chế có phạm vi: `{ cờHạnChế: cờVàoĐược }`. Cờ kiểu «vào được nhưng
   * bị giới hạn» chỉ có nghĩa với role vào được — role không vào được không
   * góp vào phép giao. Cờ trong đây luôn tính là cờ hạn chế.
   */
  denyScope?: Readonly<Record<string, string>>;
  /** Cờ bỏ qua (vd id, nhãn) — ghi rõ lý do ở chỗ gọi. */
  ignoreKeys?: readonly string[];
  label?: (roles: readonly R[]) => string;
}

export interface UnionLawViolation<R> {
  key: string;
  /** Bộ role vi phạm (một phần tử = role đơn so với không role nào). */
  roles: readonly R[];
  got: boolean;
  expected: boolean;
  /** Role đơn trong bộ có cờ = true. */
  from: readonly R[];
  message: string;
}

/** Trả về danh sách vi phạm dạng chữ (rỗng = đạt luật hợp quyền). */
export function findUnionLawViolations<R>(check: UnionLawCheck<R>): string[] {
  return findUnionLawViolationDetails(check).map((v) => v.message);
}

/** Như `findUnionLawViolations` nhưng giữ cấu trúc (để lọc lỗi đã biết theo bộ role). */
export function findUnionLawViolationDetails<R>(
  check: UnionLawCheck<R>,
): UnionLawViolation<R>[] {
  const denyPattern = check.denyKeyPattern ?? DEFAULT_DENY_KEY_PATTERN;
  const scope = check.denyScope ?? {};
  const ignored = new Set(check.ignoreKeys ?? []);
  const label =
    check.label ?? ((roles: readonly R[]) => `[${roles.join(', ')}]`);
  const isDeny = (key: string) => key in scope || denyPattern.test(key);

  const base = check.evaluate([]);
  const singles = new Map<R, Flags>();
  for (const role of check.universe) singles.set(role, check.evaluate([role]));

  const violations: UnionLawViolation<R>[] = [];
  const keysOf = (...maps: Flags[]) => {
    const keys = new Set<string>();
    for (const map of maps) Object.keys(map).forEach((key) => keys.add(key));
    return [...keys].filter((key) => !ignored.has(key)).sort();
  };

  // Thêm một role không làm mất quyền (và không tự khoá thêm).
  for (const [role, flags] of singles) {
    for (const key of keysOf(base, flags)) {
      // Trước đó chưa vào được → hạn chế mới đi kèm quyền vào, hợp lệ.
      if (key in scope && base[scope[key]] !== true) continue;
      const before = base[key] === true;
      const after = flags[key] === true;
      const broken = isDeny(key) ? after && !before : before && !after;
      if (broken) {
        violations.push({
          key,
          roles: [role],
          got: after,
          expected: before,
          from: before ? [] : [role],
          message: `${key}: ${label([role])} = ${after}, nhưng không role nào = ${before}`,
        });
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
        violations.push({
          key,
          roles,
          got,
          expected,
          from,
          message:
            `${key}: ${label(roles)} = ${got}, kỳ vọng ${expected} ` +
            `(${isDeny(key) ? 'giao' : 'hợp'}; role đơn = true: ${label(from)})`,
        });
      }
    }
  }
  return violations;
}

/** Mảng / Set chuỗi → cờ `prefix[item]` để kiểm luật hợp quyền theo phần tử. */
export function setToFlags(
  prefix: string,
  items: Iterable<string>,
  flags: Flags = {},
): Flags {
  for (const item of items) flags[`${prefix}[${item}]`] = true;
  return flags;
}
