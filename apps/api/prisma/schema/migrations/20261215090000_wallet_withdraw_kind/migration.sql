-- Phân loại rút tiền thủ công (15/12/2026): `correction` (sửa lỗi thao tác, trừ vào
-- Tổng nạp) và `refund` (hoàn tiền phụ huynh, không ảnh hưởng chỉ số).
-- Dữ liệu cũ để NULL = giữ hành vi cũ (không trừ Tổng nạp).
CREATE TYPE "WalletWithdrawKind" AS ENUM ('correction', 'refund');

ALTER TABLE "wallet_transactions_history" ADD COLUMN "withdraw_kind" "WalletWithdrawKind";
