import { Prisma } from '../../generated/client';
import { WalletTransactionType, WalletWithdrawKind } from 'generated/enums';

/**
 * **Tổng nạp (ròng)** = Σ giao dịch `topup` − Σ rút thủ công loại `correction`
 * (sửa lỗi thao tác: nạp nhầm/thừa, chuyển nhầm ví…). Rút loại `refund` (hoàn
 * tiền phụ huynh) và rút cũ chưa phân loại (`withdraw_kind IS NULL`) không ảnh
 * hưởng Tổng nạp.
 *
 * Mọi query Tổng nạp / doanh số nạp CSKH phải dùng các helper dưới đây để không
 * lệch công thức giữa các màn hình.
 */

/** Nhãn tiếng Việt cho loại rút (ghi vào note / audit). */
export const WALLET_WITHDRAW_KIND_LABEL: Record<WalletWithdrawKind, string> = {
  [WalletWithdrawKind.correction]: 'Sửa lỗi thao tác (trừ Tổng nạp)',
  [WalletWithdrawKind.refund]: 'Hoàn tiền phụ huynh',
};

function qualify(alias: string | null, column: string): Prisma.Sql {
  return Prisma.raw(alias ? `${alias}.${column}` : column);
}

/** Điều kiện WHERE: dòng ví có tham gia Tổng nạp. */
export function netTopupWhereSql(
  alias: string | null = 'wallet_transactions_history',
) {
  const type = qualify(alias, 'type');
  const kind = qualify(alias, 'withdraw_kind');
  return Prisma.sql`(
    ${type}::text = 'topup'
    OR (${type}::text = 'loan' AND ${kind}::text = 'correction')
  )`;
}

/** Biểu thức số tiền có dấu: `topup` dương, rút `correction` âm, còn lại 0. */
export function netTopupAmountSql(
  alias: string | null = 'wallet_transactions_history',
) {
  const type = qualify(alias, 'type');
  const kind = qualify(alias, 'withdraw_kind');
  const amount = qualify(alias, 'amount');
  return Prisma.sql`(
    CASE
      WHEN ${type}::text = 'topup' THEN COALESCE(${amount}, 0)
      WHEN ${type}::text = 'loan' AND ${kind}::text = 'correction' THEN -COALESCE(${amount}, 0)
      ELSE 0
    END
  )`;
}

/** Prisma `where` tương đương `netTopupWhereSql` (dùng cho findMany/groupBy). */
export const NET_TOPUP_PRISMA_WHERE = {
  OR: [
    { type: WalletTransactionType.topup },
    {
      type: WalletTransactionType.loan,
      withdrawKind: WalletWithdrawKind.correction,
    },
  ],
} satisfies Prisma.WalletTransactionsHistoryWhereInput;

/**
 * Số tiền có dấu của một dòng ví theo công thức Tổng nạp. Giả định dòng đã lọc
 * bằng `NET_TOPUP_PRISMA_WHERE` (nên mọi `loan` ở đây đều là `correction`).
 */
export function signedNetTopupAmount(row: {
  type: string;
  amount: number | null;
}): number {
  const amount = row.amount ?? 0;
  if (row.type === WalletTransactionType.topup) return amount;
  if (row.type === WalletTransactionType.loan) return -amount;
  return 0;
}

/**
 * Gộp kết quả `groupBy(['studentId', 'type'])` (đã lọc bằng
 * `NET_TOPUP_PRISMA_WHERE`) thành Tổng nạp ròng theo học sinh.
 */
export function sumNetTopupByStudentId(
  rows: Array<{
    studentId: string;
    type: string;
    _sum: { amount: number | null };
  }>,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const signed = signedNetTopupAmount({
      type: row.type,
      amount: row._sum.amount,
    });
    totals.set(row.studentId, (totals.get(row.studentId) ?? 0) + signed);
  }
  return totals;
}
